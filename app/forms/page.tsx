import type { Metadata } from "next";
import { Suspense } from "react";
import { Container } from "@/app/_components/container";
import { pageMetadata } from "@/app/_lib/seo";
import { VolunteerForm } from "@/app/volunteer/volunteer-form";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Forms",
    description: "Register for events and fill in forms from the IEEE Computer Society Student Branch Chapter of IIT.",
    path: "/forms",
  }),
  // Each form is reached by its own link (/forms?f=…); the bare page isn't worth indexing.
  robots: { index: false, follow: true },
};

/** Any form built in the admin panel: event registrations, calls, sign-ups. Which one comes from ?f=. */
export default function FormsPage() {
  return (
    <section className="pt-[clamp(2rem,5vw,4rem)]">
      <Container>
        <Suspense fallback={<FormSkeleton />}>
          <VolunteerForm mode="forms" />
        </Suspense>
      </Container>
    </section>
  );
}

function FormSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the form" className="grid max-w-3xl animate-pulse gap-6">
      <div className="h-10 w-2/3 rounded-xl bg-black/5" />
      <div className="h-24 rounded-xl bg-black/5" />
      <div className="h-14 rounded-xl bg-black/5" />
      <div className="h-14 rounded-xl bg-black/5" />
    </div>
  );
}
