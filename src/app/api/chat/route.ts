import { NextResponse } from "next/server";
import { CHAT_MAX, isContact } from "@/lib/chat";
import { limited } from "@/lib/ratelimit";
import { clip, notifyManagers } from "@/lib/telegram";
import { card, contactButton, esc, link } from "@/lib/tgformat";

/**
 * On-site chat → managers' Telegram group.
 * The first message of a visitor opens a thread: a CORSO card with name, contact, page and the text,
 * buttons «✍️ Написати в Telegram» + «✔︎ Відповіли». Later messages are sent as replies to that card
 * (the client keeps `thread = { id, head }` in localStorage), so the whole conversation stays together.
 * Managers answer the visitor in Telegram / by phone (the site has no inbox yet — see docs/TELEGRAM.md).
 */
export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (b.website) return NextResponse.json({ ok: true }); // honeypot: bots fill every field
  if (limited(req, "chat", 15, 10 * 60_000)) return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });

  const text = clip(b.text, CHAT_MAX);
  const name = clip(b.name, 60);
  const contact = clip(b.contact, 40);
  if (!text || !name || !isContact(contact)) return NextResponse.json({ ok: false, error: "invalid" }, { status: 422 });

  const page = /^\/[\w\-/?=&.%]*$/.test(String(b.page ?? "")) ? clip(b.page, 160) : "/";
  const about = clip(b.about, 120);
  const en = b.lang === "en";
  const t = (b.thread ?? {}) as Record<string, unknown>;
  const threadId = /^S[A-Z0-9]{4}$/.test(String(t.id ?? "")) ? String(t.id) : "";
  const head = Number.isInteger(t.head) && Number(t.head) > 0 ? Number(t.head) : 0;

  try {
    if (threadId && head) {
      // Follow-up message → reply to the thread card
      const html = `💬 <b>${esc(name)}</b>   <code>#${threadId}</code>${page !== "/" ? `  ·  ${link(page, about || page)}` : ""}\n<blockquote>${esc(text)}</blockquote>`;
      await notifyManagers(html, { replyTo: head });
      return NextResponse.json({ ok: true, thread: { id: threadId, head } });
    }

    const id = `S${Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, "0")}`;
    const write = contactButton(contact);
    const html = card({
      icon: "💬",
      title: "Чат на сайті",
      id: `#${id}`,
      sections: [
        { label: "Клієнт", lines: [`<b>${esc(name)}</b>`, esc(contact), en && "🇬🇧 пише англійською версією сайту"] },
        { label: "Сторінка", lines: [link(page, about || (page === "/" ? "Головна" : page))] },
      ],
      quote: text,
      note: "Відповідайте клієнту в Telegram (кнопка нижче) або за телефоном. Наступні повідомлення цього клієнта прийдуть відповіддю на цю картку.",
    });
    const msgId = await notifyManagers(html, { flow: "chat", links: write ? [write] : [] });
    return NextResponse.json({ ok: true, thread: msgId ? { id, head: msgId } : null });
  } catch {
    return NextResponse.json({ ok: false, error: "notify failed" }, { status: 502 });
  }
}
