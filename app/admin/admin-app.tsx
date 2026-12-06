"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ActivityLog } from "./activity-log";
import { BackupsView } from "./backups-view";
import { FormEditor } from "./form-editor";
import { FormsList } from "./forms-list";
import { PeopleView } from "./people-view";
import { ProfileView } from "./profile-view";
import { ResponsesView } from "./responses-view";
import { SiteTeamView } from "./site-team-view";
import { api, ApiError } from "./_lib/api";
import { Button, Spinner, UiProvider } from "./_components/ui";

export type Me = { email: string; name: string; isSuper: boolean; teams: string[]; canEditSite: boolean };

type Auth =
  | { state: "loading" }
  | { state: "ok"; me: Me }
  | { state: "error"; status: number; message: string; notAllowed?: boolean; email?: string };

export type View = "forms" | "people" | "roles" | "teams" | "profile" | "activity" | "backups" | "website";
export type Navigate = (to: { view?: View; form?: string; tab?: "responses" | "edit"; email?: string }) => void;

const MeContext = createContext<Me | null>(null);
/** The signed-in person. Only used to hide what they can't use: the server enforces everything. */
export function useMe() {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe outside the admin app");
  return me;
}

export function AdminApp() {
  const [auth, setAuth] = useState<Auth>({ state: "loading" });
  const params = useSearchParams();
  const router = useRouter();

  const checkAuth = useCallback(
    () =>
      api<Me>("/me").then(
        (me) => setAuth({ state: "ok", me }),
        (error: ApiError) =>
          setAuth({
            state: "error",
            status: error.status,
            message: error.message,
            notAllowed: error.data.notAllowed === true,
            email: typeof error.data.email === "string" ? error.data.email : undefined,
          }),
      ),
    [],
  );

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const navigate: Navigate = useCallback(
    ({ view, form, tab, email }) => {
      const query = new URLSearchParams();
      if (view && view !== "forms") query.set("view", view);
      if (email) query.set("email", email);
      if (form) query.set("form", form);
      if (form && tab) query.set("tab", tab);
      router.push(`/admin${query.size ? `?${query}` : ""}`);
    },
    [router],
  );

  const view = (params.get("view") as View | null) ?? "forms";
  const formId = params.get("form");
  const tab = params.get("tab") === "edit" ? "edit" : "responses";
  const profileEmail = params.get("email");

  const me = auth.state === "ok" ? auth.me : null;
  const superOnly: View[] = ["people", "roles", "teams", "activity", "backups"];
  const blocked = me && ((!me.isSuper && superOnly.includes(view)) || (view === "website" && !me.canEditSite));

  return (
    <UiProvider>
      <div className="min-h-screen bg-[#f6f5f3] text-[15px] leading-normal font-normal text-ink">
        <header className="sticky top-0 z-50 border-b border-black/[0.08] bg-white/90 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-4 px-4 sm:px-6">
            <Link href="/admin" className="flex items-center gap-2.5">
              <span className="logo-mark size-7 bg-brand" />
              <span className="text-[15px] font-semibold tracking-tight">IEEE CS</span>
              <span className="text-[15px] font-light text-ink/50 max-sm:hidden">Admin</span>
            </Link>
            {me && (
              <nav className="ml-4 flex items-center gap-1 overflow-x-auto max-sm:ml-1">
                <NavLink active={view === "forms" || !!formId} onClick={() => navigate({})}>
                  Forms
                </NavLink>
                {me.canEditSite && (
                  <NavLink active={view === "website"} onClick={() => navigate({ view: "website" })}>
                    Website
                  </NavLink>
                )}
                {me.isSuper && (
                  <>
                    <NavLink active={["people", "roles", "teams"].includes(view) || (view === "profile" && profileEmail !== me.email)} onClick={() => navigate({ view: "people" })}>
                      People
                    </NavLink>
                    <NavLink active={view === "activity"} onClick={() => navigate({ view: "activity" })}>
                      Activity
                    </NavLink>
                    <NavLink active={view === "backups"} onClick={() => navigate({ view: "backups" })}>
                      Backups
                    </NavLink>
                  </>
                )}
              </nav>
            )}
            <div className="ml-auto flex items-center gap-2">
              <Link href="/" className="text-[13px] text-ink/55 hover:text-ink max-md:hidden">
                View site ↗
              </Link>
              {me && (
                <>
                  <button
                    type="button"
                    onClick={() => navigate({ view: "profile", email: me.email })}
                    title="My profile"
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-black/5"
                  >
                    <Avatar email={me.email} name={me.name} />
                    <span className="max-w-[180px] truncate text-[13px] text-ink/70 max-md:hidden">{me.name || me.email}</span>
                  </button>
                  <a href="/cdn-cgi/access/logout" className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink/70 hover:bg-black/5 hover:text-ink">
                    Sign out
                  </a>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 sm:py-8">
          {auth.state === "loading" && (
            <div className="flex items-center gap-3 py-20 text-ink/60">
              <Spinner /> Checking your sign-in…
            </div>
          )}
          {auth.state === "error" &&
            (auth.notAllowed ? (
              <NotAllowed email={auth.email} />
            ) : (
              <SignInProblem status={auth.status} message={auth.message} onRetry={checkAuth} />
            ))}
          {me && (
            <MeContext.Provider value={me}>
              {blocked ? (
                <p className="py-16 text-center text-sm text-ink/60">Only super admins can open this page.</p>
              ) : view === "website" ? (
                <SiteTeamView />
              ) : view === "activity" ? (
                <ActivityLog />
              ) : view === "backups" ? (
                <BackupsView />
              ) : view === "people" || view === "roles" || view === "teams" ? (
                <PeopleView tab={view} navigate={navigate} />
              ) : view === "profile" ? (
                <ProfileView key={profileEmail ?? me.email} email={profileEmail ?? me.email} navigate={navigate} />
              ) : formId ? (
                tab === "edit" ? (
                  <FormEditor key={formId} formId={formId} navigate={navigate} />
                ) : (
                  <ResponsesView key={formId} formId={formId} navigate={navigate} />
                )
              ) : (
                <FormsList navigate={navigate} />
              )}
            </MeContext.Provider>
          )}
        </div>
      </div>
    </UiProvider>
  );
}

const AVATAR_COLORS = ["#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ef4444", "#14b8a6", "#ec4899", "#6366f1"];

export function Avatar({ email, name, size = 28 }: { email: string; name?: string; size?: number }) {
  const label = (name || email).trim();
  const initials = label.includes("@")
    ? label.slice(0, 2).toUpperCase()
    : label
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
  const color = AVATAR_COLORS[[...email].reduce((sum, c) => sum + c.charCodeAt(0), 0) % AVATAR_COLORS.length];
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4, background: color }}
    >
      {initials}
    </span>
  );
}

