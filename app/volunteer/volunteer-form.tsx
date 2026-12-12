"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  clearApplied,
  FormFiller,
  primaryButton,
  readApplied,
  type EditSession,
  type FillResult,
  type LoadedForm,
} from "@/app/_components/forms/form-filler";
import { formTheme } from "@/app/_components/forms/form-renderer";
import { RichText } from "@/app/_components/forms/rich-text";
import { formPath, type FormDefinition } from "@/shared/forms";

type OpenForm = { slug: string; title: string; closesAt: string | null };

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "pick"; forms: OpenForm[] }
  | { phase: "none" }
  | {
      phase: "closed";
      slug: string;
      title: string;
      message: string;
      applied: { id: string; token: string } | null;
    }
  | { phase: "upcoming"; slug: string; title: string; opensAt: string }
  | { phase: "form"; form: LoadedForm; edit?: EditSession }
  | { phase: "done"; result: FillResult; slug: string };

async function getJson<T>(
  url: string,
  headers: Record<string, string> = {},
): Promise<T> {
  const response = await fetch(url, { cache: "no-store", headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Object.assign(new Error(data.error ?? "Something went wrong."), {
      status: response.status,
    });
  return data as T;
}

/** Reads a private edit link (#edit=<id>.<token>), remembers it on this device and removes it from the address bar. */
function takeEditLink(slug: string | null) {
  const match = window.location.hash.match(
    /^#edit=([0-9a-f-]{36})\.([\w-]{20,100})$/i,
  );
  if (!match || !slug) return;
  try {
    localStorage.setItem(
      `ieeecs-form-applied:${slug}`,
      JSON.stringify({ id: match[1], token: match[2], at: Date.now() }),
    );
  } catch {}
  history.replaceState(
    null,
    "",
    window.location.pathname + window.location.search,
  );
}

/** Works out what to show: the open form (or the person's own application), a list, or why there's nothing. */
async function fetchState(slugParam: string | null): Promise<State> {
  try {
    let slug = slugParam;
    if (!slug) {
      const { forms } = await getJson<{ forms: OpenForm[] }>("/api/forms");
      if (forms.length === 0) return { phase: "none" };
      if (forms.length > 1) return { phase: "pick", forms };
      slug = forms[0].slug;
    }
    const data = await getJson<
      | {
          accepting: true;
          slug: string;
          version: number;
          definition: FormDefinition;
        }
      | {
          accepting: false;
          title: string;
          closedMessage: string;
          opensAt?: string | null;
        }
    >(`/api/forms/${encodeURIComponent(slug)}`);
    const applied = readApplied(slug);

    if (!data.accepting && data.opensAt)
      return {
        phase: "upcoming",
        slug,
        title: data.title,
        opensAt: data.opensAt,
      };
    if (!data.accepting)
      return {
        phase: "closed",
        slug,
        title: data.title,
        message: data.closedMessage,
        applied,
      };
    const form: LoadedForm = {
      slug: data.slug,
      version: data.version,
      definition: data.definition,
    };
    if (!applied) return { phase: "form", form };

    try {
      const own = await getJson<{
        id: string;
        answers: EditSession["answers"];
        files: EditSession["files"];
        canEdit: boolean;
      }>(`/api/forms/${encodeURIComponent(slug)}/responses/${applied.id}`, {
        "x-edit-token": applied.token,
      });
      return {
        phase: "form",
        form,
        edit: {
          id: own.id,
          token: applied.token,
          answers: own.answers,
          files: own.files,
          canEdit: own.canEdit,
        },
      };
    } catch (error) {
      // The committee removed it, or it was withdrawn: start fresh.
      if ((error as { status?: number }).status === 404) clearApplied(slug);
      return { phase: "form", form };
    }
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 404)
      return {
        phase: "error",
        message: "We couldn't find that form. It may have been removed.",
      };
    return {
      phase: "error",
      message:
        "We couldn't load the form. Check your connection and try again.",
    };
  }
}

/**
 * A form for visitors to fill in. `mode` is the page it's on: /forms (any form, e.g. an event
 * registration) or /volunteer (the list of open volunteer calls). /volunteer?f=… links from before
 * forms moved to /forms are sent on there, private edit links included.
 */
export function VolunteerForm({ mode = "volunteer" }: { mode?: "volunteer" | "forms" }) {
  const params = useSearchParams();
  const slugParam = params.get("f");
  const redirecting = mode === "volunteer" && slugParam !== null;
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    if (redirecting) {
      window.location.replace(`/forms${window.location.search}${window.location.hash}`);
      return;
    }
    let active = true;
    takeEditLink(slugParam);
    void fetchState(slugParam).then((next) => active && setState(next));
    return () => {
      active = false;
    };
  }, [slugParam, redirecting]);

  const reload = (slug: string | null) => {
    setState({ phase: "loading" });
    void fetchState(slug).then(setState);
  };

  switch (state.phase) {
    case "loading":
      return (
        <div aria-busy="true" className="grid max-w-3xl animate-pulse gap-6">
          <div className="h-10 w-2/3 rounded-xl bg-black/5" />
          <div className="h-24 rounded-xl bg-black/5" />
          <div className="h-14 rounded-xl bg-black/5" />
        </div>
      );
    case "error":
      return (
        <Notice title="Something went wrong" message={state.message}>
          <button
            type="button"
            onClick={() => reload(slugParam)}
            className={primaryButton}
          >
            Try again
          </button>
        </Notice>
      );
    case "none":
      return (
        <Notice
          title={mode === "forms" ? "No open forms right now" : "No open calls right now"}
          message={
            mode === "forms"
              ? "Nothing is open for registration at the moment. Follow us on social media to hear when the next one opens."
              : "We aren't taking volunteer applications at the moment. Follow us on social media to hear when the next call opens."
          }
        >
          <Link href="/events" className={primaryButton}>
            See our events
          </Link>
        </Notice>
      );
    case "closed":
      return (
        <Notice title={state.title} message={state.message}>
          {state.applied && (
            <WithdrawClosed
              slug={state.slug}
              applied={state.applied}
              onDone={(result) =>
                setState({ phase: "done", result, slug: state.slug })
              }
            />
          )}
        </Notice>
      );
    case "upcoming":
      return (
        <Upcoming
          title={state.title}
          opensAt={state.opensAt}
          onOpen={() => reload(state.slug)}
        />
      );
    case "pick":
      return (
        <div className="max-w-3xl">
          <p className="m-0 mb-6 text-xl leading-snug font-light text-ink/70">
            {mode === "forms"
              ? "More than one form is open. Pick the one you want:"
              : "We have more than one call open. Pick the one you want to apply for:"}
          </p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {state.forms.map((form) => (
              <li key={form.slug}>
                <Link
                  href={formPath(form.slug)}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-line px-6 py-5 text-xl leading-snug font-normal text-ink transition-colors hover:border-brand"
                >
                  <span>
                    {form.title}
                    {form.closesAt && (
                      <span className="mt-1 block text-sm font-light text-ink/70">
                        Closes {new Date(form.closesAt).toLocaleString()}
                      </span>
                    )}
                  </span>
                  <span aria-hidden className="text-brand">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      );
    case "done":
      return <Done result={state.result} onAgain={() => reload(state.slug)} />;
    case "form": {
      const { form, edit } = state;
      const { settings } = form.definition;
      // On /forms there's no page header, so the form's title is the page's heading.
      const TitleTag = mode === "forms" ? "h1" : "h2";
      return (
        <div style={formTheme(settings)}>
        {settings.bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={settings.bannerUrl}
            alt={settings.title}
            className="mb-[clamp(2rem,5vw,3.5rem)] block aspect-[4/1] w-full rounded-[clamp(1rem,2vw,1.75rem)] object-cover shadow-[0_18px_50px_-24px_rgba(0,0,0,0.45)] ring-1 ring-black/[0.06] max-sm:aspect-[5/2]"
          />
        )}
        <div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-start gap-x-[clamp(2rem,6vw,6rem)] gap-y-12 max-md:mx-auto max-md:max-w-[680px] max-md:grid-cols-1">
          <aside className="md:sticky md:top-28">
            <TitleTag className="m-0 text-[clamp(2rem,3.6vw,3rem)] leading-[1.05] font-medium tracking-[-0.02em] text-ink">
              {settings.title}
            </TitleTag>
            {settings.closesAt && (
              <p className="mt-4 mb-0 inline-block rounded-full bg-glow/60 px-4 py-2 text-sm leading-none font-medium text-ink">
                Closes{" "}
                {new Date(settings.closesAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </p>
            )}
            {settings.titleButton?.label && settings.titleButton.url && (
              <div className="mt-6">
                <a
                  href={settings.titleButton.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-ink px-7 py-4 text-lg leading-none font-medium text-white transition-colors duration-300 hover:bg-brand hover:text-ink"
                >
                  {settings.titleButton.label}
                  <span aria-hidden>↗</span>
                </a>
              </div>
            )}
            {settings.intro && (
              <a
                href="#apply"
                className="mt-5 inline-block text-base font-medium text-ink underline decoration-brand decoration-2 underline-offset-[6px] md:hidden"
              >
                {edit ? "Jump to your application ↓" : "Jump to the form ↓"}
              </a>
            )}
            {settings.intro && (
              <RichText
                text={settings.intro}
                scrollable
                className="mt-6 max-h-none text-base leading-relaxed font-light text-ink/75 md:max-h-[calc(100vh-14rem)] md:overflow-y-auto md:pr-4"
              />
            )}
          </aside>
          <FormFiller
            key={`${form.slug}:${form.version}:${edit?.id ?? "new"}`}
            form={form}
            edit={edit}
            submitLabel={mode === "forms" ? "Submit" : "Submit application"}
            onDone={(result) => {
              setState({ phase: "done", result, slug: form.slug });
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onReload={() => reload(form.slug)}
          />
        </div>
        </div>
      );
    }
  }
}

function Notice({
  title,
  message,
  tone,
  children,
}: {
  title: string;
  message: string;
  tone?: "success";
  children?: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className="max-w-2xl rounded-[28px] bg-glow/45 px-[clamp(1.5rem,4vw,3rem)] py-[clamp(2rem,5vw,3.5rem)]"
    >
      {tone === "success" && (
        <span
          aria-hidden
          className="mb-6 grid size-14 place-items-center rounded-full bg-brand text-2xl text-ink"
        >
          ✓
        </span>
      )}
      <h2 className="m-0 text-[clamp(1.8rem,3.5vw,2.6rem)] leading-tight font-medium tracking-tight text-ink">
        {title}
      </h2>
      <RichText text={message} className="mt-4 text-lg leading-relaxed font-light text-ink/75" />
      {children && <div className="mt-8">{children}</div>}
    </div>
  );
}

/** "Opens on …" with a live countdown; loads the form by itself when the time comes. */
function Upcoming({
  title,
  opensAt,
  onOpen,
}: {
  title: string;
  opensAt: string;
  onOpen: () => void;
}) {
  const target = new Date(opensAt).getTime();
  const [left, setLeft] = useState(() => target - Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      const ms = target - Date.now();
      setLeft(ms);
      if (ms <= 0) {
        window.clearInterval(timer);
        // A moment's grace so the server agrees it's open.
        window.setTimeout(onOpen, 1500);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [target, onOpen]);

  const s = Math.max(0, Math.floor(left / 1000));
  const parts = [
    { n: Math.floor(s / 86400), label: "days" },
    { n: Math.floor((s % 86400) / 3600), label: "hours" },
    { n: Math.floor((s % 3600) / 60), label: "minutes" },
    { n: s % 60, label: "seconds" },
  ];
  return (
    <Notice
      title={title}
      message={`Applications open on ${new Date(opensAt).toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}. Keep this page open, or come back then: the form appears here by itself.`}
    >
      <div
        className="flex flex-wrap gap-3"
        role="timer"
        aria-live="off"
        aria-label="Time until the form opens"
      >
        {parts.map((p) => (
          <div
            key={p.label}
            className="min-w-[84px] rounded-2xl bg-white px-4 py-3 text-center"
          >
            <span className="block text-[2rem] leading-none font-medium tabular-nums text-ink">
              {String(p.n).padStart(2, "0")}
            </span>
            <span className="mt-1 block text-xs tracking-wide text-ink/70 uppercase">
              {p.label}
            </span>
          </div>
        ))}
      </div>
    </Notice>
  );
}

function Done({
  result,
  onAgain,
}: {
  result: FillResult;
  onAgain: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (result.kind === "withdrawn") {
    return (
      <Notice title="Application withdrawn" message={result.message}>
        <button type="button" onClick={onAgain} className={primaryButton}>
          Apply again
        </button>
      </Notice>
    );
  }
  if (result.kind === "updated") {
    return (
      <Notice title="Changes saved" message={result.message} tone="success">
        <button type="button" onClick={onAgain} className={primaryButton}>
          View my application
        </button>
      </Notice>
    );
  }
  return (
    <Notice
      title="Application received"
      message={result.message}
      tone="success"
    >
      {result.emailed && (
        <p className="m-0 mb-6 text-[15px] leading-relaxed font-light text-ink/70">
          We&apos;ve emailed a copy{result.editLink ? " and this link" : ""} to{" "}
          <strong className="font-medium text-ink">{result.emailed}</strong>. It
          can take a few minutes; check spam if you don&apos;t see it.
        </p>
      )}
      {result.editLink && (
        <div className="mb-8 rounded-2xl bg-white p-5">
          <p className="m-0 text-base font-medium text-ink">
            Need to change something later?
          </p>
          <p className="m-0 mt-1 text-[15px] leading-relaxed font-light text-ink/70">
            This is your private link to view, edit or withdraw your application
            while the call is open. Keep it to yourself: anyone with it can
            change your application. It also works from this device without the
            link.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-black/[0.05] px-3 py-2.5 font-mono text-[13px] text-ink/80">
              {result.editLink}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(result.editLink!)
                  .then(() => setCopied(true));
              }}
              className="cursor-pointer rounded-full bg-ink px-5 py-2.5 text-[15px] font-medium text-white hover:bg-brand hover:text-ink"
            >
              {copied ? "Copied ✓" : "Copy link"}
            </button>
          </div>
        </div>
      )}
      <Link href="/events" className={primaryButton}>
        Explore our events
      </Link>
    </Notice>
  );
}

function WithdrawClosed({
  slug,
  applied,
  onDone,
}: {
  slug: string;
  applied: { id: string; token: string };
  onDone: (result: FillResult) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="rounded-2xl bg-white p-5">
      <p className="m-0 text-[15px] leading-relaxed font-light text-ink/70">
        You applied from this device. Applications can&apos;t be changed after
        the call closes, but you can still withdraw yours.
      </p>
      {error && <p className="m-0 mt-3 text-[15px] text-red-600">{error}</p>}
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          if (
            !window.confirm(
              "Withdraw your application? Your answers and files will be deleted. This can't be undone.",
            )
          )
            return;
          setBusy(true);
          const response = await fetch(
            `/api/forms/${encodeURIComponent(slug)}/responses/${applied.id}`,
            {
              method: "DELETE",
              headers: { "x-edit-token": applied.token },
            },
          ).catch(() => null);
          setBusy(false);
          if (response && (response.ok || response.status === 404)) {
            clearApplied(slug);
            onDone({
              kind: "withdrawn",
              message: "Your application has been withdrawn and deleted.",
            });
          } else
            setError(
              "We couldn't withdraw it. Check your connection and try again.",
            );
        }}
        className="mt-4 cursor-pointer rounded-full px-5 py-2.5 text-[15px] font-medium text-red-600 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60"
      >
        Withdraw my application
      </button>
    </div>
  );
}
