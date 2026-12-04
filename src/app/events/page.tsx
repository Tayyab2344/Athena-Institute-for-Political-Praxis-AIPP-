import { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Container from "@/components/ui/Container";
import { buttonStyles } from "@/components/ui/Button";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildWebPageSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";
import { listPublicEvents } from "@/lib/programs/service";
import EventCard from "@/components/events/EventCard";
import EventFeatured from "@/components/events/EventFeatured";
import EventFilterBar from "@/components/events/EventFilterBar";
import { ChevronLeft, ChevronRight, Calendar, ArrowUpRight } from "lucide-react";

export const revalidate = 60;

export const metadata: Metadata = constructMetadata({
  title: "Diplomatic Convenings, Roundtables & Symposia",
  description: "Official institutional events, high-level diplomatic roundtables, strategic policy workshops, and expert hearings convened by the Athena Institute for Political Praxis.",
  path: "/events"
});

interface EventsPageProps {
  searchParams: Promise<{
    page?: string;
    tab?: string;
    format?: string;
    search?: string;
  }>;
}

export default async function PublicEventsPage({ searchParams }: EventsPageProps) {
  const resolvedParams = await searchParams;
  const currentPage = Math.max(1, parseInt(resolvedParams.page || "1", 10) || 1);
  const currentTab = resolvedParams.tab || "upcoming";
  const formatFilter = resolvedParams.format || "ALL";
  const searchQuery = resolvedParams.search?.trim() || undefined;

  const isUpcoming = currentTab === "upcoming";
  const isPast = currentTab === "past";
  const validFormat =
    formatFilter === "IN_PERSON" || formatFilter === "VIRTUAL" || formatFilter === "HYBRID"
      ? formatFilter
      : undefined;

  let eventsData: Awaited<ReturnType<typeof listPublicEvents>> = {
    items: [],
    pagination: { page: currentPage, limit: 9, total: 0, totalPages: 0 }
  };

  try {
    eventsData = await listPublicEvents({
      page: currentPage,
      limit: 9,
      upcoming: isUpcoming ? "true" : undefined,
      past: isPast ? "true" : undefined,
      format: validFormat,
      search: searchQuery
    });
  } catch (err) {
    console.error("[events] Unable to load public events:", err);
  }

  const { items, pagination } = eventsData;

  const isFiltering = Boolean(currentTab !== "upcoming" || formatFilter !== "ALL" || searchQuery || currentPage > 1);
  const featuredEvent = !isFiltering && items.length > 0 ? items[0] : null;
  const gridItems = featuredEvent ? items.filter((ev) => ev.id !== featuredEvent.id) : items;

  const buildPaginationLink = (targetPage: number) => {
    const params = new URLSearchParams();
    if (targetPage > 1) params.set("page", String(targetPage));
    if (currentTab !== "upcoming") params.set("tab", currentTab);
    if (formatFilter !== "ALL") params.set("format", formatFilter);
    if (searchQuery) params.set("search", searchQuery);
    const qs = params.toString();
    return `/events${qs ? `?${qs}` : ""}`;
  };

  const webPageSchema = buildWebPageSchema({
    title: "Diplomatic Convenings, Roundtables & Symposia",
    description: "Official institutional events, high-level diplomatic roundtables, strategic policy workshops, and expert hearings convened by the Athena Institute for Political Praxis.",
    path: "/events"
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Events & Convenings", item: "/events" }
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />

      <JsonLd schema={[webPageSchema, breadcrumbSchema]} />

      <main className="flex-1 pb-24 pt-28 sm:pt-32">
        <Container wide>
          <header className="max-w-3xl mb-12 sm:mb-16 space-y-4">
            <div className="flex items-center gap-2">
              <span className="w-8 h-px bg-[#B09C4B]" />
              <span className="text-xs font-sans font-semibold uppercase tracking-[0.2em] text-[#B09C4B]">
                Institutional Convenings
              </span>
            </div>

            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#081D2E] tracking-tight leading-tight">
              Diplomatic Roundtables, Symposia &amp; Working Sessions
            </h1>

            <p className="font-sans text-base sm:text-lg text-[#64717C] leading-relaxed">
              Closed-door ambassadorial working groups, sovereign compute symposia, and multilateral negotiations convened in Pakistan and global diplomatic hubs.
            </p>
          </header>

          {featuredEvent && (
            <div className="mb-14 sm:mb-16">
              <EventFeatured item={featuredEvent} />
            </div>
          )}

          <div className="bg-[#F7F7F7] border border-[#D9DEE2] rounded-2xl p-4 sm:p-5 mb-10 shadow-2xs">
            <EventFilterBar />
          </div>

          {items.length === 0 ? (
            <div className="text-center py-20 px-4 bg-[#F7F7F7] border border-[#D9DEE2] rounded-2xl space-y-4">
              <div className="w-12 h-12 rounded-full bg-[#0D2C49]/10 text-[#0D2C49] flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <h2 className="font-serif text-2xl font-semibold text-[#081D2E]">
                No Convenings Found
              </h2>
              <p className="font-sans text-sm text-[#64717C] max-w-md mx-auto">
                No published events match your active filters in this view. Adjust your filter criteria or view the full convenings archive.
              </p>
              <div className="pt-2">
                <Link
                  href="/events?tab=all"
                  className={buttonStyles({ variant: "primary", size: "md" })}
                >
                  View All Convenings
                </Link>
              </div>
            </div>
          ) : gridItems.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {gridItems.map((item) => (
                <EventCard key={item.id} item={item} />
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
                <span className="font-semibold text-[#081D2E]">{pagination.totalPages}</span> ({pagination.total} total convenings)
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
              Diplomatic Protocol &amp; Hosting
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#081D2E]">
              Host or Co-Convene an AIPP Symposium
            </h2>
            <p className="font-sans text-sm sm:text-base text-[#64717C] max-w-2xl mx-auto leading-relaxed">
              The Institute provides substantive research, Chatham House rule facilitation, and multi-track dialogue coordination for bilateral delegations and international policy organizations.
            </p>
            <div className="pt-2">
              <Link
                href="/contact?pathway=Diplomatic%20Convening%20Inquiry"
                className={buttonStyles({ variant: "primary", size: "lg" })}
              >
                <span>Inquire Regarding Diplomatic Convenings</span>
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
