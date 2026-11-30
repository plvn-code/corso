// Налаштування Telegram-бота CORSO.
//   node scripts/telegram-setup.mjs chats    — групи/чати, де бот уже є (запускати ДО webhook)
//   node scripts/telegram-setup.mjs profile  — імʼя, опис, команди, кнопка «Магазин» (сайт усередині Telegram)
//   node scripts/telegram-setup.mjs webhook  — вебхук на прод-сайт (+ profile)
//   node scripts/telegram-setup.mjs test     — тестові картки в TELEGRAM_CHAT_ID
// Значення беруться з .env.local: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, TELEGRAM_WEBHOOK_SECRET, NEXT_PUBLIC_SITE_URL.
// Аватар (docs/bot-avatar.png) ставиться вручну: @BotFather → /setuserpic.
import { existsSync, readFileSync } from "node:fs";

const file = new URL("../.env.local", import.meta.url);
const env = existsSync(file)
  ? Object.fromEntries(
      readFileSync(file, "utf8")
        .split("\n")
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
    )
  : {};
const TOKEN = env.TELEGRAM_BOT_TOKEN;
const SITE = (process.env.SITE_URL || env.NEXT_PUBLIC_SITE_URL || "https://corso-edit-club.vercel.app").replace(/\/$/, "");
if (!TOKEN) throw new Error("TELEGRAM_BOT_TOKEN порожній у .env.local");

const call = async (method, body = {}, tries = 3) => {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  const wait = j.parameters?.retry_after;
  if (!j.ok && wait && tries > 0) {
    console.log(`Telegram просить зачекати ${wait} с…`);
    await new Promise((res) => setTimeout(res, (wait + 1) * 1000));
    return call(method, body, tries - 1);
  }
  if (!j.ok) throw new Error(`${method}: ${j.description}`);
  return j.result;
};

const me = await call("getMe");
console.log(`Бот: @${me.username} (${me.first_name})`);
const cmd = process.argv[2];

async function profile() {
  await call("setMyName", { name: "CORSO EDIT CLUB" });
  await call("setMyName", { name: "CORSO EDIT CLUB", language_code: "en" });
  await call("setMyShortDescription", { short_description: "Український бренд жіночого одягу преміальної якості · Made in Ukraine" });
  await call("setMyShortDescription", { short_description: "Ukrainian premium womenswear brand · Made in Ukraine", language_code: "en" });
  await call("setMyDescription", {
    description:
      "CORSO EDIT CLUB — український бренд жіночого одягу преміальної якості. Власне виробництво в Дніпрі, італійські тканини.\n\nНатисніть «Почати» і напишіть питання — підбір розміру, наявність, замовлення. Менеджер CORSO відповість у цьому чаті.",
  });
  await call("setMyDescription", {
    description:
      "CORSO EDIT CLUB — a Ukrainian brand of premium women's clothing. Our own production in Dnipro, Italian fabrics.\n\nPress «Start» and ask anything — sizing, availability, orders. A CORSO manager will reply in this chat.",
    language_code: "en",
  });
  await call("setMyCommands", { commands: [{ command: "start", description: "Вітання та розділи сайту" }], scope: { type: "all_private_chats" } });
  await call("setMyCommands", { commands: [{ command: "id", description: "ID цього чату" }], scope: { type: "all_group_chats" } });
  if (SITE.startsWith("https://")) {
    await call("setChatMenuButton", { menu_button: { type: "web_app", text: "Магазин", web_app: { url: SITE } } });
    console.log("Кнопка меню «Магазин» →", SITE);
  }
  console.log("Профіль бота оновлено. Аватар: @BotFather → /setuserpic → docs/bot-avatar.png");
}

if (cmd === "chats") {
  const ups = await call("getUpdates", { allowed_updates: ["message", "my_chat_member"] });
  const chats = new Map();
  for (const u of ups) {
    const c = u.message?.chat ?? u.my_chat_member?.chat;
    if (c) chats.set(c.id, `${c.type}: ${c.title ?? [c.first_name, c.last_name].filter(Boolean).join(" ")}`);
  }
  if (!chats.size) console.log("Оновлень немає. Додайте бота в групу менеджерів і напишіть там /id.");
  for (const [id, t] of chats) console.log(`${id}\t${t}`);
}

if (cmd === "profile") await profile();

if (cmd === "webhook") {
  if (!env.TELEGRAM_WEBHOOK_SECRET) throw new Error("TELEGRAM_WEBHOOK_SECRET порожній у .env.local");
  await call("setWebhook", {
    url: `${SITE}/api/telegram`,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query", "my_chat_member"],
    drop_pending_updates: true,
  });
  await profile();
  console.log("Вебхук:", (await call("getWebhookInfo")).url);
}

if (cmd === "test") {
  const text = [
    "<b>C O R S O</b>   <code>EDIT CLUB</code>",
    "━━━━━━━━━━━━━━━━━━━━",
    "✅ <b>БОТ ПІДКЛЮЧЕНО</b>",
    "",
    "Сюди надходитимуть:",
    "🛍 замовлення · 💬 чат із сайту · ✉️ повідомлення боту",
    "🎁 сертифікати · ↩️ обмін і повернення · 🤍 реєстрації · підписки",
    "━━━━━━━━━━━━━━━━━━━━",
  ].join("\n");
  for (const id of (env.TELEGRAM_CHAT_ID || "").split(",").filter(Boolean)) {
    await call("sendMessage", { chat_id: id, text, parse_mode: "HTML" });
    console.log("Надіслано в", id);
  }
}
