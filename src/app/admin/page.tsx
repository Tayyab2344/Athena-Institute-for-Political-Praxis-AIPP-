import Link from "next/link";
import { redirect } from "next/navigation";
import {
  FileText,
  BookOpen,
  Plus,
  ArrowRight,
  ArrowUpRight,
  Layers,
  Inbox,
  Image as ImageIcon,
  Mail,
  PenSquare,
  Calendar,
  ArrowRightLeft,
  Users,
  GraduationCap,
  Clock,
  Activity,
} from "lucide-react";
import { AdminRole, ContentStatus, EmailStatus, InquiryStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";

export const metadata = {
  title: "Overview | AIPP Admin",
  description: "Executive Administration Console for Athena Institute for Political Praxis.",
};

function formatShortDate(date: Date | string): string {
  try {
    return new Date(date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

function getInquiryStatusChip(status: string) {
  switch (status) {
    case "NEW":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 text-[11px] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
          New
        </span>
      );
    case "IN_PROGRESS":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200/80 text-[11px] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
          In Progress
        </span>
      );
    case "AWAITING_RESPONSE":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[11px] font-medium">
          Awaiting Reply
        </span>
      );
    case "RESOLVED":
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-[11px] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Resolved
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium">
          {status}
        </span>
      );
  }
}

function formatRoleLabel(role: AdminRole): string {
  switch (role) {
    case AdminRole.SUPER_ADMIN:
      return "Super Administrator";
    case AdminRole.EDITOR:
      return "Senior Editor";
    case AdminRole.INQUIRY_MANAGER:
      return "Secretariat Manager";
  }
}

