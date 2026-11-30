import { NextResponse } from "next/server";
import { getProduct } from "@/lib/catalog";
import { clip, notifyManagers } from "@/lib/telegram";
import { card, contactButton, esc, link, money } from "@/lib/tgformat";
import { validPrepay } from "@/lib/prepay";

/**
 * Order intake. Validates the order against the catalogue and sends it to the managers' Telegram group
 * (CORSO card + status buttons ✅ Прийняти → 📦 Відправлено / ✕ Скасувати); without TELEGRAM_* env only logs it.
 * Online payment is not connected yet (see docs/STATUS.md).
 */

/** Body measurements (cm) — CORSO sews in-house and adapts each model to them. */
const MEASURES = [
  { key: "height", label: "Зріст", min: 140, max: 200 },
  { key: "bust", label: "Груди", min: 70, max: 150 },
  { key: "waist", label: "Талія", min: 50, max: 140 },
  { key: "hips", label: "Стегна", min: 75, max: 160 },
] as const;

function readMeasurements(raw: unknown): string | null {
  const m = (raw ?? {}) as Record<string, unknown>;
  const parts: string[] = [];
  for (const f of MEASURES) {
    const v = Number(String(m[f.key] ?? "").replace(",", "."));
    if (!Number.isFinite(v) || v < f.min || v > f.max) return null;
    parts.push(`${f.label} ${v}`);
  }
  return parts.join(" · ") + " см";
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad json" }, { status: 400 });
  }
  const c = (body.customer ?? {}) as Record<string, unknown>;
  const rawLines = Array.isArray(body.lines) ? body.lines.slice(0, 30) : [];
  const lines = rawLines
    .map((l: Record<string, unknown>) => {
      const p = getProduct(clip(l.slug, 80));
      if (!p) return null;
      const qty = Math.min(9, Math.max(1, Number(l.qty) || 1));
      return { p, qty, color: clip(l.color, 40), size: clip(l.size, 20) };
    })
    .filter((l): l is NonNullable<typeof l> => l !== null);
  const measurements = readMeasurements(body.measurements);
  // Cash on delivery requires an online prepayment of at least PREPAY_MIN
  const cod = /накладений/i.test(clip(body.payment));
  const prepay = Number(body.prepay);
  if (cod && !validPrepay(prepay)) {
    return NextResponse.json({ ok: false, error: "prepayment" }, { status: 422 });
  }
  const name = clip(c.name, 80);
  const phone = clip(c.phone, 40);
  if (!name || !phone || lines.length === 0 || !measurements) {
    return NextResponse.json({ ok: false, error: "invalid order" }, { status: 422 });
  }

  // Totals only when every price is known (prices are «₴» until the client's price list).
  const priced = lines.every((l) => l.p.price != null);
  const subtotal = priced ? lines.reduce((s, l) => s + (l.p.price ?? 0) * l.qty, 0) : null;
  const firstOrder = Number(body.discountPct) === 5;
  const discount = subtotal != null && firstOrder ? Math.round(subtotal * 0.05) : 0;
  const pieces = lines.reduce((s, l) => s + l.qty, 0);
  const id = clip(body.id, 20) || `CR-${Date.now().toString().slice(-6)}`;

  const html = card({
    icon: "🛍",
    title: "Нове замовлення",
    id,
    sections: [
      { label: "Клієнт", lines: [`<b>${esc(name)}</b>`, esc(phone), !!c.email && esc(clip(c.email, 120))] },
      {
        label: "Доставка",
        lines: [esc(clip(body.delivery, 80) || "—"), !!c.city && `${esc(clip(c.city, 80))}${c.branch ? `, ${esc(clip(c.branch, 120))}` : ""}`],
      },
      {
        label: "Оплата",
        lines: [
          esc(clip(body.payment, 80) || "—"),
          cod && `передоплата <b>${money(prepay)}</b> онлайн (демо) · решта при отриманні`,
        ],
      },
      {
        label: `Кошик · ${pieces} од.`,
        lines: lines.map(
          (l, i) =>
            `${i + 1}. ${link(`/product/${l.p.slug}`, l.p.name)}\n     ${esc(l.color)} · ${esc(l.size)} × ${l.qty}${l.p.price != null ? ` · ${money(l.p.price * l.qty)}` : ""}`,
        ),
      },
      subtotal != null && {
        label: "Сума",
        lines: [
          discount ? `${money(subtotal)} − ${money(discount)} (−5%)` : "",
          `<b>${money(subtotal - discount)}</b>`,
        ],
      },
      { label: "Мірки", lines: [`📏 ${esc(measurements)}`] },
      firstOrder && { label: "Знижка", lines: ["🏷 −5% на перше замовлення (зареєстрований клієнт)"] },
    ],
    quote: c.comment ? clip(c.comment, 600) : undefined,
  });

  const write = contactButton(phone);
  try {
    await notifyManagers(html, { flow: "order", links: write ? [write] : [] });
  } catch {
    return NextResponse.json({ ok: false, error: "notify failed" }, { status: 502 });
  }
  return NextResponse.json({ ok: true, id });
}
