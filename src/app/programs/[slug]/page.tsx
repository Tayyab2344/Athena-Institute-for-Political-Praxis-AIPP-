import { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Container from "@/components/ui/Container";
import JsonLd from "@/components/seo/JsonLd";
import { getCanonicalUrl } from "@/lib/seo/siteUrl";
import { buildProgramSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { getPublicProgramBySlug } from "@/lib/programs/service";
import { sanitizeHtmlContent } from "@/lib/perspectives/content";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import {
  Calendar,
  Clock,
  MapPin,
  ArrowLeft,
  ArrowUpRight,
  ShieldAlert,
  Sparkles,
  AlertTriangle
} from "lucide-react";

export const revalidate = 60;

interface ProgramSlugPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}

export async function generateMetadata({ params }: ProgramSlugPageProps): Promise<Metadata> {
  const { slug } = await params;
  const program = await getPublicProgramBySlug(slug);

  if (!program) {
    return constructMetadata({
      title: "Program Not Found | Strategic Initiatives",
      path: `/programs/${slug}`,
      noIndex: true
    });
  }

  const title = program.title;
  const description = program.subtitle || program.description.replace(/<[^>]*>/g, "").slice(0, 160);
  const ogImageUrl = program.coverImageAsset?.secureUrl || "/ideas-strategy.jpg";

  return constructMetadata({
    title,
    description,
    path: `/programs/${program.slug}`,
    ogImage: ogImageUrl,
    ogImageAlt: program.title
  });
}

export default async function PublicProgramDetailPage({
  params,
  searchParams
}: ProgramSlugPageProps) {
  const { slug } = await params;
  const { preview } = await searchParams;

  let program = await getPublicProgramBySlug(slug);
  let isPreviewMode = false;

  if (!program && preview === "true") {
    const sessionData = await getAdminSessionFromCookies();
    if (sessionData && hasPermission(sessionData.user.role, "manage_programs")) {
      const rawDraft = await prisma.program.findUnique({
        where: { slug },
        include: {
          coverImageAsset: true,
          events: {
            orderBy: { startDateTime: "asc" }
          }
        }
      });

      if (rawDraft) {
        program = {
          id: rawDraft.id,
          title: rawDraft.title,
          slug: rawDraft.slug,
          subtitle: rawDraft.subtitle,
          description: rawDraft.description,
          category: rawDraft.category,
          featured: rawDraft.featured,
          coverImageAsset: rawDraft.coverImageAsset,
          events: rawDraft.events.map((ev) => ({
            id: ev.id,
            title: ev.title,
            slug: ev.slug,
            summary: ev.summary,
            format: ev.format,
            locationName: ev.locationName,
            locationAddress: ev.locationAddress,
            registrationUrl: ev.registrationUrl,
            startDateTime: ev.startDateTime,
            endDateTime: ev.endDateTime,
            timezone: ev.timezone,
            eventStatus: ev.eventStatus,
            isCancelled: ev.isCancelled,
            formattedDate: new Date(ev.startDateTime).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
            formattedTime: new Date(ev.startDateTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
            formattedDateTime: new Date(ev.startDateTime).toLocaleString("en-US"),
            formattedTimeRange: `${new Date(ev.startDateTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })} - ${new Date(ev.endDateTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}`
          }))
        };
        isPreviewMode = true;
      }
    }
  }

  if (!program) {
    notFound();
  }

  const programSchema = buildProgramSchema({
    title: program.title,
    description: program.description.replace(/<[^>]*>/g, "").slice(0, 300),
    path: `/programs/${program.slug}`,
    category: program.category,
    imageUrl: program.coverImageAsset?.secureUrl
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Programs", item: "/programs" },
    { name: program.title, item: `/programs/${program.slug}` }
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />

      <JsonLd schema={[programSchema, breadcrumbSchema]} />

      {isPreviewMode && (
        <div className="bg-amber-500 text-slate-950 font-sans text-xs font-semibold py-2.5 px-4 text-center sticky top-16 sm:top-20 z-40 border-b border-amber-600 shadow-xs">
          <div className="max-w-7xl mx-auto flex items-center justify-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              EDITORIAL DRAFT PREVIEW — This program is currently unpublished and not visible to the general public.
            </span>
          </div>
        </div>
      )}

      <main className="flex-1 pb-24 pt-28 sm:pt-32">
        <article>
          <header className="border-b border-[#D9DEE2]/70 pb-10 sm:pb-12 bg-gradient-to-b from-[#F7F7F7]/60 to-white">
            <Container wide>
              <div className="max-w-5xl mx-auto space-y-6">
                <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-sans text-[#64717C]">
                  <Link href="/programs" className="hover:text-[#0D2C49] inline-flex items-center gap-1">
                    <ArrowLeft className="w-3 h-3" /> All Programs
                  </Link>
                  <span>/</span>
                  <span className="text-[#081D2E] font-medium">{program.category}</span>
                </nav>

                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="px-3 py-1 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#0D2C49]/5 text-[#0D2C49] border border-[#0D2C49]/15">
                      {program.category}
                    </span>
                    {program.featured && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#B09C4B]/15 text-[#081D2E] border border-[#B09C4B]/30">
                        <Sparkles className="w-3 h-3 text-[#B09C4B]" /> Featured Initiative
                      </span>
                    )}
                  </div>

                  <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#081D2E] tracking-tight leading-tight">
                    {program.title}
                  </h1>

                  {program.subtitle && (
                    <p className="font-sans text-lg sm:text-xl text-[#B09C4B] font-medium leading-relaxed">
                      {program.subtitle}
                    </p>
                  )}
                </div>
              </div>
            </Container>
          </header>

          <Container wide>
            <div className="max-w-5xl mx-auto py-10 sm:py-14 space-y-12">
              {program.coverImageAsset?.secureUrl ? (
                <div className="relative aspect-16/9 w-full rounded-2xl overflow-hidden border border-[#D9DEE2] shadow-sm bg-[#081D2E]/5">
                  <Image
                    src={program.coverImageAsset.secureUrl}
                    alt={program.title}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 1024px"
                    className="object-cover"
                  />
                </div>
              ) : null}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14">
                <div className="lg:col-span-8 space-y-10">
                  <section aria-label="Program Description" className="space-y-6">
                    <h2 className="font-serif text-2xl font-semibold text-[#081D2E] border-b border-[#D9DEE2]/70 pb-3">
                      About the Program Initiative
                    </h2>

                    <div
                      className="perspective-prose font-sans text-base text-[#243748] leading-relaxed space-y-4"
                      dangerouslySetInnerHTML={{ __html: sanitizeHtmlContent(program.description) }}
                    />
                  </section>

                  <section aria-label="Program Convenings & Events" className="space-y-6 pt-8 border-t border-[#D9DEE2]/70">
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <h2 className="font-serif text-2xl font-semibold text-[#081D2E]">
                          Convenings &amp; Working Sessions
                        </h2>
                        <p className="font-sans text-xs text-[#64717C]">
                          Scheduled diplomatic symposia, simulations, and expert hearings linked to this initiative.
                        </p>
                      </div>
                      <span className="text-xs font-sans font-semibold text-[#0D2C49] bg-[#0D2C49]/5 px-3 py-1 rounded-full">
                        {program.events.length} {program.events.length === 1 ? "Session" : "Sessions"}
                      </span>
                    </div>

                    {program.events.length > 0 ? (
                      <div className="space-y-4">
                        {program.events.map((ev) => {
                          const isEvCancelled = ev.isCancelled || ev.eventStatus === "CANCELLED";
                          return (
                            <div
                              key={ev.id}
                              className={`p-5 rounded-2xl border transition-all duration-300 hover:shadow-md ${
                                isEvCancelled
                                  ? "bg-amber-50/20 border-amber-300"
                                  : "bg-white border-[#D9DEE2] hover:border-[#B09C4B]/50"
                              }`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                                <div className="flex items-center gap-2">
                                  {isEvCancelled ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-sans font-bold uppercase tracking-wider bg-rose-600 text-white">
                                      <AlertTriangle className="w-3 h-3" /> Cancelled
                                    </span>
                                  ) : (
                                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-sans font-semibold uppercase tracking-wider bg-[#0D2C49]/10 text-[#0D2C49]">
                                      {ev.format.replace("_", " ")}
                                    </span>
                                  )}
                                  <span className="text-xs font-sans font-medium text-[#081D2E] flex items-center gap-1">
                                    <Calendar className="w-3 h-3 text-[#B09C4B]" /> {ev.formattedDate}
                                  </span>
                                </div>
                                <div className="text-xs font-sans text-slate-500 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  <span>{ev.formattedTimeRange}</span>
                                  <span className="font-semibold text-[#0D2C49] uppercase">({ev.timezone})</span>
                                </div>
                              </div>

                              <h3 className="font-serif text-xl font-semibold text-[#081D2E] hover:text-[#0D2C49] transition-colors mb-2">
                                <Link href={`/events/${ev.slug}`}>
                                  {ev.title}
                                </Link>
                              </h3>

                              <p className="font-sans text-xs sm:text-sm text-[#64717C] line-clamp-2 mb-4 leading-relaxed">
                                {ev.summary}
                              </p>

                              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#D9DEE2]/60">
                                {ev.locationName ? (
                                  <div className="flex items-center gap-1 text-xs font-sans text-slate-500">
                                    <MapPin className="w-3.5 h-3.5 text-[#B09C4B]" />
                                    <span>{ev.locationName}</span>
                                  </div>
                                ) : (
                                  <div className="text-xs font-sans text-slate-500">
                                    Format: {ev.format.replace("_", " ")}
                                  </div>
                                )}

                                <Link
                                  href={`/events/${ev.slug}`}
                                  className="inline-flex items-center gap-1 text-xs font-sans font-semibold text-[#0D2C49] hover:text-[#B09C4B] transition-colors ml-auto"
                                >
                                  View Convening Details
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                </Link>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-8 rounded-2xl bg-[#F7F7F7] border border-[#D9DEE2] text-center space-y-2">
                        <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
                        <h3 className="font-serif text-lg font-semibold text-[#081D2E]">
                          Convening Dates Being Finalized
                        </h3>
                        <p className="font-sans text-xs text-[#64717C] max-w-md mx-auto">
                          Upcoming policy roundtables and working sessions for this initiative are scheduled through diplomatic consultation.
                        </p>
                      </div>
                    )}
                  </section>
                </div>

                <aside className="lg:col-span-4 space-y-6">
                  <div className="bg-[#F7F7F7] border border-[#D9DEE2] rounded-2xl p-6 space-y-5">
                    <h3 className="font-serif text-lg font-semibold text-[#081D2E] border-b border-[#D9DEE2] pb-3">
                      Program Overview
                    </h3>

                    <div className="space-y-4 text-xs font-sans">
                      <div>
                        <span className="text-slate-500 uppercase tracking-wider block mb-1">
                          Focus Classification
                        </span>
                        <span className="font-semibold text-[#081D2E] text-sm">
                          {program.category}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-500 uppercase tracking-wider block mb-1">
                          Active Convenings
                        </span>
                        <span className="font-semibold text-[#081D2E] text-sm">
                          {program.events.length} Scheduled
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-500 uppercase tracking-wider block mb-1">
                          Lead Organization
                        </span>
                        <span className="font-semibold text-[#081D2E] text-sm">
                          Athena Institute for Political Praxis
                        </span>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#D9DEE2]">
                      <Link
                        href={`/contact?pathway=${encodeURIComponent("Program Inquiry: " + program.title)}`}
                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#0D2C49] text-white hover:bg-[#B09C4B] hover:text-[#081D2E] transition-all duration-300 shadow-xs"
                      >
                        Inquire About This Track
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>

                  <div className="border border-[#D9DEE2] rounded-2xl p-6 space-y-3 bg-white">
                    <span className="text-xs font-sans font-semibold uppercase tracking-wider text-[#B09C4B] block">
                      Diplomatic Inquiries
                    </span>
                    <p className="font-sans text-xs text-[#64717C] leading-relaxed">
                      Foreign ministries, multilateral organizations, and academic institutions wishing to partner or sponsor participants may contact the executive secretariat.
                    </p>
                    <Link
                      href="/contact"
                      className="inline-flex items-center gap-1 text-xs font-sans font-semibold text-[#0D2C49] hover:underline pt-1"
                    >
                      Institutional Contact Directory →
                    </Link>
                  </div>
                </aside>
              </div>
            </div>
          </Container>
        </article>
      </main>

      <Footer />
    </div>
  );
}
