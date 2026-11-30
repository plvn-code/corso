import { site } from "./site";

/**
 * CORSO look for the managers' Telegram notifications (HTML parse mode):
 *
 *   C O R S O   E D I T   C L U B
 *   ━━━━━━━━━━━━━━━━━━━━
 *   🛍 НОВЕ ЗАМОВЛЕННЯ  CR-123456
 *   30.11 · 14:05
 *
 *   КЛІЄНТ
 *   …
 *   ━━━━━━━━━━━━━━━━━━━━
 *
 * Every user value goes through esc(); manager-facing texts stay Ukrainian (CLAUDE.md).
 */

export const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const RULE = "━━━━━━━━━━━━━━━━━━━━";
const TZ = "Europe/Kyiv";

export const kyivTime = (d = new Date()) => d.toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
export const kyivStamp = (d = new Date()) =>
  `${d.toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit", timeZone: TZ })} · ${kyivTime(d)}`;

export const money = (n: number) => `${new Intl.NumberFormat("uk-UA").format(n)} ₴`;

/** Absolute link to a page of the site. */
export const url = (path: string) => (path.startsWith("http") ? path : `${site.url}${path}`);
export const link = (path: string, text: string) => `<a href="${esc(url(path))}">${esc(text)}</a>`;

/** Phone → digits with «+», for t.me/+380… and plain display. */
export const phoneDigits = (s: string) => {
  const d = s.replace(/[^\d]/g, "");
  if (d.length === 10 && d.startsWith("0")) return `+38${d}`;
  return d.length >= 10 ? `+${d}` : "";
};
export const tgUsername = (s: string) => {
  const m = s.trim().match(/^(?:@|https?:\/\/t\.me\/)([a-zA-Z][\w]{3,31})$/);
  return m ? m[1] : "";
};

/** «Write to the client» URL button: Telegram by @username, else Telegram by phone. */
export function contactButton(contact: string) {
  const user = tgUsername(contact);
  if (user) return { text: "✍️ Написати в Telegram", url: `https://t.me/${user}` };
  const phone = phoneDigits(contact);
  if (phone) return { text: "✍️ Написати в Telegram", url: `https://t.me/${phone}` };
  return null;
}

type Section = { label: string; lines: (string | false | null | undefined)[] } | false | null | undefined;

/**
 * Builds one notification. `lines` inside sections are already-safe HTML (wrap user values in esc()).
 * `quote` goes into a blockquote (client's own words).
 */
export function card(o: { icon: string; title: string; id?: string; sub?: string; sections: Section[]; quote?: string; note?: string }) {
  const out: string[] = [
    `<b>C O R S O</b>   <code>EDIT CLUB</code>`,
    RULE,
    `${o.icon} <b>${esc(o.title.toUpperCase())}</b>${o.id ? `   <code>${esc(o.id)}</code>` : ""}`,
    `<i>${esc(o.sub ?? kyivStamp())}</i>`,
  ];
  for (const s of o.sections) {
    if (!s) continue;
    const lines = s.lines.filter(Boolean) as string[];
    if (!lines.length) continue;
    out.push("", `<b>${esc(s.label.toUpperCase())}</b>`, ...lines);
  }
  if (o.quote) out.push("", `<blockquote>${esc(o.quote)}</blockquote>`);
  if (o.note) out.push("", `<i>${o.note}</i>`);
  out.push(RULE);
  return out.join("\n");
}
