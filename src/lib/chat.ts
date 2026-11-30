/** Shared rules of the on-site chat (client widget + /api/chat). */
export const CHAT_MAX = 1000;

/** Phone (≥ 10 digits) or Telegram @username — something a manager can answer to. */
export function isContact(s: string) {
  const v = s.trim();
  if (/^@[a-zA-Z][\w]{3,31}$/.test(v)) return true;
  const d = v.replace(/[^\d]/g, "");
  return /^[+\d\s()-]+$/.test(v) && d.length >= 10 && d.length <= 15;
}
