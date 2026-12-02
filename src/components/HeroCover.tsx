"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLang } from "@/i18n/client";

/**
 * Magazine-cover hero with the client's campaign photos (2026-12-02).
 * Phones: 5 slides, one photo each (every photo is seen). From 760px: 3 slides, a pair side by side.
 * Both sets are in the DOM (CSS shows one), so there is no layout jump before hydration.
 */
type Cap = { kicker: string; title: string; titleEn: string; href: string };
type Pic = { src: string; pos: string };

const E = "/images/editorial/";
const PIC = {
  feather: { src: `${E}hero-feather.jpg`, pos: "50% 30%" },
  feather2: { src: `${E}hero-feather-2.jpg`, pos: "28% 40%" },
  fur: { src: `${E}hero-fur.jpg`, pos: "50% 40%" },
  navy: { src: `${E}hero-navy-puffer.jpg`, pos: "48% 30%" },
  noir: { src: `${E}hero-noir-motion.jpg`, pos: "45% 30%" },
} satisfies Record<string, Pic>;

const CAP = {
  silhouette: { kicker: "Edit Club · New In", title: "Архітектура силуету", titleEn: "The architecture of a silhouette", href: "/catalog?c=new" },
  words: { kicker: "Burgundy · Edit Club", title: "Без зайвих слів", titleEn: "Without extra words", href: "/catalog?c=new" },
  winter: { kicker: "Fall Winter 26/27 · Noir", title: "Зима в прочитанні CORSO", titleEn: "Winter, the CORSO way", href: "/catalog?col=fw26" },
  colour: { kicker: "Deep Navy · Burgundy", title: "Колір, що пасує внутрішньому стану", titleEn: "A colour that matches your mood", href: "/catalog?c=puhovyky" },
  motion: { kicker: "Puffers · Noir", title: "Місто в русі", titleEn: "The city in motion", href: "/catalog?c=puhovyky" },
} satisfies Record<string, Cap>;

const MOBILE: { imgs: Pic[]; cap: Cap }[] = [
  { imgs: [PIC.feather], cap: CAP.silhouette },
  { imgs: [PIC.feather2], cap: CAP.words },
  { imgs: [PIC.fur], cap: CAP.winter },
  { imgs: [PIC.navy], cap: CAP.colour },
  { imgs: [PIC.noir], cap: CAP.motion },
];
const DESKTOP: { imgs: Pic[]; cap: Cap }[] = [
  { imgs: [PIC.feather, { ...PIC.feather2, pos: "50% 35%" }], cap: CAP.silhouette },
  { imgs: [PIC.fur, PIC.noir], cap: CAP.winter },
  { imgs: [PIC.navy, { ...PIC.feather2, pos: "50% 35%" }], cap: CAP.colour },
];

export function HeroCover() {
  const { lang, tr } = useLang();
  const [i, setI] = useState(0);
  const [desk, setDesk] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 760px)");
    const on = () => setDesk(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const slides = desk ? DESKTOP : MOBILE;
  const cur = i % slides.length;
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((n) => (n + 1) % slides.length), 6500);
    return () => clearInterval(t);
  }, [i, slides.length]);
  const s = slides[cur].cap;
  const set = (list: typeof MOBILE, kind: "m" | "d", on: number) =>
    list.map((sl, k) => (
      <div key={`${kind}${k}`} className={`cover__img cover__img--${kind}${k === on ? " is-on" : ""}`} aria-hidden>
        {sl.imgs.map((im, j) => (
          <div className="cover__pane" key={im.src + j}>
            <Image
              src={im.src}
              alt=""
              fill
              priority={k === 0}
              sizes={kind === "m" ? "(max-width: 760px) 100vw, 1px" : "(max-width: 760px) 1px, 50vw"}
              quality={90}
              style={{ objectPosition: im.pos }}
            />
          </div>
        ))}
      </div>
    ));
  return (
    <section className="cover" aria-label={tr("CORSO — осінь-зима 26/27", "CORSO — fall winter 26/27")}>
      {set(MOBILE, "m", desk ? -1 : i % MOBILE.length)}
      {set(DESKTOP, "d", desk ? i % DESKTOP.length : 0)}
      <div className="cover__shade" aria-hidden />
      <div className="cover__issue" aria-hidden>
        <span>Edit Club</span>
        <span>Fall Winter 26/27</span>
        <span>Made in Ukraine</span>
      </div>
      <div className="cover__lines">
        <p className="cover__kicker" key={`k${cur}`}>
          {s.kicker}
        </p>
        <Link href={s.href} className="cover__title" key={`t${cur}`}>
          {lang === "en" ? s.titleEn : s.title}
        </Link>
      </div>
      <h1 className="cover__mast">CORSO</h1>
      <div className="cover__foot">
        <Link href="/catalog?col=fw26" className="ulink">
          {tr("Дивитись колекцію", "Shop the collection")}
        </Link>
        <div className="cover__dots" role="tablist" aria-label={tr("Слайди", "Slides")}>
          {slides.map((sl, k) => (
            <button
              key={k}
              role="tab"
              aria-selected={k === cur}
              aria-label={`${tr("Слайд", "Slide")} ${k + 1}`}
              onClick={() => setI(k)}
              className={k === cur ? "is-on" : ""}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
