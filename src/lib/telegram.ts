/**
 * CORSO Telegram bot — server only.
 *  TELEGRAM_BOT_TOKEN       — token from @BotFather
 *  TELEGRAM_CHAT_ID         — managers' group id (negative number); several ids comma-separated are allowed
 *  TELEGRAM_WEBHOOK_SECRET  — random string; Telegram sends it back so /api/telegram knows the call is real
 * Without a token every message is only logged (demo mode), so the site keeps working before setup.
 * Message layout: src/lib/tgformat.ts · status buttons: FLOWS below · webhook: src/app/api/telegram/route.ts
 */

const token = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
export const chatIds = () =>
  (process.env.TELEGRAM_CHAT_ID ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
export const tgConfigured = () => Boolean(token() && chatIds().length);

type TgResult<T> = { ok: boolean; result?: T; description?: string; parameters?: { migrate_to_chat_id?: number } };

/** Bot API call; never throws — returns { ok: false } on network / API errors. */
export async function tg<T = unknown>(method: string, payload: Record<string, unknown>): Promise<TgResult<T>> {
  if (!token()) {
    console.log(`[telegram:demo] ${method}`, JSON.stringify(payload).slice(0, 1500));
    return { ok: false, description: "no token" };
  }
  try {
    const r = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    return (await r.json()) as TgResult<T>;
  } catch (e) {
    return { ok: false, description: String(e) };
  }
}

/* ---------- status buttons under notifications ---------- */

type Step = { button: string; line: string; toast: string };
type Flow = { start: string[]; steps: Record<string, Step & { next: string[] }> };

/**
 * Each notification type has its own status chain. Pressing a button appends «<line>: <who> · <time>»
 * to the message and swaps the buttons for the next steps (callback data `st:<flow>:<step>`).
 */
export const FLOWS: Record<string, Flow> = {
  order: {
    start: ["accept", "cancel"],
    steps: {
      accept: { button: "✅ Прийняти", line: "✅ Прийнято", toast: "Замовлення прийнято", next: ["ship", "cancel"] },
      ship: { button: "📦 Відправлено", line: "📦 Відправлено", toast: "Позначено як відправлене", next: [] },
      cancel: { button: "✕ Скасувати", line: "✕ Скасовано", toast: "Замовлення скасовано", next: [] },
    },
  },
  gift: {
    start: ["paid", "cancel"],
    steps: {
      paid: { button: "💳 Оплачено", line: "💳 Оплачено", toast: "Позначено як оплачений", next: ["sent"] },
      sent: { button: "📨 Сертифікат надіслано", line: "📨 Сертифікат надіслано", toast: "Сертифікат надіслано", next: [] },
      cancel: { button: "✕ Скасувати", line: "✕ Скасовано", toast: "Скасовано", next: [] },
    },
  },
  ret: {
    start: ["accept"],
    steps: {
      accept: { button: "✅ Взяти в роботу", line: "✅ В роботі", toast: "Заяву взято в роботу", next: ["done"] },
      done: { button: "✔︎ Виконано", line: "✔︎ Виконано", toast: "Заяву закрито", next: [] },
    },
  },
  chat: {
    start: ["answered"],
    steps: {
      answered: { button: "✔︎ Відповіли", line: "✔︎ Відповіли", toast: "Позначено: відповіли", next: [] },
    },
  },
};

export type FlowName = keyof typeof FLOWS;
type Button = { text: string; callback_data?: string; url?: string };

export function flowKeyboard(flow: FlowName, steps: string[], links: Button[] = []) {
  const f = FLOWS[flow];
  const status = steps.filter((s) => f.steps[s]).map((s) => ({ text: f.steps[s].button, callback_data: `st:${flow}:${s}` }));
  const rows: Button[][] = [];
  if (links.length) rows.push(links);
  if (status.length) rows.push(status);
  return { inline_keyboard: rows };
}

/* ---------- delivery to the managers' group ---------- */

type Sent = { message_id: number };

/**
 * Sends an HTML notification to every managers' chat. Follows a group → supergroup migration once.
 * Returns the message id in the first chat (used to thread site-chat messages), or null.
 * Demo mode (no token / chat): only logs and resolves to null.
 */
export async function notifyManagers(
  html: string,
  opts: { flow?: FlowName; links?: Button[]; replyTo?: number } = {},
): Promise<number | null> {
  if (!tgConfigured()) {
    console.log("[managers:demo]\n" + html.replace(/<[^>]+>/g, ""));
    return null;
  }
  const markup = opts.flow || opts.links?.length ? flowKeyboard(opts.flow ?? "chat", opts.flow ? FLOWS[opts.flow].start : [], opts.links) : undefined;
  let first: number | null = null;
  let delivered = false;
  for (const id of chatIds()) {
    const payload: Record<string, unknown> = {
      chat_id: id,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(markup ? { reply_markup: markup } : {}),
      ...(opts.replyTo && first === null ? { reply_parameters: { message_id: opts.replyTo, allow_sending_without_reply: true } } : {}),
    };
    let r = await tg<Sent>("sendMessage", payload);
    const moved = r.parameters?.migrate_to_chat_id;
    if (!r.ok && moved) {
      console.error(`[telegram] chat ${id} became ${moved} — update TELEGRAM_CHAT_ID`);
      r = await tg<Sent>("sendMessage", { ...payload, chat_id: moved });
    }
    if (r.ok) {
      delivered = true;
      if (first === null) first = r.result?.message_id ?? null;
    } else console.error("[telegram] sendMessage", id, r.description);
  }
  if (!delivered) throw new Error("telegram: not delivered");
  return first;
}

/** Plain-text clip used for every user-provided value (HTML escaping happens in tgformat). */
export const clip = (v: unknown, n = 200) => String(v ?? "").slice(0, n).trim();