function NavLink({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${active ? "bg-black/[0.06] text-ink" : "text-ink/55 hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

/** Shown to a signed-in IIT account that nobody has invited (or whose access was revoked). */
function NotAllowed({ email }: { email?: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl bg-white p-8 text-center ring-1 ring-black/[0.08]">
      <span aria-hidden className="mx-auto mb-5 grid size-14 place-items-center rounded-full bg-red-50 text-2xl">
        🔒
      </span>
      <h1 className="m-0 text-xl leading-tight font-semibold">You&apos;re not allowed here</h1>
      <p className="mt-3 mb-2 text-sm leading-relaxed text-ink/65">
        {email ? (
          <>
            You&apos;re signed in as <strong className="text-ink">{email}</strong>, but this account hasn&apos;t been given access to the IEEE CS
            admin panel.
          </>
        ) : (
          "This account hasn't been given access to the IEEE CS admin panel."
        )}
      </p>
      <p className="mt-0 mb-6 text-sm leading-relaxed text-ink/65">
        If you&apos;re on the committee or helping with an event, ask a super admin to invite you. This attempt has been recorded.
      </p>
      <div className="flex justify-center gap-2">
        <a href="/cdn-cgi/access/logout" className="inline-flex h-10 items-center rounded-lg bg-ink px-4 text-sm font-medium text-white hover:bg-black">
          Use another account
        </a>
        <Link href="/" className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium text-ink ring-1 ring-black/12 hover:bg-black/[0.03]">
          Go to the website
        </Link>
      </div>
    </div>
  );
}

function SignInProblem({ status, message, onRetry }: { status: number; message: string; onRetry: () => void }) {
  const title = status === 401 ? "Please sign in" : status === 503 ? "Sign-in isn't set up yet" : "Couldn't load the admin panel";
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl bg-white p-8 text-center ring-1 ring-black/[0.08]">
      <span className="logo-mark mx-auto mb-5 size-12 bg-brand" />
      <h1 className="m-0 text-xl leading-tight font-semibold">{title}</h1>
      <p className="mt-3 mb-6 text-sm leading-relaxed text-ink/65">
        {status === 401 ? "Your session has ended. Sign in again with your IIT Google account." : message}
      </p>
      <div className="flex justify-center gap-2">
        {status === 401 ? (
          <Button variant="primary" onClick={() => window.location.reload()}>
            Sign in
          </Button>
        ) : (
          <Button variant="primary" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
