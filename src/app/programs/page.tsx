import { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Container from "@/components/ui/Container";
import { buttonStyles } from "@/components/ui/Button";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildWebPageSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";
import { prisma } from "@/lib/prisma";
import { listPublicPrograms } from "@/lib/programs/service";
import ProgramCard from "@/components/programs/ProgramCard";
import ProgramFeatured from "@/components/programs/ProgramFeatured";
import ProgramFilterBar from "@/components/programs/ProgramFilterBar";
import { ChevronLeft, ChevronRight, Layers, ArrowUpRight } from "lucide-react";

export const revalidate = 60;

export const metadata: Metadata = constructMetadata({
  title: "Strategic Programs & Policy Cohorts",
  description: "Executive policy fellowships, diplomatic simulation tracks, and strategic cohorts advancing women leaders in international governance, security cooperation, and multilateral statecraft.",
  path: "/programs",
  type: "website"
});

interface ProgramsPageProps {
  searchParams: Promise<{
    page?: string;
    category?: string;
    search?: string;
  }>;
}

export default async function PublicProgramsPage({ searchParams }: ProgramsPageProps) {
  const resolvedParams = await searchParams;
  const currentPage = Math.max(1, parseInt(resolvedParams.page || "1", 10) || 1);
  const categoryFilter = resolvedParams.category?.trim() || undefined;
  const searchQuery = resolvedParams.search?.trim() || undefined;

  let programsData: Awaited<ReturnType<typeof listPublicPrograms>> = {
    items: [],
    pagination: { page: currentPage, limit: 9, total: 0, totalPages: 0 }
  };
  let rawCategories: Array<{ category: string }> = [];

  try {
    [programsData, rawCategories] = await Promise.all([
      listPublicPrograms({
        page: currentPage,
        limit: 9,
        category: categoryFilter,
        search: searchQuery
      }),
      prisma.program.findMany({
        where: {
          status: "PUBLISHED"
        },
        select: { category: true },
        distinct: ["category"]
      })
    ]);
  } catch (err) {
    console.error("[programs] Unable to load public programs:", err);
  }

  const availableCategories = rawCategories.map((c) => c.category).filter(Boolean);
  const { items, pagination } = programsData;

  const isFiltering = Boolean(categoryFilter || searchQuery || currentPage > 1);
  const featuredItem = !isFiltering && items.length > 0 ? items.find((p) => p.featured) || null : null;
  const gridItems = featuredItem ? items.filter((p) => p.id !== featuredItem.id) : items;

  const buildPaginationLink = (targetPage: number) => {
    const params = new URLSearchParams();
    if (targetPage > 1) params.set("page", String(targetPage));
    if (categoryFilter) params.set("category", categoryFilter);
    if (searchQuery) params.set("search", searchQuery);
    const qs = params.toString();
    return `/programs${qs ? `?${qs}` : ""}`;
  };

  const webPageSchema = buildWebPageSchema({
    title: "Strategic Programs & Policy Cohorts | Athena Institute for Political Praxis",
    description: "Executive policy fellowships, diplomatic simulation tracks, and strategic cohorts advancing women leaders in international governance, security cooperation, and multilateral statecraft.",
    path: "/programs"
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Programs", item: "/programs" }
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <JsonLd schema={[webPageSchema, breadcrumbSchema]} />
      <Navbar />

      <main className="flex-1 pb-24 pt-28 sm:pt-32">
        <Container wide>
          <header className="max-w-3xl mb-12 sm:mb-16 space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-8 h-px bg-[#B09C4B]" />
              <span className="text-xs font-sans font-semibold uppercase tracking-[0.2em] text-[#B09C4B]">
                AIPP Strategic Frameworks
              </span>
            </div>

            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#081D2E] tracking-tight leading-tight">
              Strategic Programs &amp; Leadership Cohorts
            </h1>

            <p className="font-sans text-base sm:text-lg text-[#64717C] leading-relaxed">
              Institutional executive fellowships, crisis simulation corridors, and multi-track diplomatic initiatives designed for senior policy architects and women leading international affairs.
            </p>
          </header>

          {featuredItem && (
            <div className="mb-14 sm:mb-16">
              <ProgramFeatured item={featuredItem} />
            </div>
          )}

          <div className="bg-[#F7F7F7] border border-[#D9DEE2] rounded-2xl p-4 sm:p-5 mb-10 shadow-2xs">
            <ProgramFilterBar availableCategories={availableCategories} />
          </div>

          {items.length === 0 ? (
            <div className="text-center py-20 px-4 bg-[#F7F7F7] border border-[#D9DEE2] rounded-2xl space-y-4">
              <div className="w-12 h-12 rounded-full bg-[#0D2C49]/10 text-[#0D2C49] flex items-center justify-center mx-auto">
                <Layers className="w-6 h-6" />
              </div>
              <h2 className="font-serif text-2xl font-semibold text-[#081D2E]">
                No Program Tracks Found
              </h2>
              <p className="font-sans text-sm text-[#64717C] max-w-md mx-auto">
                No published programs matched your active search or category filters. Broaden your criteria or explore all strategic tracks.
              </p>
              <div className="pt-2">
                <Link
                  href="/programs"
                  className={buttonStyles({ variant: "primary", size: "md" })}
                >
                  Reset Filter Parameters
                </Link>
              </div>
            </div>
          ) : gridItems.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {gridItems.map((item) => (
                <ProgramCard key={item.id} item={item} />
              ))}
            </div>
          ) : null}

          {pagination.totalPages > 1 && (
            <nav
              aria-label="Pagination Navigation"
              className="mt-14 pt-8 border-t border-[#D9DEE2] flex items-center justify-between"
            >
              <div className="text-xs font-sans text-[#64717C]">
                Showing Page <span className="font-semibold text-[#081D2E]">{currentPage}</span> of{" "}
                <span className="font-semibold text-[#081D2E]">{pagination.totalPages}</span> ({pagination.total} total tracks)
              </div>

              <div className="flex items-center gap-2">
                {currentPage > 1 ? (
                  <Link
                    href={buildPaginationLink(currentPage - 1)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-sans font-medium border border-[#D9DEE2] text-[#081D2E] hover:bg-[#F7F7F7] transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Previous
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-sans font-medium border border-[#D9DEE2]/40 text-slate-300 cursor-not-allowed">
                    <ChevronLeft className="w-3.5 h-3.5" /> Previous
                  </span>
                )}

                {currentPage < pagination.totalPages ? (
                  <Link
                    href={buildPaginationLink(currentPage + 1)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-sans font-medium border border-[#D9DEE2] text-[#081D2E] hover:bg-[#F7F7F7] transition-colors"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-sans font-medium border border-[#D9DEE2]/40 text-slate-300 cursor-not-allowed">
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
            </nav>
          )}

          <section className="mt-20 pt-16 border-t border-[#D9DEE2] bg-radial from-[#F7F7F7] to-white rounded-3xl p-8 sm:p-12 text-center space-y-4">
            <span className="text-xs font-sans font-semibold uppercase tracking-[0.2em] text-[#B09C4B] block">
              Institutional Collaboration
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#081D2E]">
              Custom Diplomatic Simulations &amp; Policy Cohorts
            </h2>
            <p className="font-sans text-sm sm:text-base text-[#64717C] max-w-2xl mx-auto leading-relaxed">
              AIPP partners with foreign ministries, multilateral secretariats, and academic foundations to design bespoke policy simulation corridors and leadership cohorts.
            </p>
            <div className="pt-2">
              <Link
                href="/contact?pathway=Strategic%20Programs%20Partnership"
                className={buttonStyles({ variant: "primary", size: "lg" })}
              >
                <span>Inquire Regarding Cohort Partnerships</span>
                <ArrowUpRight className="w-4 h-4 text-[#B09C4B] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </section>
        </Container>
      </main>

      <Footer />
    </div>
  );
}
