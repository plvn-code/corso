import { NextResponse } from "next/server";
import { clip, notifyManagers } from "@/lib/telegram";
import { card, contactButton, esc } from "@/lib/tgformat";

/** Online return / exchange request (page «Обмін і повернення») → managers' Telegram chat (or log). */
export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const kind = b.kind === "exchange" ? "exchange" : "return";
  const name = clip(b.name, 80).trim();
  const phone = clip(b.phone, 40).trim();
  const items = clip(b.items, 600).trim();
  const wish = clip(b.wish, 200).trim();
  if (!name || phone.replace(/[^\d]/g, "").length < 10 || !items || b.confirm !== true || (kind === "exchange" && !wish)) {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 422 });
  }
  const id = `R-${Date.now().toString().slice(-6)}`;
  const html = card({
    icon: kind === "exchange" ? "🔄" : "↩️",
    title: kind === "exchange" ? "Заява на обмін" : "Заява на повернення",
    id,
    sections: [
      { label: "Клієнт", lines: [`<b>${esc(name)}</b>`, esc(phone), !!b.order && `Замовлення: <code>${esc(clip(b.order, 40))}</code>`] },
      { label: "Товар", lines: [esc(items)] },
      { label: "Причина", lines: [esc(clip(b.reason, 120) || "—")] },
      kind === "exchange" && { label: "Бажаний розмір / колір", lines: [esc(wish)] },
    ],
    quote: b.comment ? clip(b.comment, 500) : undefined,
    note: "Клієнт підтвердив: річ не була у використанні, бірки й пакування збережено, є чек.",
  });
  const write = contactButton(phone);
  try {
    await notifyManagers(html, { flow: "ret", links: write ? [write] : [] });
  } catch {
    return NextResponse.json({ ok: false, error: "notify failed" }, { status: 502 });
  }
  return NextResponse.json({ ok: true, id });
}
