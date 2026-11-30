import { NextResponse } from "next/server";
import { GIFT_DESIGNS, GIFT_MESSAGE_MAX, GIFT_VALID_MONTHS, isEmail, isPhone, validAmount } from "@/lib/gift";
import { clip, notifyManagers } from "@/lib/telegram";
import { card, contactButton, esc, money } from "@/lib/tgformat";

/**
 * Gift certificate request. DEMO stage: no payment provider yet — the request is validated and sent
 * to the managers' Telegram chat as «awaiting payment» (or logged without TELEGRAM_* env).
 * Next stage: create a payment (LiqPay / WayForPay / Monobank) and issue + e-mail the certificate on success.
 */
export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const to = (b.to ?? {}) as Record<string, unknown>;
  const from = (b.from ?? {}) as Record<string, unknown>;
  const amount = Number(b.amount);
  const design = GIFT_DESIGNS.find((d) => d.id === b.design)?.uk ?? "Noir";
  const sendOn = /^\d{4}-\d{2}-\d{2}$/.test(String(b.sendOn ?? "")) ? String(b.sendOn) : "";
  const ok =
    validAmount(amount) &&
    clip(to.name, 80).trim() &&
    isEmail(clip(to.email, 120)) &&
    clip(from.name, 80).trim() &&
    isEmail(clip(from.email, 120)) &&
    isPhone(clip(from.phone, 40));
  if (!ok) return NextResponse.json({ ok: false, error: "invalid" }, { status: 422 });

  const id = `GC-${Date.now().toString().slice(-6)}`;
  const html = card({
    icon: "🎁",
    title: "Подарунковий сертифікат",
    id,
    sections: [
      { label: "Сума", lines: [`<b>${money(amount)}</b> · дизайн ${esc(design)}`, "⏳ очікує оплати (платіжна система ще не підключена)"] },
      { label: "Кому", lines: [`<b>${esc(clip(to.name, 80))}</b>`, esc(clip(to.email, 120))] },
      { label: "Від кого", lines: [`<b>${esc(clip(from.name, 80))}</b>`, esc(clip(from.phone, 40)), esc(clip(from.email, 120))] },
      { label: "Надіслати", lines: [esc(sendOn || "одразу після оплати"), `діє ${GIFT_VALID_MONTHS} міс. з дня оплати`] },
    ],
    quote: b.message ? clip(b.message, GIFT_MESSAGE_MAX) : undefined,
  });
  const write = contactButton(clip(from.phone, 40));
  try {
    await notifyManagers(html, { flow: "gift", links: write ? [write] : [] });
  } catch {
    return NextResponse.json({ ok: false, error: "notify failed" }, { status: 502 });
  }
  return NextResponse.json({ ok: true, id });
}
