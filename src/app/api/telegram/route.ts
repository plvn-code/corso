import { NextResponse } from "next/server";
import { site } from "@/lib/site";
import { FLOWS, chatIds, clip, flowKeyboard, notifyManagers, tg, type FlowName } from "@/lib/telegram";
import { RULE, card, esc, kyivTime, url } from "@/lib/tgformat";

/**
 * Webhook of the CORSO Telegram bot.
 *  Managers' group:
 *   • status buttons under notifications (FLOWS in lib/telegram) — appends «status: who · time»;
 *   • a Reply to a client's Telegram message (#u<id>) → the bot sends the answer to that client;
 *   • /id — shows the chat id; greets a group when the bot is added.
 *  Clients (private chat with the bot):
 *   • /start — CORSO greeting with the brand photo and buttons to the site;
 *   • any message → managers' group as a card (answer with Reply).
 * Env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, TELEGRAM_WEBHOOK_SECRET. Setup: docs/TELEGRAM.md.
 */

type User = { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string; is_bot?: boolean };
type Chat = { id: number; type: string; title?: string };
type Entity = { type: string; offset: number; length: number; url?: string };
type Button = { text: string; url?: string; callback_data?: string };
type Message = {
  message_id: number;
  chat: Chat;
  from?: User;
  text?: string;
  caption?: string;
  entities?: Entity[];
  reply_markup?: { inline_keyboard: Button[][] };
  reply_to_message?: Message;
};
type Update = {
  message?: Message;
  callback_query?: { id: string; from: User; data?: string; message?: Message };
  my_chat_member?: { chat: Chat; new_chat_member: { status: string } };
};

const ok = () => NextResponse.json({ ok: true });
const who = (u: User) => [u.first_name, u.last_name].filter(Boolean).join(" ") || (u.username ? `@${u.username}` : "Менеджер");
const isManagers = (chat: Chat) => chatIds().includes(String(chat.id));

function idReply(chat: Chat) {
  return [
    `<b>C O R S O</b>   <code>EDIT CLUB</code>`,
    RULE,
    `ID цього чату: <code>${chat.id}</code>`,
    isManagers(chat)
      ? "✅ Сюди надходять замовлення, заявки та чат із сайту."
      : chat.type === "private"
        ? "Щоб отримувати замовлення, додайте мене в робочу групу менеджерів."
        : "Передайте цей ID розробнику сайту — і замовлення почнуть надходити сюди.",
  ].join("\n");
}

/** Client greeting (Ukrainian / English by the Telegram app language). */
function greeting(u?: User) {
  const en = !!u?.language_code && !/^(uk|ru|be)/.test(u.language_code);
  const caption = en
    ? [
        `<b>C O R S O</b>   <code>EDIT CLUB</code>`,
        "",
        "Welcome to CORSO EDIT CLUB 🤍",
        "A Ukrainian brand of premium women's clothing: our own production in Dnipro, Italian fabrics.",
        "",
        "Write your question right here — sizing, availability, an order. A CORSO manager will reply in this chat.",
      ]
    : [
        `<b>C O R S O</b>   <code>EDIT CLUB</code>`,
        "",
        "Вітаємо в CORSO EDIT CLUB 🤍",
        "Український бренд жіночого одягу преміальної якості: власне виробництво в Дніпрі, італійські тканини.",
        "",
        "Напишіть питання прямо сюди — підбір розміру, наявність, замовлення. Менеджер CORSO відповість у цьому чаті.",
      ];
  const b = (uk: string, eng: string, path: string) => ({ text: en ? eng : uk, url: url(path) });
  const keyboard = {
    inline_keyboard: [
      [b("🛍 Каталог", "🛍 Shop", "/catalog"), b("✦ Новинки", "✦ New in", "/catalog?c=new")],
      [b("📏 Розмірна сітка", "📏 Size guide", "/info/rozmirna-sitka"), b("🚚 Оплата і доставка", "🚚 Delivery", "/info/oplata-i-dostavka")],
      [b("🎁 Сертифікат", "🎁 Gift card", "/gift-certificate"), { text: en ? "📍 Store · Dnipro" : "📍 Магазин · Дніпро", url: site.maps }],
      [{ text: "Instagram · @corso.edit.club", url: site.instagram }],
    ],
  };
  return { caption: caption.join("\n"), keyboard };
}

