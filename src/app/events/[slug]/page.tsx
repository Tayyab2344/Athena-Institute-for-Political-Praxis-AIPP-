import { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Container from "@/components/ui/Container";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildEventSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";
import { getPublicEventBySlug } from "@/lib/programs/service";
import { sanitizeHtmlContent } from "@/lib/perspectives/content";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import {
  Calendar,
  Clock,
  MapPin,
  Video,
  Building2,
  Globe,
  ArrowLeft,
  ShieldAlert,
  AlertTriangle,
  Users,
  Layers,
  Lock
} from "lucide-react";
import { ContentStatus, EventFormat, FormSubmissionStatus } from "@prisma/client";
import { getEventRegistrationState } from "@/components/events/EventCard";

export const revalidate = 60;

interface EventSlugPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}

export async function generateMetadata({ params }: EventSlugPageProps): Promise<Metadata> {
  const { slug } = await params;
  const event = await getPublicEventBySlug(slug);

  if (!event) {
    return constructMetadata({
      title: "Convening Not Found | Diplomatic Events",
      path: `/events/${slug}`,
      noIndex: true
    });
  }

  const title = event.title;
  const description = event.summary.slice(0, 160);
  const ogImageUrl = event.program?.coverImageAsset?.secureUrl || "/ideas-strategy.jpg";

  return constructMetadata({
    title,
    description,
    path: `/events/${event.slug}`,
    ogImage: ogImageUrl,
    ogImageAlt: event.title
  });
}

const FORMAT_CONFIG: Record<EventFormat, { label: string; icon: typeof MapPin }> = {
  IN_PERSON: { label: "In-Person Convening", icon: MapPin },
  VIRTUAL: { label: "Virtual Session", icon: Video },
  HYBRID: { label: "Hybrid Diplomatic Roundtable", icon: Building2 }
};

