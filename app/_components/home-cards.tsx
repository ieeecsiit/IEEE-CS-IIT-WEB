"use client";

import { useEffect, useState } from "react";
import { Container } from "./container";

type HomeCard = {
  slug: string;
  href: string;
  title: string;
  text: string;
  buttonLabel: string;
  imageUrl: string;
  accentColor: string;
  opensAt: string | null;
  closesAt: string | null;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * Cards for open forms (event registrations, calls) on the home page. Edited in the admin panel:
 * Forms → a form → Home page card. Loaded in the browser, so changes show without a rebuild.
 * Plain links (not next/link): a full page load, so the form opens with the CS intro animation.
 */
export function HomeCards() {
  const [cards, setCards] = useState<HomeCard[]>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/site/home-cards")
      .then((response) => (response.ok ? response.json() : { cards: [] }))
      .then((data: { cards?: HomeCard[] }) => active && setCards(Array.isArray(data.cards) ? data.cards : []))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (cards.length === 0) return null;

  return (
    <section aria-label="Open now" className="pt-[clamp(3rem,6vw,5rem)]">
      <Container>
        <div className={`grid gap-6 ${cards.length > 1 ? "md:grid-cols-2" : ""}`}>
          {cards.map((card) => {
            const status = card.opensAt ? `Opens ${when(card.opensAt)}` : card.closesAt ? `Closes ${when(card.closesAt)}` : "Open now";
            const button = (
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-[clamp(1.1rem,2.5vw,1.75rem)] py-[clamp(0.7rem,1.6vw,1rem)] text-[clamp(0.95rem,1.6vw,1.125rem)] leading-none font-medium text-ink shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)] transition-colors duration-300 group-hover:bg-brand">
                {card.buttonLabel}
                <span aria-hidden>→</span>
              </span>
            );

            // With an image: the banner is the card, with the white button on it (below it on phones). The banner carries the
            // event's own title and artwork, so the title is for screen readers only.
            if (card.imageUrl) {
              return (
                <a
                  key={card.slug}
                  href={card.href}
                  className={`group relative block overflow-hidden rounded-[28px] bg-ink shadow-[0_24px_60px_-30px_rgba(0,0,0,0.55)] ring-1 ring-black/10 transition-transform duration-500 ease-out-quart hover:-translate-y-1 ${cards.length > 1 ? "sm:aspect-[16/7]" : "sm:aspect-[4/1]"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={card.imageUrl}
                    alt=""
                    className="block aspect-[4/1] w-full object-cover transition-transform duration-[900ms] ease-out-quart group-hover:scale-[1.03] sm:absolute sm:inset-0 sm:aspect-auto sm:size-full"
                  />
                  <span className="sr-only">
                    {card.title}. {card.text} {status}.
                  </span>
                  {/* Phones: below the banner, so it doesn't cover the artwork. Larger screens: on it. */}
                  <span className="flex justify-end p-3 sm:absolute sm:right-[clamp(0.9rem,2.5vw,2rem)] sm:bottom-[clamp(0.9rem,2.5vw,2rem)] sm:p-0">{button}</span>
                </a>
              );
            }

            return (
              <a
                key={card.slug}
                href={card.href}
                className="group relative flex flex-wrap items-end justify-between gap-x-8 gap-y-6 overflow-hidden rounded-[28px] bg-ink px-[clamp(1.5rem,4vw,3rem)] py-[clamp(1.5rem,3.5vw,2.5rem)] text-white shadow-[0_24px_60px_-30px_rgba(0,0,0,0.55)] ring-1 ring-black/10 transition-transform duration-500 ease-out-quart hover:-translate-y-1"
              >
                <div className="max-w-[46ch]">
                  <span
                    className="mb-3 inline-block rounded-full px-3 py-1.5 text-sm leading-none font-medium text-ink"
                    style={{ background: card.accentColor || "var(--color-brand)" }}
                  >
                    {status}
                  </span>
                  <h2 className="m-0 text-[clamp(1.8rem,3.4vw,2.8rem)] leading-[1.05] font-medium tracking-[-0.02em]">{card.title}</h2>
                  {card.text && <p className="mt-3 mb-0 text-lg leading-snug font-light text-white/75">{card.text}</p>}
                </div>
                {button}
              </a>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
