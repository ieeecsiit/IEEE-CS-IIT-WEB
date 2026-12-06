import type { Metadata } from "next";
import { Container, SectionTitle } from "@/app/_components/container";
import { JsonLd } from "@/app/_components/json-ld";
import { PageHeader } from "@/app/_components/page-header";
import { WhoWeAre } from "@/app/_components/who-we-are";
import { getTeamGroups } from "@/app/_data/team-source";
import { TeamSection } from "./team-section";
import { breadcrumbSchema, graph, teamSchema, webPageSchema } from "@/app/_lib/jsonld";
import { pageMetadata } from "@/app/_lib/seo";

const description =
  "Who we are, what we do, and the team behind the IEEE Computer Society Student Branch Chapter of IIT: our mission, our vision, and the executive and standing committee for this term.";

export const metadata: Metadata = pageMetadata({
  title: "About Us",
  description,
  path: "/about",
  keywords: ["IEEE CS IIT committee", "IEEE Computer Society IIT team"],
});

export default async function AboutPage() {
  const team = await getTeamGroups();
  return (
    <>
      <JsonLd
        data={graph(
          webPageSchema({ path: "/about", name: "About Us", description, type: "AboutPage" }),
          breadcrumbSchema("/about", [{ name: "About Us", path: "/about" }]),
          ...teamSchema(team.map((g) => ({ name: g.title, members: g.members }))),
        )}
      />
      <PageHeader title="About us" />
      <WhoWeAre />
      <section id="team" className="mx-auto max-w-[1200px] scroll-mt-24 px-5 py-[100px]">
        <Container>
          <SectionTitle>Our team</SectionTitle>
          <div className="mx-auto max-w-[1200px] px-5 py-[100px]">
            <TeamSection initial={team} />
          </div>
        </Container>
      </section>
    </>
  );
}
