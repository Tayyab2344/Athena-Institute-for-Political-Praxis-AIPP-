import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { ContentStatus, JournalStatus, PublicationStatus } from "@prisma/client";
import { getCanonicalUrl } from "@/lib/seo/siteUrl";
import { PUBLICATIONS_DATA } from "@/data/mockData";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: getCanonicalUrl("/"), lastModified: new Date(), changeFrequency: "daily", priority: 1.0 },
    { url: getCanonicalUrl("/about"), lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
    { url: getCanonicalUrl("/what-we-offer"), lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
    { url: getCanonicalUrl("/what-we-offer/research-policy-innovation"), lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: getCanonicalUrl("/what-we-offer/strategic-action-simulation"), lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: getCanonicalUrl("/what-we-offer/communications-public-advocacy"), lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: getCanonicalUrl("/research"), lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: getCanonicalUrl("/journals"), lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
    { url: getCanonicalUrl("/perspectives"), lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: getCanonicalUrl("/programs"), lastModified: new Date(), changeFrequency: "daily", priority: 0.8 },
    { url: getCanonicalUrl("/events"), lastModified: new Date(), changeFrequency: "daily", priority: 0.8 },
    { url: getCanonicalUrl("/contact"), lastModified: new Date(), changeFrequency: "yearly", priority: 0.5 },
    { url: getCanonicalUrl("/get-involved"), lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 }
  ];

  try {
    const [publications, journals, perspectives, programs, events] = await Promise.all([
      prisma.publication.findMany({
        where: { status: PublicationStatus.PUBLISHED },
        select: { slug: true, updatedAt: true },
        take: 500
      }),
      prisma.journal.findMany({
        where: { status: JournalStatus.PUBLISHED },
        select: { slug: true, updatedAt: true },
        take: 100
      }),
      prisma.perspective.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          publishedAt: { lte: new Date() }
        },
        select: { slug: true, updatedAt: true },
        take: 500
      }),
      prisma.program.findMany({
        where: {
          status: ContentStatus.PUBLISHED
        },
        select: { slug: true, updatedAt: true },
        take: 500
      }),
      prisma.programEvent.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          OR: [
            { programId: null },
            {
              program: {
                status: ContentStatus.PUBLISHED
              }
            }
          ]
        },
        select: { slug: true, updatedAt: true },
        take: 500
      })
    ]);

    const seenPublicationSlugs = new Set(publications.map((p) => p.slug).filter(Boolean));
    const fallbackPublications = PUBLICATIONS_DATA.filter(
      (p) => p.slug && !seenPublicationSlugs.has(p.slug) && (!p.status || p.status === "PUBLISHED")
    ).map((p) => ({
      slug: p.slug!,
      updatedAt: p.publicationDate ? new Date(p.publicationDate) : new Date("2026-01-01T00:00:00.000Z")
    }));

    const allPublications = [...publications, ...fallbackPublications];

    const publicationRoutes: MetadataRoute.Sitemap = allPublications
      .filter((p) => p.slug)
      .map((p) => ({
        url: getCanonicalUrl(`/research/${encodeURIComponent(p.slug!)}`),
        lastModified: p.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.7
      }));

    const journalRoutes: MetadataRoute.Sitemap = journals
      .filter((j) => j.slug)
      .map((j) => ({
        url: getCanonicalUrl(`/journals/${encodeURIComponent(j.slug)}`),
        lastModified: j.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.7
      }));

    const perspectiveRoutes: MetadataRoute.Sitemap = perspectives
      .filter((p) => p.slug)
      .map((p) => ({
        url: getCanonicalUrl(`/perspectives/${encodeURIComponent(p.slug)}`),
        lastModified: p.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.8
      }));

    const programRoutes: MetadataRoute.Sitemap = programs
      .filter((pr) => pr.slug)
      .map((pr) => ({
        url: getCanonicalUrl(`/programs/${encodeURIComponent(pr.slug)}`),
        lastModified: pr.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.8
      }));

    const eventRoutes: MetadataRoute.Sitemap = events
      .filter((ev) => ev.slug)
      .map((ev) => ({
        url: getCanonicalUrl(`/events/${encodeURIComponent(ev.slug)}`),
        lastModified: ev.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.8
      }));

    return [
      ...staticRoutes,
      ...publicationRoutes,
      ...journalRoutes,
      ...perspectiveRoutes,
      ...programRoutes,
      ...eventRoutes
    ];
  } catch {
    return staticRoutes;
  }
}
