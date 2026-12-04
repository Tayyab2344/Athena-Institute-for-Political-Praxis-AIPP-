import { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Container from "@/components/ui/Container";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildWebPageSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";
import { listPublicPerspectives } from "@/lib/perspectives/service";
import PerspectiveCard from "@/components/perspectives/PerspectiveCard";
import PerspectiveFeatured from "@/components/perspectives/PerspectiveFeatured";
import PerspectiveFilterBar from "@/components/perspectives/PerspectiveFilterBar";
import { PerspectiveType } from "@prisma/client";
import { ChevronLeft, ChevronRight, PenSquare, ArrowUpRight } from "lucide-react";

export const revalidate = 60;

export const metadata: Metadata = constructMetadata({
  title: "Perspectives & Policy Analysis",
  description: "In-depth diplomatic analysis, policy briefs, expert perspectives, and institutional commentary advancing women in multilateral statecraft and global governance.",
  path: "/perspectives",
  type: "website"
});

interface PerspectivesPageProps {
  searchParams: Promise<{
    page?: string;
    type?: string;
    tag?: string;
    search?: string;
  }>;
}

export default async function PublicPerspectivesPage({ searchParams }: PerspectivesPageProps) {
  const resolvedParams = await searchParams;
  const currentPage = Math.max(1, parseInt(resolvedParams.page || "1", 10) || 1);
  const typeFilter = (resolvedParams.type as PerspectiveType) || undefined;
  const tagFilter = resolvedParams.tag?.trim() || undefined;
  const searchQuery = resolvedParams.search?.trim() || undefined;

  let perspectivesData: Awaited<ReturnType<typeof listPublicPerspectives>> = {
    items: [],
    pagination: { page: currentPage, limit: 10, total: 0, totalPages: 0 }
  };
  let popularTags: Array<{ id: string; name: string; slug: string }> = [];

  try {
    [perspectivesData, popularTags] = await Promise.all([
      listPublicPerspectives({
        page: currentPage,
        limit: 10,
        type: typeFilter,
        tag: tagFilter,
        search: searchQuery
      }),
      prisma.tag.findMany({
        where: {
          perspectives: {
            some: {
              perspective: {
                status: "PUBLISHED",
                publishedAt: { lte: new Date() }
              }
            }
          }
        },
        select: { id: true, name: true, slug: true },
        take: 12
      })
    ]);
  } catch (err) {
    console.error("[perspectives] Unable to load public perspectives:", err);
  }

  const { items, pagination } = perspectivesData;

  const isFiltering = Boolean(typeFilter || tagFilter || searchQuery || currentPage > 1);
  const featuredItem = !isFiltering && items.length > 0 ? items[0] : null;
  const gridItems = featuredItem ? items.slice(1) : items;

  const buildPaginationLink = (targetPage: number) => {
    const params = new URLSearchParams();
    if (targetPage > 1) params.set("page", String(targetPage));
    if (typeFilter) params.set("type", typeFilter);
    if (tagFilter) params.set("tag", tagFilter);
    if (searchQuery) params.set("search", searchQuery);
    const qs = params.toString();
    return `/perspectives${qs ? `?${qs}` : ""}`;
  };

  const webPageSchema = buildWebPageSchema({
    title: "Perspectives & Policy Analysis | Athena Institute for Political Praxis",
    description: "In-depth diplomatic analysis, policy briefs, expert perspectives, and institutional commentary advancing women in multilateral statecraft and global governance.",
    path: "/perspectives"
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Perspectives", item: "/perspectives" }
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <JsonLd schema={[webPageSchema, breadcrumbSchema]} />
      <Navbar />

      <main className="flex-1 pb-24 pt-28 sm:pt-32">
        <Container>
          <header className="max-w-3xl mb-12 sm:mb-16 space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-8 h-px bg-[#B09C4B]" />
              <span className="text-xs font-sans font-semibold uppercase tracking-[0.2em] text-[#B09C4B]">
                AIPP Editorial Dispatch
              </span>
            </div>

            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#081D2E] tracking-tight leading-tight">
              Perspectives & Policy Analysis
            </h1>

            <p className="font-sans text-base sm:text-lg text-[#64717C] leading-relaxed">
              Rigorous diplomatic commentary, strategic policy briefs, and expert insights from women leading conversations in international affairs, crisis mediation, and global governance.
            </p>
          </header>

          {featuredItem && (
            <div className="mb-14 sm:mb-16">
              <PerspectiveFeatured item={featuredItem} />
            </div>
          )}

          <div className="bg-[#F7F7F7] border border-[#D9DEE2] rounded-xl p-4 sm:p-5 mb-10 shadow-2xs">
            <PerspectiveFilterBar availableTags={popularTags} />
          </div>

          {items.length === 0 ? (
            <div className="text-center py-20 px-4 bg-[#F7F7F7]/60 border border-[#D9DEE2] rounded-2xl space-y-4 max-w-2xl mx-auto my-8">
              <div className="w-14 h-14 rounded-full bg-white border border-[#D9DEE2] flex items-center justify-center mx-auto text-[#64717C]">
                <PenSquare className="w-6 h-6 text-[#0D2C49]" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-serif text-2xl font-semibold text-[#081D2E]">
                  No Perspectives Published
                </h3>
                <p className="font-sans text-sm text-[#64717C] max-w-md mx-auto">
                  {isFiltering
                    ? "No published articles match your selected filter criteria. Try resetting filters or searching for different terms."
                    : "New policy briefs, commentary, and institutional research are currently in editorial peer review. Please check back shortly."}
                </p>
              </div>
              {isFiltering && (
                <div className="pt-2">
                  <Link
                    href="/perspectives"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0D2C49] text-white font-sans text-xs font-medium hover:bg-[#081D2E] transition-colors"
                  >
                    Reset all filters
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-12">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                {gridItems.map((item) => (
                  <PerspectiveCard key={item.id} item={item} />
                ))}
              </div>

              {pagination.totalPages > 1 && (
                <nav
                  aria-label="Perspectives pagination"
                  className="pt-8 border-t border-[#D9DEE2] flex items-center justify-between gap-4 text-xs font-sans text-[#64717C]"
                >
                  <div>
                    Page <span className="font-semibold text-[#081D2E]">{pagination.page}</span> of{" "}
                    <span className="font-semibold text-[#081D2E]">{pagination.totalPages}</span>{" "}
                    ({pagination.total} total articles)
                  </div>

                  <div className="flex items-center gap-2">
                    {pagination.page > 1 ? (
                      <Link
                        href={buildPaginationLink(pagination.page - 1)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#D9DEE2] text-[#081D2E] hover:border-[#0D2C49] hover:bg-[#F7F7F7] transition-colors"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" /> Previous
                      </Link>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#D9DEE2]/60 text-slate-300 cursor-not-allowed">
                        <ChevronLeft className="w-3.5 h-3.5" /> Previous
                      </span>
                    )}

                    {pagination.page < pagination.totalPages ? (
                      <Link
                        href={buildPaginationLink(pagination.page + 1)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#D9DEE2] text-[#081D2E] hover:border-[#0D2C49] hover:bg-[#F7F7F7] transition-colors"
                      >
                        Next <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#D9DEE2]/60 text-slate-300 cursor-not-allowed">
                        Next <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                </nav>
              )}
            </div>
          )}
        </Container>
      </main>

      <Footer />
    </div>
  );
}

