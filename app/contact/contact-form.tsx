"use client";

import { useEffect, useState } from "react";
import { FormFiller, type LoadedForm } from "@/app/_components/forms/form-filler";
import type { FormDefinition } from "@/shared/forms";

/** The slug of the Contact form in the admin panel. Messages arrive there as responses. */
const CONTACT_FORM = "contact";

type State =
  | { phase: "loading" }
  | { phase: "form"; form: LoadedForm }
  | { phase: "sent"; message: string }
  | { phase: "unavailable"; message?: string };

async function load(): Promise<State> {
  try {
    const response = await fetch(`/api/forms/${CONTACT_FORM}`, { cache: "no-store" });
    if (!response.ok) return { phase: "unavailable" };
    const data = (await response.json()) as
      | { accepting: true; slug: string; version: number; definition: FormDefinition }
      | { accepting: false; closedMessage: string };
    if (!data.accepting) return { phase: "unavailable", message: data.closedMessage };
    return { phase: "form", form: { slug: data.slug, version: data.version, definition: data.definition } };
  } catch {
    return { phase: "unavailable" };
  }
}

export function ContactForm() {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let active = true;
    void load().then((next) => active && setState(next));
    return () => {
      active = false;
    };
  }, []);

  switch (state.phase) {
    case "loading":
      return (
        <div aria-busy="true" className="grid animate-pulse gap-5">
          <div className="h-14 rounded-xl bg-black/5" />
          <div className="h-14 rounded-xl bg-black/5" />
          <div className="h-32 rounded-xl bg-black/5" />
        </div>
      );
    case "unavailable":
      // Never leave visitors without a way to reach us.
      return (
        <p className="m-0 rounded-2xl bg-glow/45 p-6 text-lg leading-relaxed font-light text-ink">
          {state.message || "The contact form isn't available right now."} Email us at{" "}
          <a href="mailto:ieeecs@iit.ac.lk" className="font-normal underline decoration-brand decoration-2 underline-offset-4">
            ieeecs@iit.ac.lk
          </a>{" "}
          and we&apos;ll get back to you.
        </p>
      );
    case "sent":
      return (
        <div role="status" className="rounded-2xl bg-glow/45 p-6">
          <p className="m-0 text-2xl leading-tight font-medium text-ink">Message sent ✓</p>
          <p className="m-0 mt-2 text-lg leading-relaxed font-light text-ink/75">{state.message}</p>
          <button
            type="button"
            onClick={() => {
              setState({ phase: "loading" });
              void load().then(setState);
            }}
            className="mt-5 cursor-pointer text-base font-medium text-ink underline decoration-brand decoration-2 underline-offset-[6px]"
          >
            Send another message
          </button>
        </div>
      );
    case "form":
      return (
        <FormFiller
          key={state.form.version}
          form={state.form}
          submitLabel="Send message"
          onDone={(result) => setState({ phase: "sent", message: result.message })}
          onReload={() => void load().then(setState)}
        />
      );
  }
}