export default async function PublicEventDetailPage({
  params,
  searchParams
}: EventSlugPageProps) {
  const { slug } = await params;
  const { preview } = await searchParams;

  let event = await getPublicEventBySlug(slug);
  let isPreviewMode = false;

  if (!event && preview === "true") {
    const sessionData = await getAdminSessionFromCookies();
    if (sessionData && hasPermission(sessionData.user.role, "manage_events")) {
      const rawDraft = await prisma.programEvent.findUnique({
        where: { slug },
        include: {
          registrationForm: {
            select: {
              id: true,
              title: true,
              slug: true,
              status: true,
              closesAt: true,
              maxSubmissions: true
            }
          },
          _count: {
            select: {
              submissions: {
                where: {
                  status: {
                    in: [FormSubmissionStatus.NEW, FormSubmissionStatus.REVIEWED, FormSubmissionStatus.CONFIRMED]
                  }
                }
              }
            }
          },
          program: {
            select: {
              id: true,
              title: true,
              slug: true,
              category: true,
              status: true,
              coverImageAsset: true
            }
          }
        }
      });

      if (rawDraft) {
        event = {
          id: rawDraft.id,
          programId: rawDraft.programId,
          title: rawDraft.title,
          slug: rawDraft.slug,
          summary: rawDraft.summary,
          descriptionHtml: rawDraft.descriptionHtml,
          format: rawDraft.format,
          locationName: rawDraft.locationName,
          locationAddress: rawDraft.locationAddress,
          virtualMeetingUrl: rawDraft.isVirtualUrlPrivate ? null : rawDraft.virtualMeetingUrl,
          registrationFormId: rawDraft.registrationFormId,
          registrationForm:
            rawDraft.registrationForm && rawDraft.registrationForm.status === ContentStatus.PUBLISHED
              ? {
                id: rawDraft.registrationForm.id,
                title: rawDraft.registrationForm.title,
                slug: rawDraft.registrationForm.slug,
                closesAt: rawDraft.registrationForm.closesAt,
                maxSubmissions: rawDraft.registrationForm.maxSubmissions
              }
              : null,
          activeRegistrations: rawDraft._count.submissions,
          registrationUrl: rawDraft.registrationUrl,
          registrationDeadline: rawDraft.registrationDeadline,
          startDateTime: rawDraft.startDateTime,
          endDateTime: rawDraft.endDateTime,
          timezone: rawDraft.timezone,
          capacity: rawDraft.capacity,
          isCancelled: rawDraft.isCancelled,
          eventStatus: rawDraft.eventStatus,
          program: rawDraft.program,
          formattedDate: new Date(rawDraft.startDateTime).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
          formattedTime: new Date(rawDraft.startDateTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
          formattedDateTime: new Date(rawDraft.startDateTime).toLocaleString("en-US"),
          formattedTimeRange: `${new Date(rawDraft.startDateTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })} - ${new Date(rawDraft.endDateTime).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}`
        };
        isPreviewMode = true;
      }
    }
  }

  if (!event) {
    notFound();
  }

  const regState = getEventRegistrationState(event);
  const isCancelled = regState.isCancelled;
  const formatInfo = FORMAT_CONFIG[event.format] || { label: event.format, icon: Globe };
  const FormatIcon = formatInfo.icon;
  const coverUrl = event.program?.coverImageAsset?.secureUrl;

  const eventSchema = buildEventSchema({
    title: event.title,
    description: event.summary,
    path: `/events/${event.slug}`,
    startDateTime: new Date(event.startDateTime).toISOString(),
    endDateTime: event.endDateTime ? new Date(event.endDateTime).toISOString() : null,
    format: event.format,
    locationName: event.locationName,
    locationAddress: event.locationAddress,
    status: event.eventStatus,
    imageUrl: coverUrl
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Events & Convenings", item: "/events" },
    { name: event.title, item: `/events/${event.slug}` }
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Navbar />

      <JsonLd schema={[eventSchema, breadcrumbSchema]} />

      {isPreviewMode && (
        <div className="bg-amber-500 text-slate-950 font-sans text-xs font-semibold py-2.5 px-4 text-center sticky top-16 sm:top-20 z-40 border-b border-amber-600 shadow-xs">
          <div className="max-w-7xl mx-auto flex items-center justify-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              EDITORIAL DRAFT PREVIEW — This event is currently unpublished and not visible to the general public.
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
                  <Link href="/events" className="hover:text-[#0D2C49] inline-flex items-center gap-1">
                    <ArrowLeft className="w-3 h-3" /> All Convenings
                  </Link>
                  <span>/</span>
                  <span className="text-[#081D2E] font-medium">{formatInfo.label}</span>
                </nav>

                {isCancelled && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-3 shadow-2xs">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h2 className="font-serif text-lg font-bold text-rose-900">
                        Notice of Convening Cancellation
                      </h2>
                      <p className="font-sans text-xs sm:text-sm text-rose-800 leading-relaxed">
                        This scheduled convening has been officially cancelled or postponed by the secretariat. For questions regarding future cohorts, simulation transcripts, or participant credentials, please contact the executive team.
                      </p>
                    </div>
                  </div>
                )}

                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#0D2C49]/5 text-[#0D2C49] border border-[#0D2C49]/15">
                      <FormatIcon className="w-3 h-3" /> {formatInfo.label}
                    </span>
                    {event.program && (
                      <Link
                        href={`/programs/${event.program.slug}`}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-sans font-medium uppercase tracking-wider bg-[#B09C4B]/15 text-[#081D2E] border border-[#B09C4B]/30 hover:bg-[#B09C4B]/25 transition-colors"
                      >
                        <Layers className="w-3 h-3 text-[#B09C4B]" /> {event.program.title}
                      </Link>
                    )}
                    {event.eventStatus === "COMPLETED" && !isCancelled && (
                      <span className="px-3 py-1 rounded-full text-xs font-sans font-medium uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                        Convening Completed
                      </span>
                    )}
                  </div>

                  <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#081D2E] tracking-tight leading-tight">
                    {event.title}
                  </h1>

                  <p className="font-sans text-lg sm:text-xl text-[#64717C] leading-relaxed">
                    {event.summary}
                  </p>
                </div>
              </div>
            </Container>
          </header>

          <Container wide>
            <div className="max-w-5xl mx-auto py-10 sm:py-14 space-y-12">
              <div className="relative aspect-16/9 w-full rounded-2xl overflow-hidden border border-[#D9DEE2] shadow-sm bg-[#081D2E]">
                {coverUrl ? (
                  <Image
                    src={coverUrl}
                    alt={event.title}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 1024px"
                    className="object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-radial from-[#0D2C49] via-[#081D2E] to-[#040E17] text-white">
                    <div className="w-16 h-16 rounded-full border border-[#B09C4B]/50 flex items-center justify-center mb-3 bg-white/10 backdrop-blur-xs">
                      <span className="font-serif text-2xl font-bold text-[#B09C4B]">AIPP</span>
                    </div>
                    <span className="text-xs font-sans font-semibold uppercase tracking-[0.2em] text-[#B09C4B]">
                      Athena Institute for Political Praxis
                    </span>
                    <span className="text-xs font-sans text-slate-400 mt-1">
                      Official Diplomatic Convening
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14">
                <div className="lg:col-span-8 space-y-10">
                  <section aria-label="Convening Description" className="space-y-6">
                    <h2 className="font-serif text-2xl font-semibold text-[#081D2E] border-b border-[#D9DEE2]/70 pb-3">
                      Convening Brief &amp; Agenda Overview
                    </h2>

                    {event.descriptionHtml ? (
                      <div
                        className="perspective-prose font-sans text-base text-[#243748] leading-relaxed space-y-4"
                        dangerouslySetInnerHTML={{ __html: sanitizeHtmlContent(event.descriptionHtml) }}
                      />
                    ) : (
                      <p className="font-sans text-base text-[#243748] leading-relaxed">
                        {event.summary}
                      </p>
                    )}
                  </section>
                </div>

                <aside className="lg:col-span-4 space-y-6">
                  <div className="bg-[#F7F7F7] border border-[#D9DEE2] rounded-2xl p-6 space-y-5">
                    <h3 className="font-serif text-lg font-semibold text-[#081D2E] border-b border-[#D9DEE2] pb-3">
                      Convening Logistics
                    </h3>

                    <div className="space-y-4 text-xs font-sans">
                      <div>
                        <span className="text-slate-500 uppercase tracking-wider block mb-1">
                          Date &amp; Schedule
                        </span>
                        <div className="flex items-center gap-1.5 font-semibold text-[#081D2E] text-sm">
                          <Calendar className="w-4 h-4 text-[#B09C4B] shrink-0" />
                          <span>{event.formattedDate}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-600 pl-5 text-xs mt-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{event.formattedTimeRange}</span>
                        </div>
                        <span className="inline-block mt-1 pl-5 text-[10px] font-semibold text-[#0D2C49] uppercase tracking-wide">
                          Timezone: {event.timezone}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-500 uppercase tracking-wider block mb-1">
                          Format
                        </span>
                        <span className="font-semibold text-[#081D2E] text-sm flex items-center gap-1.5">
                          <FormatIcon className="w-4 h-4 text-[#B09C4B] shrink-0" />
                          {formatInfo.label}
                        </span>
                      </div>

                      {event.locationName && (
                        <div>
                          <span className="text-slate-500 uppercase tracking-wider block mb-1">
                            Physical Venue
                          </span>
                          <span className="font-semibold text-[#081D2E] text-sm block">
                            {event.locationName}
                          </span>
                          {event.locationAddress && (
                            <span className="text-slate-600 text-xs block mt-0.5">
                              {event.locationAddress}
                            </span>
                          )}
                        </div>
                      )}

                      {event.format !== "IN_PERSON" && (
                        <div>
                          <span className="text-slate-500 uppercase tracking-wider block mb-1">
                            Virtual Access
                          </span>
                          {event.virtualMeetingUrl ? (
                            <a
                              href={event.virtualMeetingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#0D2C49] font-semibold hover:underline"
                            >
                              Open Public Session Link ↗
                            </a>
                          ) : (
                            <div className="flex items-start gap-1.5 text-slate-600 text-xs bg-white p-2.5 rounded-lg border border-[#D9DEE2]">
                              <Lock className="w-3.5 h-3.5 text-[#B09C4B] shrink-0 mt-0.5" />
                              <span>Virtual meeting credentials are secure and distributed directly to confirmed participants.</span>
                            </div>
                          )}
                        </div>
                      )}

                      {event.capacity && (
                        <div>
                          <span className="text-slate-500 uppercase tracking-wider block mb-1">
                            Participant Limit
                          </span>
                          <span className="font-semibold text-[#081D2E] text-sm flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-[#B09C4B] shrink-0" />
                            {event.capacity} Registered Delegates
                            {regState.remainingSpots !== null && event.registrationForm && (
                              <span className="text-xs font-normal text-[#64717C]">
                                ({regState.remainingSpots} spots left)
                              </span>
                            )}
                          </span>
                        </div>
                      )}
                    </div>

                    {regState.canRegister && regState.href ? (
                      <div className="pt-4 border-t border-[#D9DEE2] space-y-2">
                        {regState.isInternalForm ? (
                          <Link
                            href={regState.href}
                            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#0D2C49] text-white hover:bg-[#B09C4B] hover:text-[#081D2E] transition-all duration-300 shadow-xs"
                          >
                            Register for Convening →
                          </Link>
                        ) : (
                          <a
                            href={regState.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#0D2C49] text-white hover:bg-[#B09C4B] hover:text-[#081D2E] transition-all duration-300 shadow-xs"
                          >
                            Register for Convening ↗
                          </a>
                        )}
                        {event.registrationDeadline && (
                          <span className="text-[11px] font-sans text-slate-500 text-center block">
                            Registration Deadline: {new Date(event.registrationDeadline).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </span>
                        )}
                      </div>
                    ) : regState.closedReason ? (
                      <div className="pt-4 border-t border-[#D9DEE2] text-center text-xs font-sans font-semibold text-rose-600">
                        Registration Closed ({regState.closedReason})
                      </div>
                    ) : isCancelled ? (
                      <div className="pt-4 border-t border-[#D9DEE2] text-center text-xs font-sans font-semibold text-rose-600">
                        Registration Closed (Convening Cancelled)
                      </div>
                    ) : null}
                  </div>

                  {event.program && (
                    <div className="border border-[#D9DEE2] rounded-2xl p-6 space-y-3 bg-white">
                      <span className="text-xs font-sans font-semibold uppercase tracking-wider text-[#B09C4B] block">
                        Parent Initiative
                      </span>
                      <h4 className="font-serif text-lg font-semibold text-[#081D2E]">
                        <Link href={`/programs/${event.program.slug}`} className="hover:text-[#0D2C49]">
                          {event.program.title}
                        </Link>
                      </h4>
                      <p className="font-sans text-xs text-[#64717C]">
                        This convening is hosted under AIPP&apos;s strategic leadership framework in {event.program.category}.
                      </p>
                      <Link
                        href={`/programs/${event.program.slug}`}
                        className="inline-flex items-center gap-1 text-xs font-sans font-semibold text-[#0D2C49] hover:underline pt-1"
                      >
                        Explore Complete Program Track →
                      </Link>
                    </div>
                  )}

                  <div className="border border-[#D9DEE2] rounded-2xl p-6 space-y-3 bg-[#F7F7F7]">
                    <span className="text-xs font-sans font-semibold uppercase tracking-wider text-[#0D2C49] block">
                      Secretariat Protocol
                    </span>
                    <p className="font-sans text-xs text-[#64717C] leading-relaxed">
                      Convenings adhere to Chatham House Rule unless explicitly declared public on the record. Press inquiries require prior credentialing.
                    </p>
                    <Link
                      href="/contact?pathway=Diplomatic%20Protocol"
                      className="inline-flex items-center gap-1 text-xs font-sans font-semibold text-[#B09C4B] hover:underline pt-1"
                    >
                      Protocol &amp; Diplomatic Inquiries →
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