export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return new NextResponse("forbidden", { status: 403 });
  const u = (await req.json().catch(() => null)) as Update | null;
  if (!u) return ok();

  try {
    /* ---- status buttons ---- */
    const cq = u.callback_query;
    if (cq) {
      const [, flow, step] = (cq.data ?? "").split(":") as [string, FlowName, string];
      const m = cq.message;
      const st = FLOWS[flow]?.steps[step];
      if (!st || !m || !isManagers(m.chat) || !m.text) {
        await tg("answerCallbackQuery", { callback_query_id: cq.id, text: "Ця кнопка тут не працює." });
        return ok();
      }
      // keep the url buttons (e.g. «Написати в Telegram»), swap the status ones
      const links = (m.reply_markup?.inline_keyboard ?? []).flat().filter((x) => x.url);
      const text = `${m.text}\n${st.line}: ${who(cq.from)} · ${kyivTime()}`;
      await tg("editMessageText", {
        chat_id: m.chat.id,
        message_id: m.message_id,
        text,
        entities: m.entities ?? [],
        link_preview_options: { is_disabled: true },
        reply_markup: flowKeyboard(flow, st.next, links),
      });
      await tg("answerCallbackQuery", { callback_query_id: cq.id, text: st.toast });
      return ok();
    }

    /* ---- bot added to a group ---- */
    const mcm = u.my_chat_member;
    if (mcm && mcm.chat.type !== "private" && ["member", "administrator"].includes(mcm.new_chat_member.status)) {
      await tg("sendMessage", { chat_id: mcm.chat.id, text: idReply(mcm.chat), parse_mode: "HTML" });
      return ok();
    }

    const m = u.message;
    if (!m || m.from?.is_bot) return ok();
    const cmd = m.text?.trim().split(/[\s@]/)[0].toLowerCase();

    /* ---- managers' group ---- */
    if (m.chat.type !== "private") {
      if (cmd === "/id" || cmd === "/start") {
        await tg("sendMessage", { chat_id: m.chat.id, text: idReply(m.chat), parse_mode: "HTML" });
        return ok();
      }
      if (!isManagers(m.chat) || !m.reply_to_message) return ok();
      const replied = m.reply_to_message.text ?? m.reply_to_message.caption ?? "";
      const tag = replied.match(/#u(\d+)/);
      if (tag) {
        const r = await tg("copyMessage", { chat_id: Number(tag[1]), from_chat_id: m.chat.id, message_id: m.message_id });
        await tg("setMessageReaction", { chat_id: m.chat.id, message_id: m.message_id, reaction: [{ type: "emoji", emoji: r.ok ? "👌" : "🤷" }] });
        if (!r.ok) await tg("sendMessage", { chat_id: m.chat.id, reply_parameters: { message_id: m.message_id }, text: "Не вдалося доставити: клієнт зупинив бота." });
      } else if (/#S[A-Z0-9]{4}/.test(replied)) {
        await tg("sendMessage", {
          chat_id: m.chat.id,
          reply_parameters: { message_id: m.message_id },
          text: "ℹ️ Це чат із сайту — клієнт не бачить відповідей тут. Напишіть йому кнопкою «✍️ Написати в Telegram» під карткою або зателефонуйте.",
        });
      }
      return ok();
    }

    /* ---- client in a private chat ---- */
    if (cmd === "/start") {
      const g = greeting(m.from);
      const photo = await tg("sendPhoto", {
        chat_id: m.chat.id,
        photo: url("/images/editorial/hero-burgundy.jpg"),
        caption: g.caption,
        parse_mode: "HTML",
        reply_markup: g.keyboard,
      });
      if (!photo.ok) await tg("sendMessage", { chat_id: m.chat.id, text: g.caption, parse_mode: "HTML", reply_markup: g.keyboard });
      return ok();
    }

    const from = m.from ?? { id: m.chat.id };
    const body = m.text ?? m.caption ?? "";
    const html = card({
      icon: "✉️",
      title: "Повідомлення в Telegram",
      id: `#u${m.chat.id}`,
      sections: [{ label: "Клієнт", lines: [`<b>${esc(who(from))}</b>`, from.username ? `@${esc(from.username)}` : ""] }],
      quote: body ? clip(body, 3500) : undefined,
      note: `${body ? "" : "Вкладення — нижче. "}↩︎ Відповідайте реплаєм на цю картку — бот передасть відповідь клієнту.`,
    });
    const links = from.username ? [{ text: "✍️ Відкрити чат", url: `https://t.me/${from.username}` }] : [];
    const head = await notifyManagers(html, { flow: "chat", links }).catch(() => null);
    if (!m.text && head) {
      for (const id of chatIds()) await tg("copyMessage", { chat_id: id, from_chat_id: m.chat.id, message_id: m.message_id, reply_parameters: { message_id: head, allow_sending_without_reply: true } });
    }
    await tg("setMessageReaction", { chat_id: m.chat.id, message_id: m.message_id, reaction: [{ type: "emoji", emoji: "👌" }] });
  } catch (e) {
    console.error("[telegram webhook]", e);
  }
  // Always 200 so Telegram does not resend the same update
  return ok();
}

export function GET() {
  return ok();
}
