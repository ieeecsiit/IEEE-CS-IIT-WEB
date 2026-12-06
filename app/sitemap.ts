import type { MetadataRoute } from "next";
import { getBlogPosts } from "./_data/blogs";
import { getEvents } from "./_data/events";
import { getTeamGroups } from "./_data/team-source";
import { OG_IMAGE, absoluteUrl } from "./_lib/seo";

/** Newest of a set of ISO timestamps, so a listing page changes when one of its items does. */
const latest = (dates: string[]) => (dates.length ? new Date(dates.reduce((a, b) => (a > b ? a : b))) : undefined);

// Written to a file at build time; the site is exported as static files.
export const dynamic = "force-static";

/** Served at /sitemap.xml, with image entries so event and blog photos show up in image search. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [events, posts, team] = await Promise.all([getEvents(), getBlogPosts(), getTeamGroups()]);
  const eventsUpdated = latest(events.map((event) => event.updatedAt));
  const postsUpdated = latest(posts.map((post) => post.updatedAt));
  const anyUpdated = latest([...events, ...posts].map((item) => item.updatedAt));

  return [
    {
      url: absoluteUrl("/"),
      lastModified: anyUpdated,
      changeFrequency: "weekly",
      priority: 1,
      images: [absoluteUrl(OG_IMAGE.url)],
    },
    { url: absoluteUrl("/events"), lastModified: eventsUpdated, changeFrequency: "weekly", priority: 0.9 },
    { url: absoluteUrl("/blog"), lastModified: postsUpdated, changeFrequency: "weekly", priority: 0.8 },
    {
      url: absoluteUrl("/about"),
      changeFrequency: "monthly",
      priority: 0.7,
      images: team.flatMap((g) => g.members).filter((member) => member.image).map((member) => absoluteUrl(member.image)),
    },
    { url: absoluteUrl("/volunteer"), changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteUrl("/contact"), changeFrequency: "yearly", priority: 0.5 },
    { url: absoluteUrl("/merch"), changeFrequency: "monthly", priority: 0.3 },
    ...events.map((event) => ({
      url: absoluteUrl(`/events/${event.slug}`),
      lastModified: new Date(event.updatedAt),
      changeFrequency: "monthly" as const,
      priority: 0.7,
      images: [...new Set([event.coverImage, ...event.gallery].map((photo) => photo.src))].slice(0, 50),
    })),
    ...posts.map((post) => ({
      url: absoluteUrl(`/blog/${post.slug}`),
      lastModified: new Date(post.updatedAt),
      changeFrequency: "yearly" as const,
      priority: 0.6,
      images: [post.image.src],
    })),
  ];
}
