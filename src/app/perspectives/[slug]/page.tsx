import { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Container from "@/components/ui/Container";
import JsonLd from "@/components/seo/JsonLd";
import ReadingProgress from "@/components/ui/ReadingProgress";
import { getCanonicalUrl, isSameDomainUrl } from "@/lib/seo/siteUrl";
import { buildArticleSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";
import PerspectiveShareBar from "@/components/perspectives/PerspectiveShareBar";
import PerspectiveAuthorCard from "@/components/perspectives/PerspectiveAuthorCard";
import PerspectiveCard from "@/components/perspectives/PerspectiveCard";
import { getPublicPerspectiveBySlug, getRelatedPerspectives } from "@/lib/perspectives/service";
import { sanitizeHtmlContent } from "@/lib/perspectives/content";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { Calendar, Clock, ArrowLeft, ShieldAlert, Sparkles, User } from "lucide-react";
import { PerspectiveType } from "@prisma/client";

export const revalidate = 60;

const TYPE_LABELS: Record<PerspectiveType, string> = {
  COMMENTARY: "Commentary",
  POLICY_BRIEF: "Policy Brief",
  EXPERT_PERSPECTIVE: "Expert Perspective",
  INSTITUTIONAL_STATEMENT: "Institutional Statement",
  BLOG_POST: "Dispatch"
};

interface PerspectiveSlugPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}

export async function generateMetadata({ params }: PerspectiveSlugPageProps): Promise<Metadata> {
  const { slug } = await params;
  const perspective = await getPublicPerspectiveBySlug(slug);

  if (!perspective) {
    return {
      title: "Article Not Found | AIPP Perspectives",
      robots: { index: false, follow: false }
    };
  }

  const defaultCanonical = getCanonicalUrl(`/perspectives/${perspective.slug}`);
  const canonicalUrl = perspective.canonicalUrl && isSameDomainUrl(perspective.canonicalUrl)
    ? perspective.canonicalUrl
    : defaultCanonical;
  const title = perspective.seoTitle || perspective.title;
  const description = perspective.seoDescription || perspective.excerpt;
  const ogImageUrl =
    perspective.ogImageAsset?.secureUrl ||
    perspective.coverImageAsset?.secureUrl ||
    getCanonicalUrl("/ideas-strategy.jpg");

  return {
    title: `${title} | AIPP Perspectives`,
    description,
    alternates: {
      canonical: canonicalUrl
    },
    openGraph: {
      title: `${title} | AIPP Perspectives`,
      description,
      url: defaultCanonical,
      siteName: "Athena Institute for Political Praxis",
      type: "article",
      publishedTime: perspective.publishedAt ? new Date(perspective.publishedAt).toISOString() : undefined,
      modifiedTime: perspective.updatedAt ? new Date(perspective.updatedAt).toISOString() : undefined,
      authors: perspective.author ? [perspective.author.name] : ["Athena Institute for Political Praxis"],
      tags: perspective.tags.map((t) => t.name),
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: perspective.title
        }
      ]
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | AIPP Perspectives`,
      description,
      images: [ogImageUrl]
    },
    robots: {
      index: true,
      follow: true
    }
  };
}

export default async function PublicPerspectiveDetailPage({
  params,
  searchParams
}: PerspectiveSlugPageProps) {
  const { slug } = await params;
  const { preview } = await searchParams;

  let perspective = await getPublicPerspectiveBySlug(slug);
  let isPreviewMode = false;

  if (!perspective && preview === "true") {
    const sessionData = await getAdminSessionFromCookies();
    if (sessionData && hasPermission(sessionData.user.role, "manage_perspectives")) {
      const rawDraft = await prisma.perspective.findUnique({
        where: { slug },
        include: {
          author: {
            select: {
              id: true,
              name: true,
              slug: true,
              biography: true,
              affiliation: true,
              position: true,
              photoUrl: true
            }
          },
          coverImageAsset: true,
          ogImageAsset: true,
          tags: {
            include: { tag: true }
          }
        }
      });

      if (rawDraft) {
        perspective = {
          ...rawDraft,
          tags: rawDraft.tags.map((t) => t.tag)
        };
        isPreviewMode = true;
      }
    }
  }

  if (!perspective) {
    notFound();
  }

  const currentUrl = getCanonicalUrl(`/perspectives/${perspective.slug}`);
  const tagIds = perspective.tags.map((t) => t.id);

  const relatedPerspectives = await getRelatedPerspectives(
    perspective.id,
    perspective.type,
    tagIds,
    3
  );

  const typeLabel = TYPE_LABELS[perspective.type] || perspective.type;
  const formattedDate = perspective.publishedAt
    ? new Date(perspective.publishedAt).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric"
      })
    : "Unpublished Draft";

  const articleSchema = buildArticleSchema({
    title: perspective.title,
    description: perspective.excerpt,
    path: `/perspectives/${perspective.slug}`,
    imageUrl: perspective.coverImageAsset?.secureUrl || perspective.ogImageAsset?.secureUrl,
    publishedAt: perspective.publishedAt ? new Date(perspective.publishedAt).toISOString() : null,
    modifiedAt: perspective.updatedAt ? new Date(perspective.updatedAt).toISOString() : null,
    authorName: perspective.author?.name || perspective.institutionalByline || "Athena Institute for Political Praxis",
    authorTitle: perspective.author?.position || "Policy Analyst",
    articleType: perspective.type === "BLOG_POST" ? "BlogPosting" : "Article"
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Perspectives", item: "/perspectives" },
    { name: perspective.title, item: `/perspectives/${perspective.slug}` }
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <JsonLd schema={[articleSchema, breadcrumbSchema]} />
      <Navbar />
      <ReadingProgress />

      {isPreviewMode && (
        <div className="sticky top-0 z-50 bg-amber-500 text-slate-950 px-4 py-2.5 text-xs font-sans font-semibold flex items-center justify-between shadow-md">
          <div className="flex items-center gap-2 max-w-7xl mx-auto w-full">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              EDITORIAL DRAFT PREVIEW — Status: {perspective.status}. This article is not accessible to the public.
            </span>
          </div>
        </div>
      )}

      <main className="flex-1 pb-24 pt-28 sm:pt-32">
        <article>
          <header className="border-b border-[#D9DEE2]/70 pb-10 sm:pb-12 bg-gradient-to-b from-[#F7F7F7]/60 to-white">
            <Container>
              <div className="max-w-4xl mx-auto space-y-6">
                <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-sans text-[#64717C]">
                  <Link href="/perspectives" className="hover:text-[#0D2C49] inline-flex items-center gap-1">
                    <ArrowLeft className="w-3 h-3" /> Perspectives
                  </Link>
                  <span>/</span>
                  <span className="text-[#081D2E] font-medium">{typeLabel}</span>
                </nav>

                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="px-3 py-1 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#0D2C49]/5 text-[#0D2C49] border border-[#0D2C49]/15">
                      {typeLabel}
                    </span>
                    {perspective.featured && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#B09C4B]/15 text-[#081D2E] border border-[#B09C4B]/30">
                        <Sparkles className="w-3 h-3 text-[#B09C4B]" /> Featured
                      </span>
                    )}
                    <div className="flex items-center gap-3 text-xs font-sans text-[#64717C]">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-[#B09C4B]" /> {formattedDate}
                      </span>
                      {perspective.readingTimeMinutes && (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-[#B09C4B]" /> {perspective.readingTimeMinutes} min read
                        </span>
                      )}
                    </div>
                  </div>

                  <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#081D2E] tracking-tight leading-tight">
                    {perspective.title}
                  </h1>

                  <p className="font-sans text-lg sm:text-xl text-[#64717C] leading-relaxed">
                    {perspective.excerpt}
                  </p>
                </div>

                <div className="pt-6 border-t border-[#D9DEE2]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {perspective.author ? (
                      <>
                        {perspective.author.photoUrl ? (
                          <div className="relative w-11 h-11 rounded-full overflow-hidden border border-[#B09C4B]/40 shrink-0">
                            <Image
                              src={perspective.author.photoUrl}
                              alt={perspective.author.name}
                              fill
                              sizes="44px"
                              className="object-cover"
                            />
                          </div>
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-[#0D2C49] text-[#B09C4B] flex items-center justify-center font-serif text-base font-bold shrink-0">
                            {perspective.author.name.charAt(0)}
                          </div>
                        )}
                        <div className="leading-tight">
                          <span className="font-sans text-sm font-semibold text-[#081D2E] block">
                            {perspective.author.name}
                          </span>
                          <span className="font-sans text-xs text-[#64717C] block">
                            {[perspective.author.position, perspective.author.affiliation].filter(Boolean).join(" · ") || "AIPP Fellow"}
                          </span>
                        </div>
                      </>
                    ) : perspective.institutionalByline ? (
                      <div className="flex items-center gap-2 text-xs font-sans text-[#081D2E]">
                        <User className="w-4 h-4 text-[#B09C4B]" />
                        <span className="italic font-medium">{perspective.institutionalByline}</span>
                      </div>
                    ) : (
                      <span className="text-xs font-sans text-[#64717C]">
                        Athena Institute for Political Praxis
                      </span>
                    )}
                  </div>

                  <PerspectiveShareBar title={perspective.title} url={currentUrl} />
                </div>
              </div>
            </Container>
          </header>

          <Container>
            <div className="max-w-4xl mx-auto py-10 sm:py-14 space-y-12">
              {perspective.coverImageAsset?.secureUrl ? (
                <div className="relative aspect-16/9 w-full rounded-2xl overflow-hidden border border-[#D9DEE2] shadow-sm">
                  <Image
                    src={perspective.coverImageAsset.secureUrl}
                    alt={perspective.title}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 896px"
                    className="object-cover"
                  />
                </div>
              ) : null}

              <div className="mx-auto max-w-3xl">
                <div
                  className="perspective-prose"
                  dangerouslySetInnerHTML={{ __html: sanitizeHtmlContent(perspective.contentHtml || "") }}
                />

                {perspective.tags && perspective.tags.length > 0 && (
                  <div className="mt-12 pt-8 border-t border-[#D9DEE2]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-sans font-semibold text-[#081D2E] mr-1">
                        Topic Tags:
                      </span>
                      {perspective.tags.map((tag) => (
                        <Link
                          key={tag.id}
                          href={`/perspectives?tag=${encodeURIComponent(tag.slug)}`}
                          className="px-3 py-1 rounded-full text-xs font-sans bg-[#F7F7F7] border border-[#D9DEE2] text-[#243748] hover:border-[#B09C4B] hover:text-[#081D2E] transition-colors"
                        >
                          #{tag.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-8 pt-6 border-t border-[#D9DEE2] flex items-center justify-between">
                  <span className="text-xs font-sans text-[#64717C]">
                    Published in <span className="font-medium text-[#081D2E]">{typeLabel}</span>
                  </span>
                  <PerspectiveShareBar title={perspective.title} url={currentUrl} />
                </div>

                <div className="mt-12">
                  <PerspectiveAuthorCard
                    author={perspective.author}
                    institutionalByline={perspective.institutionalByline}
                  />
                </div>
              </div>
            </div>
          </Container>
        </article>

        {relatedPerspectives.length > 0 && (
          <section className="bg-[#F7F7F7] border-t border-[#D9DEE2] py-16 sm:py-20">
            <Container>
              <div className="max-w-6xl mx-auto space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-sans font-semibold uppercase tracking-[0.2em] text-[#B09C4B]">
                      Further Analysis
                    </span>
                    <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#081D2E]">
                      Related Policy Perspectives
                    </h2>
                  </div>

                  <Link
                    href="/perspectives"
                    className="text-xs font-sans font-medium text-[#0D2C49] hover:underline"
                  >
                    View all publications &rarr;
                  </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                  {relatedPerspectives.map((item) => (
                    <PerspectiveCard key={item.id} item={item} />
                  ))}
                </div>
              </div>
            </Container>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}