export default async function AdminDashboardPage() {
  const sessionData = await getAdminSessionFromCookies();
  if (!sessionData) {
    redirect("/admin/login?from=/admin");
  }

  const { user } = sessionData;
  const now = new Date();

  const canManagePerspectives = hasPermission(user.role, "manage_perspectives");
  const canManagePrograms = hasPermission(user.role, "manage_programs");
  const canManageEvents = hasPermission(user.role, "manage_events");
  const canManageSiteContent = hasPermission(user.role, "manage_site_content");
  const canManagePubs = hasPermission(user.role, "manage_publications");
  const canManageJournals = hasPermission(user.role, "manage_journals");
  const canManageAuthors = hasPermission(user.role, "manage_authors");
  const canViewMedia = hasPermission(user.role, "view_media");
  const canViewInquiries = hasPermission(user.role, "view_inquiries");
  const canViewSubscribers = hasPermission(user.role, "view_subscribers");
  const canManageSecurity = hasPermission(user.role, "manage_security");

  const canSeeEditorial =
    canManagePerspectives ||
    canManagePrograms ||
    canManageEvents ||
    canManageSiteContent ||
    canManagePubs;

  const [
    perspectivesTotal,
    perspectivesPublished,
    perspectivesDraft,
    perspectivesScheduled,
    programsTotal,
    programsPublished,
    eventsTotal,
    eventsPublished,
    upcomingEventsCount,
    upcomingEvents,
    pubsTotal,
    pubsPublished,
    journalsTotal,
    issuesTotal,
    authorsTotal,
    siteContentTotal,
    siteContentPublished,
    siteContentRows,
    redirectsTotal,
    redirectsActive,
    mediaTotal,
    mediaAttached,
    subscribersTotal,
    subscribersActive,
    inquiriesTotal,
    inquiriesNew,
    inquiriesInProgress,
    recentInquiries,
    recentActivities,
    outboxPending,
    outboxFailed,
    outboxAccepted,
  ] = await Promise.all([
    canSeeEditorial ? prisma.perspective.count().catch(() => 0) : 0,
    canSeeEditorial ? prisma.perspective.count({ where: { status: ContentStatus.PUBLISHED } }).catch(() => 0) : 0,
    canSeeEditorial ? prisma.perspective.count({ where: { status: ContentStatus.DRAFT } }).catch(() => 0) : 0,
    canSeeEditorial
      ? prisma.perspective.count({ where: { status: ContentStatus.DRAFT, scheduledAt: { not: null } } }).catch(() => 0)
      : 0,
    canManagePrograms ? prisma.program.count().catch(() => 0) : 0,
    canManagePrograms ? prisma.program.count({ where: { status: ContentStatus.PUBLISHED } }).catch(() => 0) : 0,
    canManageEvents ? prisma.programEvent.count().catch(() => 0) : 0,
    canManageEvents ? prisma.programEvent.count({ where: { status: ContentStatus.PUBLISHED } }).catch(() => 0) : 0,
    canManageEvents
      ? prisma.programEvent
          .count({
            where: {
              status: ContentStatus.PUBLISHED,
              isCancelled: false,
              startDateTime: { gte: now },
            },
          })
          .catch(() => 0)
      : 0,
    canManageEvents
      ? prisma.programEvent
          .findMany({
            where: {
              isCancelled: false,
              startDateTime: { gte: now },
            },
            orderBy: { startDateTime: "asc" },
            take: 4,
            select: {
              id: true,
              title: true,
              format: true,
              status: true,
              startDateTime: true,
              timezone: true,
              locationName: true,
            },
          })
          .catch(() => [])
      : [],
    canManagePubs ? prisma.publication.count().catch(() => 0) : 0,
    canManagePubs ? prisma.publication.count({ where: { status: ContentStatus.PUBLISHED } }).catch(() => 0) : 0,
    canManageJournals ? prisma.journal.count().catch(() => 0) : 0,
    canManageJournals ? prisma.journalIssue.count().catch(() => 0) : 0,
    canManageAuthors ? prisma.author.count().catch(() => 0) : 0,
    canManageSiteContent ? prisma.siteContent.count().catch(() => 0) : 0,
    canManageSiteContent ? prisma.siteContent.count({ where: { publishedVersion: { gt: 0 } } }).catch(() => 0) : 0,
    canManageSiteContent
      ? prisma.siteContent
          .findMany({
            select: { publishedVersion: true, draftVersion: true },
          })
          .catch(() => [])
      : [],
    canManageSiteContent ? prisma.redirectRule.count().catch(() => 0) : 0,
    canManageSiteContent ? prisma.redirectRule.count({ where: { isActive: true } }).catch(() => 0) : 0,
    canViewMedia ? prisma.mediaAsset.count().catch(() => 0) : 0,
    canViewMedia ? prisma.mediaAsset.count({ where: { status: "ATTACHED" } }).catch(() => 0) : 0,
    canViewSubscribers ? prisma.newsletterSubscriber.count().catch(() => 0) : 0,
    canViewSubscribers ? prisma.newsletterSubscriber.count({ where: { status: "ACTIVE" } }).catch(() => 0) : 0,
    canViewInquiries ? prisma.contactInquiry.count().catch(() => 0) : 0,
    canViewInquiries ? prisma.contactInquiry.count({ where: { status: InquiryStatus.NEW } }).catch(() => 0) : 0,
    canViewInquiries ? prisma.contactInquiry.count({ where: { status: InquiryStatus.IN_PROGRESS } }).catch(() => 0) : 0,
    canViewInquiries
      ? prisma.contactInquiry
          .findMany({
            take: 5,
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              referenceNumber: true,
              fullName: true,
              inquiryType: true,
              status: true,
              createdAt: true,
            },
          })
          .catch(() => [])
      : [],
    canViewInquiries
      ? prisma.inquiryActivity
          .findMany({
            take: 5,
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              action: true,
              createdAt: true,
              inquiry: {
                select: { id: true, referenceNumber: true },
              },
              adminUser: {
                select: { name: true },
              },
            },
          })
          .catch(() => [])
      : [],
    canManageSecurity ? prisma.emailOutbox.count({ where: { status: EmailStatus.PENDING } }).catch(() => 0) : 0,
    canManageSecurity ? prisma.emailOutbox.count({ where: { status: EmailStatus.FAILED } }).catch(() => 0) : 0,
    canManageSecurity ? prisma.emailOutbox.count({ where: { status: EmailStatus.ACCEPTED_BY_SMTP } }).catch(() => 0) : 0,
  ]);

  const siteContentUnpublishedEdits = siteContentRows.filter(
    (r) => r.draftVersion > r.publishedVersion
  ).length;

  const editorialInventoryRows = [
    canManagePerspectives && {
      label: "Perspectives & Briefs",
      href: "/admin/perspectives",
      createHref: "/admin/perspectives/new",
      icon: PenSquare,
      published: perspectivesPublished,
      draftOrPending: perspectivesDraft,
      total: perspectivesTotal,
      note: perspectivesScheduled > 0 ? `${perspectivesScheduled} scheduled` : "Live on portal",
    },
    canManagePrograms && {
      label: "Strategic Programs",
      href: "/admin/programs",
      createHref: "/admin/programs/new",
      icon: Layers,
      published: programsPublished,
      draftOrPending: Math.max(0, programsTotal - programsPublished),
      total: programsTotal,
      note: "Active cohorts & initiatives",
    },
    canManageEvents && {
      label: "Events & Symposia",
      href: "/admin/events",
      createHref: "/admin/events/new",
      icon: Calendar,
      published: eventsPublished,
      draftOrPending: Math.max(0, eventsTotal - eventsPublished),
      total: eventsTotal,
      note: `${upcomingEventsCount} upcoming published`,
    },
    canManageSiteContent && {
      label: "Website Content",
      href: "/admin/content",
      createHref: "/admin/content/new",
      icon: FileText,
      published: siteContentPublished,
      draftOrPending: siteContentUnpublishedEdits,
      total: siteContentTotal,
      note: siteContentUnpublishedEdits > 0 ? `${siteContentUnpublishedEdits} pending revisions` : "Synced with production",
    },
    canManagePubs && {
      label: "Research Publications",
      href: "/admin/publications",
      createHref: "/admin/publications/new",
      icon: FileText,
      published: pubsPublished,
      draftOrPending: Math.max(0, pubsTotal - pubsPublished),
      total: pubsTotal,
      note: "Research archive",
    },
    canManageJournals && {
      label: "Journals & Issues",
      href: "/admin/journals",
      createHref: "/admin/journals/new",
      icon: BookOpen,
      published: journalsTotal,
      draftOrPending: 0,
      total: issuesTotal,
      note: `${journalsTotal} journals · ${issuesTotal} issues`,
    },
    canManageAuthors && {
      label: "Authors & Scholars",
      href: "/admin/authors",
      createHref: "/admin/authors/new",
      icon: GraduationCap,
      published: authorsTotal,
      draftOrPending: 0,
      total: authorsTotal,
      note: "Fellows & contributors",
    },
  ].filter(Boolean) as Array<{
    label: string;
    href: string;
    createHref: string;
    icon: React.ElementType;
    published: number;
    draftOrPending: number;
    total: number;
    note: string;
  }>;

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#D9DEE2] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#64717C]">
            <span className="font-medium text-[#0D2C49]">Athena Institute for Political Praxis</span>
            <span>/</span>
            <span>{formatRoleLabel(user.role)}</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-[28px] font-medium text-[#081D2E] tracking-tight mt-1">
            Welcome back, {user.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManagePerspectives && (
            <Link
              href="/admin/perspectives/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0D2C49] text-white hover:bg-[#081D2E] text-xs font-medium transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#B09C4B]" />
              <span>New Perspective</span>
            </Link>
          )}
          {canManageEvents && (
            <Link
              href="/admin/events/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#D9DEE2] hover:border-[#0D2C49]/40 text-[#081D2E] text-xs font-medium transition-colors"
            >
              <Calendar className="w-3.5 h-3.5 text-[#64717C]" />
              <span>New Event</span>
            </Link>
          )}
          {canViewInquiries && (
            <Link
              href="/admin/inquiries"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#D9DEE2] hover:border-[#0D2C49]/40 text-[#081D2E] text-xs font-medium transition-colors"
            >
              <Inbox className="w-3.5 h-3.5 text-[#64717C]" />
              <span>Inquiries Queue</span>
            </Link>
          )}
        </div>
      </div>

      <section aria-label="Key Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {canManagePerspectives && (
          <Link
            href="/admin/perspectives"
            className="group bg-white rounded-xl border border-[#D9DEE2] hover:border-[#0D2C49]/40 p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-[#64717C]">
              <span className="font-medium">Perspectives</span>
              <PenSquare className="w-4 h-4 text-[#0D2C49]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-serif font-semibold text-[#081D2E] tabular-nums">
                {perspectivesPublished}
              </span>
              <span className="text-xs text-[#64717C]">published</span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#64717C]">
              {perspectivesDraft} draft{perspectivesDraft === 1 ? "" : "s"} · {perspectivesTotal} total
            </p>
          </Link>
        )}

        {canManagePrograms && (
          <Link
            href="/admin/programs"
            className="group bg-white rounded-xl border border-[#D9DEE2] hover:border-[#0D2C49]/40 p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-[#64717C]">
              <span className="font-medium">Programs & Events</span>
              <Layers className="w-4 h-4 text-[#0D2C49]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-serif font-semibold text-[#081D2E] tabular-nums">
                {programsPublished}
              </span>
              <span className="text-xs text-[#64717C]">
                program{programsPublished === 1 ? "" : "s"} live
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#64717C]">
              {upcomingEventsCount} upcoming event{upcomingEventsCount === 1 ? "" : "s"} · {eventsTotal} total events
            </p>
          </Link>
        )}

        {canManageSiteContent && (
          <Link
            href="/admin/content"
            className="group bg-white rounded-xl border border-[#D9DEE2] hover:border-[#0D2C49]/40 p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-[#64717C]">
              <span className="font-medium">Site Content & SEO</span>
              <ArrowRightLeft className="w-4 h-4 text-[#B09C4B]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-serif font-semibold text-[#081D2E] tabular-nums">
                {siteContentPublished}
              </span>
              <span className="text-xs text-[#64717C]">
                of {siteContentTotal} published
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#64717C]">
              {redirectsActive} active redirects ({redirectsTotal} rules)
            </p>
          </Link>
        )}

        {canViewInquiries ? (
          <Link
            href="/admin/inquiries"
            className="group bg-white rounded-xl border border-[#D9DEE2] hover:border-[#0D2C49]/40 p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-[#64717C]">
              <span className="font-medium">Secretariat Inquiries</span>
              <Inbox className="w-4 h-4 text-[#0D2C49]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-serif font-semibold text-[#081D2E] tabular-nums">
                {inquiriesNew}
              </span>
              <span className="text-xs text-amber-700 font-medium">new awaiting review</span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#64717C]">
              {inquiriesInProgress} in progress · {inquiriesTotal} total
            </p>
          </Link>
        ) : (
          canViewMedia && (
            <Link
              href="/admin/media"
              className="group bg-white rounded-xl border border-[#D9DEE2] hover:border-[#0D2C49]/40 p-4 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-[#64717C]">
                <span className="font-medium">Media Library</span>
                <ImageIcon className="w-4 h-4 text-[#0D2C49]" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-serif font-semibold text-[#081D2E] tabular-nums">
                  {mediaTotal}
                </span>
                <span className="text-xs text-[#64717C]">assets indexed</span>
              </div>
              <p className="mt-1.5 text-[11px] text-[#64717C]">
                {mediaAttached} attached to CMS records
              </p>
            </Link>
          )
        )}

        {!canSeeEditorial && canViewSubscribers && (
          <Link
            href="/admin/subscribers"
            className="group bg-white rounded-xl border border-[#D9DEE2] hover:border-[#0D2C49]/40 p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-[#64717C]">
              <span className="font-medium">Newsletter Subscribers</span>
              <Users className="w-4 h-4 text-[#0D2C49]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-serif font-semibold text-[#081D2E] tabular-nums">
                {subscribersActive}
              </span>
              <span className="text-xs text-emerald-700 font-medium">verified active</span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#64717C]">
              {subscribersTotal} total subscriber records
            </p>
          </Link>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {canSeeEditorial && (
            <section className="bg-white rounded-xl border border-[#D9DEE2] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D9DEE2] flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#081D2E]">
                    Content Publication Status
                  </h2>
                  <p className="text-xs text-[#64717C]">
                    Live inventory across institutional editorial modules
                  </p>
                </div>
                {canViewMedia && (
                  <Link
                    href="/admin/media"
                    className="text-xs font-medium text-[#0D2C49] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Media ({mediaTotal})</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>

              <div className="divide-y divide-[#D9DEE2]/70">
                {editorialInventoryRows.map((row) => {
                  const Icon = row.icon;
                  return (
                    <div
                      key={row.href}
                      className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[#FAFBFD] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#F7F7F7] border border-[#D9DEE2] flex items-center justify-center text-[#0D2C49] shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={row.href}
                            className="text-xs font-medium text-[#081D2E] hover:text-[#0D2C49] hover:underline truncate block"
                          >
                            {row.label}
                          </Link>
                          <p className="text-[11px] text-[#64717C] truncate">
                            {row.note}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right tabular-nums">
                          <span className="text-xs font-semibold text-[#081D2E]">
                            {row.published}
                          </span>
                          <span className="text-[11px] text-[#64717C] ml-1">live</span>
                          {row.draftOrPending > 0 && (
                            <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/70 text-[10px] font-medium">
                              {row.draftOrPending} draft
                            </span>
                          )}
                        </div>
                        <Link
                          href={row.createHref}
                          title={`Add new in ${row.label}`}
                          aria-label={`Create in ${row.label}`}
                          className="p-1.5 rounded-md border border-[#D9DEE2] text-[#64717C] hover:text-[#0D2C49] hover:border-[#0D2C49]/40 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {canManageEvents && (
            <section className="bg-white rounded-xl border border-[#D9DEE2] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D9DEE2] flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#081D2E]">
                    Upcoming Events & Convenings
                  </h2>
                  <p className="text-xs text-[#64717C]">
                    Scheduled institutional convenings in chronological order
                  </p>
                </div>
                <Link
                  href="/admin/events"
                  className="text-xs font-medium text-[#0D2C49] hover:underline inline-flex items-center gap-1"
                >
                  <span>All Events</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {upcomingEvents.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <Clock className="w-6 h-6 text-[#64717C]/60 mx-auto mb-2" />
                  <p className="text-xs font-medium text-[#081D2E]">
                    No upcoming events scheduled
                  </p>
                  <p className="text-[11px] text-[#64717C] mt-0.5 mb-3">
                    Create a public roundtable or working session to populate the calendar.
                  </p>
                  <Link
                    href="/admin/events/new"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0D2C49] text-white text-xs font-medium hover:bg-[#081D2E]"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#B09C4B]" />
                    <span>Schedule Event</span>
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-[#D9DEE2]/70">
                  {upcomingEvents.map((ev) => (
                    <Link
                      key={ev.id}
                      href={`/admin/events/${ev.id}/edit`}
                      className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[#FAFBFD] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#081D2E] truncate">
                          {ev.title}
                        </p>
                        <p className="text-[11px] text-[#64717C] mt-0.5 truncate">
                          {formatShortDate(ev.startDateTime)} · {ev.timezone}
                          {ev.locationName ? ` · ${ev.locationName}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded bg-[#F7F7F7] border border-[#D9DEE2] text-[10px] font-medium text-[#243748]">
                          {ev.format.replace("_", " ")}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                            ev.status === ContentStatus.PUBLISHED
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200/80"
                              : "bg-amber-50 text-amber-800 border-amber-200/80"
                          }`}
                        >
                          {ev.status}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}

          {canViewInquiries && !canSeeEditorial && (
            <section className="bg-white rounded-xl border border-[#D9DEE2] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D9DEE2] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#081D2E]">
                    Recent Secretariat Activity
                  </h2>
                  <p className="text-xs text-[#64717C]">
                    Latest triage actions recorded across inquiry threads
                  </p>
                </div>
                <Activity className="w-4 h-4 text-[#64717C]" />
              </div>
              {recentActivities.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-[#64717C]">
                  No operational inquiry activity recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-[#D9DEE2]/70">
                  {recentActivities.map((act) => (
                    <div key={act.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-[#081D2E] truncate">
                          <span className="font-medium">{act.adminUser?.name || "System"}</span>{" "}
                          <span className="text-[#64717C]">{act.action.toLowerCase()}</span>
                        </p>
                        <p className="text-[11px] text-[#64717C] font-mono">
                          {act.inquiry.referenceNumber}
                        </p>
                      </div>
                      <span className="text-[11px] text-[#64717C] shrink-0">
                        {formatShortDate(act.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          {canViewInquiries && (
            <section className="bg-white rounded-xl border border-[#D9DEE2] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D9DEE2] flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#081D2E]">
                    Recent Inquiries
                  </h2>
                  <p className="text-xs text-[#64717C]">
                    Latest submissions awaiting Secretariat action
                  </p>
                </div>
                <Link
                  href="/admin/inquiries"
                  className="text-xs font-medium text-[#0D2C49] hover:underline inline-flex items-center gap-1"
                >
                  <span>View all</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {recentInquiries.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-[#64717C]">
                  No public inquiries received yet.
                </div>
              ) : (
                <div className="divide-y divide-[#D9DEE2]/70">
                  {recentInquiries.map((inq) => (
                    <Link
                      key={inq.id}
                      href={`/admin/inquiries/${inq.id}`}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#FAFBFD] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#0D2C49]">
                            {inq.referenceNumber}
                          </span>
                          <span className="text-xs font-medium text-[#081D2E] truncate">
                            {inq.fullName}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64717C] truncate mt-0.5">
                          {inq.inquiryType} · {formatShortDate(inq.createdAt)}
                        </p>
                      </div>
                      <div className="shrink-0">{getInquiryStatusChip(inq.status)}</div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}

          {canManageSecurity && (
            <section className="bg-white rounded-xl border border-[#D9DEE2] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D9DEE2] flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#081D2E]">
                    Email Outbox & Subscribers
                  </h2>
                  <p className="text-xs text-[#64717C]">
                    Transactional SMTP queue & audience status
                  </p>
                </div>
                <Link
                  href="/admin/email"
                  className="text-xs font-medium text-[#0D2C49] hover:underline inline-flex items-center gap-1"
                >
                  <span>Diagnostics</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="p-4 grid grid-cols-3 gap-3 border-b border-[#D9DEE2]/70">
                <div className="p-3 rounded-lg bg-[#F7F7F7] border border-[#D9DEE2]/70">
                  <p className="text-[11px] text-[#64717C]">Accepted</p>
                  <p className="text-lg font-serif font-semibold text-[#081D2E] tabular-nums mt-0.5">
                    {outboxAccepted}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#F7F7F7] border border-[#D9DEE2]/70">
                  <p className="text-[11px] text-[#64717C]">Pending</p>
                  <p className="text-lg font-serif font-semibold text-amber-700 tabular-nums mt-0.5">
                    {outboxPending}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#F7F7F7] border border-[#D9DEE2]/70">
                  <p className="text-[11px] text-[#64717C]">Failed</p>
                  <p className="text-lg font-serif font-semibold text-rose-700 tabular-nums mt-0.5">
                    {outboxFailed}
                  </p>
                </div>
              </div>

              <div className="px-5 py-3 flex items-center justify-between text-xs">
                <span className="text-[#64717C]">
                  Active Subscribers:{" "}
                  <strong className="text-[#081D2E] font-semibold">
                    {subscribersActive}
                  </strong>{" "}
                  of {subscribersTotal}
                </span>
                <Link
                  href="/admin/subscribers"
                  className="font-medium text-[#0D2C49] hover:underline"
                >
                  Manage list →
                </Link>
              </div>
            </section>
          )}

          <section className="bg-white rounded-xl border border-[#D9DEE2] p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#64717C]">
              Administrative Shortcuts
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {canManageSiteContent && (
                <Link
                  href="/admin/content"
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#D9DEE2] hover:border-[#0D2C49]/40 hover:bg-[#FAFBFD] text-xs font-medium text-[#081D2E] transition-colors"
                >
                  <span>Website Content</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#64717C]" />
                </Link>
              )}
              {canManageSiteContent && (
                <Link
                  href="/admin/redirects"
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#D9DEE2] hover:border-[#0D2C49]/40 hover:bg-[#FAFBFD] text-xs font-medium text-[#081D2E] transition-colors"
                >
                  <span>URL Redirects</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#64717C]" />
                </Link>
              )}
              {canViewMedia && (
                <Link
                  href="/admin/media"
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#D9DEE2] hover:border-[#0D2C49]/40 hover:bg-[#FAFBFD] text-xs font-medium text-[#081D2E] transition-colors"
                >
                  <span>Media Library</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#64717C]" />
                </Link>
              )}
              {canManageSecurity && (
                <Link
                  href="/admin/email"
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#D9DEE2] hover:border-[#0D2C49]/40 hover:bg-[#FAFBFD] text-xs font-medium text-[#081D2E] transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#64717C]" />
                    SMTP Diagnostic
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#64717C]" />
                </Link>
              )}
              {canViewSubscribers && (
                <Link
                  href="/admin/subscribers"
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#D9DEE2] hover:border-[#0D2C49]/40 hover:bg-[#FAFBFD] text-xs font-medium text-[#081D2E] transition-colors"
                >
                  <span>Subscribers</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#64717C]" />
                </Link>
              )}
              {canViewInquiries && (
                <Link
                  href="/admin/inquiries"
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#D9DEE2] hover:border-[#0D2C49]/40 hover:bg-[#FAFBFD] text-xs font-medium text-[#081D2E] transition-colors"
                >
                  <span>Inquiries Queue</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#64717C]" />
                </Link>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
