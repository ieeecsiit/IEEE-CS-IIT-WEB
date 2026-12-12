"use client";

import Link from "next/link";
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
            const accent = card.accentColor || undefined;
            return (
              <Link
                key={card.slug}
                href={card.href}
                className="group relative flex flex-col overflow-hidden rounded-[28px] bg-ink text-white shadow-[0_24px_60px_-30px_rgba(0,0,0,0.55)] ring-1 ring-black/10 transition-transform duration-500 ease-out-quart hover:-translate-y-1"
              >
                {card.imageUrl && (
                  <div className={`relative w-full overflow-hidden ${cards.length > 1 ? "aspect-[16/7]" : "aspect-[4/1] max-sm:aspect-[5/2]"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={card.imageUrl}
                      alt=""
                      className="absolute inset-0 size-full object-cover transition-transform duration-[900ms] ease-out-quart group-hover:scale-[1.04]"
                    />
                  </div>
                )}
                <div className="flex flex-1 flex-wrap items-end justify-between gap-x-8 gap-y-6 px-[clamp(1.5rem,4vw,3rem)] py-[clamp(1.5rem,3.5vw,2.5rem)]">
                  <div className="max-w-[46ch]">
                    <span
                      className="mb-3 inline-block rounded-full px-3 py-1.5 text-sm leading-none font-medium text-ink"
                      style={{ background: accent ?? "var(--color-brand)" }}
                    >
                      {card.opensAt ? `Opens ${when(card.opensAt)}` : card.closesAt ? `Closes ${when(card.closesAt)}` : "Open now"}
                    </span>
                    <h2 className="m-0 text-[clamp(1.8rem,3.4vw,2.8rem)] leading-[1.05] font-medium tracking-[-0.02em]">{card.title}</h2>
                    {card.text && <p className="mt-3 mb-0 text-lg leading-snug font-light text-white/75">{card.text}</p>}
                  </div>
                  <span className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-4 text-lg leading-none font-medium text-ink transition-colors duration-300 group-hover:bg-brand">
                    {card.buttonLabel}
                    <span aria-hidden>→</span>
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
