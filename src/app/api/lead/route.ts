import { NextResponse } from "next/server";
import { limited } from "@/lib/ratelimit";
import { clip, notifyManagers } from "@/lib/telegram";
import { card, contactButton, esc } from "@/lib/tgformat";

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

/**
 * Small signals for the managers' group:
 *  • newsletter — «The CORSO Letter» e-mail from the footer
 *  • signup     — a new account (eligible for −5% on the first order)
 */
export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (limited(req, "lead", 6, 10 * 60_000)) return NextResponse.json({ ok: false }, { status: 429 });
  const email = clip(b.email, 120);
  if (!isEmail(email)) return NextResponse.json({ ok: false, error: "invalid" }, { status: 422 });

  let html: string;
  let write: ReturnType<typeof contactButton> = null;
  if (b.kind === "signup") {
    const name = clip(b.name, 80);
    const phone = clip(b.phone, 40);
    html = card({
      icon: "🤍",
      title: "Нова реєстрація",
      sections: [
        { label: "Клієнт", lines: [`<b>${esc(name || "—")}</b>`, phone && esc(phone), esc(email)] },
        { label: "Бонус", lines: ["🏷 −5% на перше замовлення"] },
      ],
    });
    write = phone ? contactButton(phone) : null;
  } else {
    html = card({ icon: "✉️", title: "Підписка · The CORSO Letter", sections: [{ label: "E-mail", lines: [esc(email)] }] });
  }
  try {
    await notifyManagers(html, { links: write ? [write] : [] });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
