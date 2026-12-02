"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "@/i18n/client";
import { useStore } from "@/lib/store";
import { site } from "@/lib/site";
import { CHAT_MAX, isContact } from "@/lib/chat";
import { Monogram } from "./Monogram";
import { IconClose, IconTelegram } from "./Icons";

/**
 * On-site chat «Чат з CORSO». Every message goes to the managers' Telegram group (/api/chat):
 * the first one opens a thread card, the next ones arrive as replies to it. The visitor leaves a name and a
 * phone / @Telegram once, so a manager can answer. History lives in localStorage (corso.chat.v1).
 * Open from anywhere: openChat({ about }) — e.g. the product page «Запитати про цю модель».
 */

type Msg = { id: number; text: string; at: number; status: "sending" | "sent" | "failed" };
type Saved = { name: string; contact: string; thread: { id: string; head: number } | null; msgs: Msg[]; thanked: boolean };

const KEY = "corso.chat.v1";
const EVENT = "corso:chat";
const empty: Saved = { name: "", contact: "", thread: null, msgs: [], thanked: false };

/** Opens the site chat; while the chat is off (bot not configured) falls back to the manager on Telegram. */
export function openChat(detail: { about?: string; text?: string } = {}) {
  const handled = !window.dispatchEvent(new CustomEvent(EVENT, { detail, cancelable: true }));
  if (!handled) window.open(site.manager, "_blank", "noopener,noreferrer");
}

function load(): Saved {
  try {
    return { ...empty, ...(JSON.parse(localStorage.getItem(KEY) || "null") ?? {}) };
  } catch {
    return empty;
  }
}

const time = (at: number) => new Date(at).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" });

export function SiteChat() {
  const { tr, lang } = useLang();
  const { bagOpen, user } = useStore();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [s, setS] = useState<Saved>(empty);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [about, setAbout] = useState("");
  const [askContact, setAskContact] = useState(false);
  const [form, setForm] = useState({ name: "", contact: "" });
  const [formErr, setFormErr] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sRef = useRef(s);
  sRef.current = s;

  useEffect(() => {
    setS(load());
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...s, msgs: s.msgs.slice(-60) }));
    } catch {
      /* storage unavailable */
    }
  }, [s, loaded]);

  // product pages: the chat knows which model the question is about
  useEffect(() => {
    if (!pathname.startsWith("/product/")) return setAbout("");
    const t = setTimeout(() => setAbout(document.title.replace(/\s+—\s+CORSO$/, "")), 300);
    return () => clearTimeout(t);
  }, [pathname]);

  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault(); // tells openChat() the chat is mounted
      const d = (e as CustomEvent<{ about?: string; text?: string }>).detail ?? {};
      if (d.about) setAbout(d.about);
      if (d.text) setDraft(d.text);
      setOpen(true);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("is-chat", open);
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 300);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [s.msgs.length, askContact, open, s.thanked]);

  const patch = (id: number, status: Msg["status"]) =>
    setS((p) => ({ ...p, msgs: p.msgs.map((m) => (m.id === id ? { ...m, status } : m)) }));

  /** Sends one message; threads keep their order because sending is sequential. */
  const deliver = useCallback(
    async (m: Msg, who: { name: string; contact: string }) => {
      patch(m.id, "sending");
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: m.text, ...who, page: pathname, about, lang, thread: sRef.current.thread }),
        });
        const j = (await res.json().catch(() => ({}))) as { ok?: boolean; thread?: Saved["thread"] };
        if (!res.ok || !j.ok) throw new Error();
        setS((p) => ({ ...p, thread: j.thread ?? p.thread, thanked: true, msgs: p.msgs.map((x) => (x.id === m.id ? { ...x, status: "sent" } : x)) }));
        sRef.current = { ...sRef.current, thread: j.thread ?? sRef.current.thread };
      } catch {
        patch(m.id, "failed");
      }
    },
    [pathname, about, lang],
  );

  async function flush(who: { name: string; contact: string }) {
    for (const m of sRef.current.msgs.filter((x) => x.status !== "sent")) await deliver(m, who);
  }

  function send(text: string) {
    const t = text.trim().slice(0, CHAT_MAX);
    if (!t) return;
    const m: Msg = { id: Date.now(), text: t, at: Date.now(), status: "sending" };
    setS((p) => ({ ...p, msgs: [...p.msgs, m] }));
    sRef.current = { ...sRef.current, msgs: [...sRef.current.msgs, m] };
    setDraft("");
    if (s.name && isContact(s.contact)) void deliver(m, { name: s.name, contact: s.contact });
    else {
      setForm({ name: s.name || user?.name || "", contact: s.contact || user?.phone || "" });
      setAskContact(true);
    }
  }

  function saveContact(e: React.FormEvent) {
    e.preventDefault();
    const who = { name: form.name.trim(), contact: form.contact.trim() };
    if (!who.name || !isContact(who.contact)) return setFormErr(true);
    setFormErr(false);
    setAskContact(false);
    setS((p) => ({ ...p, ...who }));
    void flush(who);
  }

  const chips = [
    about ? tr(`Питання про модель «${about}»`, `A question about «${about}»`) : tr("Допоможіть підібрати розмір", "Help me choose a size"),
    tr("Чи є модель у наявності?", "Is this piece in stock?"),
    tr("Доставка і оплата", "Delivery & payment"),
    tr("Обмін і повернення", "Exchange & returns"),
  ];
  const hidden = pathname.startsWith("/checkout") || bagOpen;
  const pending = s.msgs.some((m) => m.status !== "sent");

  return (
    <>
      <button className={`chat-fab${hidden || open ? " is-hidden" : ""}`} onClick={() => setOpen(true)} aria-label={tr("Чат з CORSO", "Chat with CORSO")}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
          <path d="M4 5.5h16v10.5H9.5L5.5 19.5V16H4z" strokeLinejoin="round" />
          <path d="M8 9.5h8M8 12.5h5" strokeLinecap="round" />
        </svg>
        <span className="chat-fab__label">{tr("Чат з CORSO", "Chat with CORSO")}</span>
        {s.thanked && <i className="chat-fab__dot" aria-hidden />}
      </button>

      <div className={`chat-scrim${open ? " is-open" : ""}`} onClick={() => setOpen(false)} />
      <section className={`chat${open ? " is-open" : ""}`} role="dialog" aria-modal="true" aria-hidden={!open} aria-label={tr("Чат з CORSO", "Chat with CORSO")}>
        <header className="chat__head">
          <span className="chat__ava" aria-hidden>
            <Monogram />
          </span>
          <div className="chat__who">
            <b>CORSO EDIT CLUB</b>
            <small>
              <i className="chat__live" /> {tr("відповідаємо швидко", "we reply fast")}
            </small>
          </div>
          <button className="chat__x" onClick={() => setOpen(false)} aria-label={tr("Закрити", "Close")}>
            <IconClose />
          </button>
        </header>

        <div className="chat__list" ref={listRef}>
          <p className="chat__day">CORSO · Style has an address</p>
          <div className="cm cm--corso">
            <p>
              {tr(
                "Вітаємо в CORSO EDIT CLUB 🤍 Підкажемо з розміром, наявністю чи замовленням — напишіть нам, менеджер відповість найближчим часом.",
                "Welcome to CORSO EDIT CLUB 🤍 We will help with sizing, availability or your order — write to us and our manager will reply shortly.",
              )}
            </p>
          </div>

          {s.msgs.map((m) => (
            <div key={m.id} className="cm cm--me">
              <p>{m.text}</p>
              <span className="cm__meta">
                {time(m.at)} ·{" "}
                {m.status === "sent" ? (
                  tr("✓ доставлено менеджеру", "✓ delivered")
                ) : m.status === "failed" ? (
                  <button type="button" onClick={() => void deliver(m, { name: s.name, contact: s.contact })}>
                    {tr("не надіслано · повторити", "not sent · retry")}
                  </button>
                ) : (
                  tr("надсилаємо…", "sending…")
                )}
              </span>
            </div>
          ))}

          {askContact && (
            <form className="cm cm--corso cm--form" onSubmit={saveContact} noValidate>
              <p>{tr("Як менеджеру з вами звʼязатися? Залиште імʼя та телефон або нік у Telegram.", "How can our manager reach you? Leave your name and a phone number or Telegram @username.")}</p>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={tr("Імʼя", "Name")} autoComplete="name" maxLength={60} />
              <input
                value={form.contact}
                onChange={(e) => setForm({ ...form, contact: e.target.value })}
                placeholder={tr("+380… або @нік", "+380… or @username")}
                autoComplete="tel"
                inputMode="text"
                maxLength={40}
              />
              {formErr && <small className="cm__err">{tr("Вкажіть імʼя та телефон (+380…) або @нік у Telegram.", "Please enter your name and a phone (+380…) or Telegram @username.")}</small>}
              <button className="btn btn--dark btn--block">{tr("Надіслати менеджеру", "Send to our manager")}</button>
            </form>
          )}

          {s.thanked && !pending && !askContact && (
            <div className="cm cm--corso">
              <p>
                {tr(
                  `Дякуємо${s.name ? `, ${s.name}` : ""}! Повідомлення вже в менеджера CORSO — відповімо в Telegram або за номером ${s.contact}.`,
                  `Thank you${s.name ? `, ${s.name}` : ""}! Your message is with the CORSO manager — we will reply on Telegram or at ${s.contact}.`,
                )}
              </p>
              {site.bot && (
                <a className="cm__tg" href={`https://t.me/${site.bot}?start=site`} target="_blank" rel="noopener noreferrer">
                  <IconTelegram width={15} height={15} /> {tr("Продовжити в Telegram", "Continue on Telegram")}
                </a>
              )}
            </div>
          )}

          {s.msgs.length === 0 && !askContact && (
            <div className="chat__chips">
              {chips.map((c) => (
                <button key={c} type="button" onClick={() => send(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>

        {about && (
          <p className="chat__about">
            {tr("Про модель:", "About:")} <b>{about}</b>
          </p>
        )}
        <form
          className="chat__bar"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            maxLength={CHAT_MAX}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(draft);
              }
            }}
            placeholder={tr("Напишіть повідомлення…", "Write a message…")}
            aria-label={tr("Повідомлення", "Message")}
          />
          <button className="chat__send" disabled={!draft.trim()} aria-label={tr("Надіслати", "Send")}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </form>
        <p className="chat__fine">
          {s.contact ? (
            <>
              {tr("Відповімо:", "We reply to:")} {s.contact} ·{" "}
              <button
                type="button"
                onClick={() => {
                  setForm({ name: s.name, contact: s.contact });
                  setAskContact(true);
                }}
              >
                {tr("змінити", "change")}
              </button>
            </>
          ) : (
            tr("Повідомлення надходять менеджерам CORSO в Telegram.", "Messages go straight to the CORSO managers on Telegram.")
          )}
        </p>
      </section>
    </>
  );
}
