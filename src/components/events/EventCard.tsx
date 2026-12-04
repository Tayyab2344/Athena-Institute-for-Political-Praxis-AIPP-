import Link from "next/link";
import Image from "next/image";
import {
  Calendar,
  Clock,
  MapPin,
  Video,
  Building2,
  Globe,
  ArrowUpRight,
  AlertTriangle,
  CheckCircle2,
  Layers
} from "lucide-react";
import { EventFormat, EventStatus } from "@prisma/client";

export interface EventCardItem {
  id: string;
  programId?: string | null;
  title: string;
  slug: string;
  summary: string;
  format: EventFormat;
  locationName?: string | null;
  locationAddress?: string | null;
  virtualMeetingUrl?: string | null;
  registrationFormId?: string | null;
  registrationForm?: {
    id: string;
    title: string;
    slug: string;
    closesAt?: Date | string | null;
    maxSubmissions?: number | null;
  } | null;
  activeRegistrations?: number;
  registrationUrl?: string | null;
  registrationDeadline?: Date | string | null;
  startDateTime: Date | string;
  endDateTime: Date | string;
  timezone: string;
  capacity?: number | null;
  isCancelled?: boolean;
  eventStatus: EventStatus;
  formattedDate?: string;
  formattedTime?: string;
  formattedDateTime?: string;
  formattedTimeRange?: string;
  program?: {
    id: string;
    title: string;
    slug: string;
    category?: string;
    coverImageAsset?: {
      secureUrl: string;
      originalFilename?: string;
    } | null;
  } | null;
}

const FORMAT_CONFIG: Record<EventFormat, { label: string; icon: typeof MapPin; badgeClass: string }> = {
  IN_PERSON: {
    label: "In-Person",
    icon: MapPin,
    badgeClass: "bg-[#0D2C49]/10 text-[#0D2C49] border-[#0D2C49]/20"
  },
  VIRTUAL: {
    label: "Virtual Convening",
    icon: Video,
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200"
  },
  HYBRID: {
    label: "Hybrid",
    icon: Building2,
    badgeClass: "bg-[#B09C4B]/15 text-[#081D2E] border-[#B09C4B]/30"
  }
};

export function getEventRegistrationState(item: Pick<
  EventCardItem,
  | "slug"
  | "registrationForm"
  | "registrationUrl"
  | "registrationDeadline"
  | "endDateTime"
  | "capacity"
  | "activeRegistrations"
  | "isCancelled"
  | "eventStatus"
>) {
  const now = Date.now();
  const isCancelled = Boolean(item.isCancelled || item.eventStatus === "CANCELLED");
  const isCompleted = item.eventStatus === "COMPLETED" || new Date(item.endDateTime).getTime() < now;
  const isScheduled = !isCancelled && item.eventStatus === "SCHEDULED" && !isCompleted;
  const deadlinePassed =
    Boolean(item.registrationDeadline && new Date(item.registrationDeadline).getTime() < now) ||
    Boolean(item.registrationForm?.closesAt && new Date(item.registrationForm.closesAt).getTime() < now);
  const activeRegs = item.activeRegistrations ?? 0;
  const capacityFull = Boolean(item.capacity && activeRegs >= item.capacity);
  const remainingSpots =
    item.capacity !== null && item.capacity !== undefined
      ? Math.max(0, item.capacity - activeRegs)
      : null;

  const isInternalForm = Boolean(item.registrationForm?.slug);
  const href = isInternalForm
    ? `/forms/${item.registrationForm!.slug}?event=${item.slug}`
    : item.registrationUrl || null;

  const canRegister = Boolean(href) && isScheduled && !deadlinePassed && !capacityFull;
  let closedReason: string | null = null;
  if (href && !canRegister) {
    if (isCancelled) closedReason = "Cancelled";
    else if (isCompleted) closedReason = "Concluded";
    else if (deadlinePassed) closedReason = "Deadline Passed";
    else if (capacityFull) closedReason = "Registration Full";
  }

  return {
    href,
    isInternalForm,
    canRegister,
    isCancelled,
    isCompleted,
    deadlinePassed,
    capacityFull,
    remainingSpots,
    closedReason,
  };
}

export default function EventCard({ item }: { item: EventCardItem }) {
  const regState = getEventRegistrationState(item);
  const isCancelled = regState.isCancelled;
  const formatInfo = FORMAT_CONFIG[item.format] || {
    label: item.format,
    icon: Globe,
    badgeClass: "bg-slate-100 text-slate-800 border-slate-200"
  };
  const FormatIcon = formatInfo.icon;

  const coverUrl = item.program?.coverImageAsset?.secureUrl;

  return (
    <article className={`group flex flex-col bg-white border rounded-2xl overflow-hidden transition-all duration-300 hover:shadow-lg ${
      isCancelled ? "border-amber-300 bg-amber-50/10" : "border-[#D9DEE2] hover:border-[#B09C4B]/50"
    }`}>
      <Link
        href={`/events/${item.slug}`}
        className="relative aspect-16/9 w-full overflow-hidden bg-[#081D2E]/5 block"
      >
        {coverUrl ? (
          <Image
            src={coverUrl}
            alt={item.title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-103"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-radial from-[#0D2C49]/10 via-[#081D2E]/15 to-[#040E17]/25 text-[#0D2C49]">
            <div className="w-12 h-12 rounded-full border border-[#B09C4B]/40 flex items-center justify-center mb-2 bg-white/80 shadow-2xs">
              <span className="font-serif text-lg font-bold text-[#0D2C49]">AIPP</span>
            </div>
            <span className="text-[11px] font-sans font-semibold uppercase tracking-widest text-[#64717C]">
              Institutional Convening
            </span>
          </div>
        )}

        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {isCancelled ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-sans font-bold uppercase tracking-wider bg-rose-600 text-white shadow-xs">
              <AlertTriangle className="w-3 h-3" /> Cancelled
            </span>
          ) : (
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-sans font-semibold uppercase tracking-wider border shadow-xs backdrop-blur-xs ${formatInfo.badgeClass} bg-white/95`}>
              <FormatIcon className="w-2.5 h-2.5" /> {formatInfo.label}
            </span>
          )}

          {item.eventStatus === "COMPLETED" && !isCancelled && (
            <span className="px-2.5 py-1 rounded-full text-[10px] font-sans font-medium uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
              Completed
            </span>
          )}
        </div>

        {item.program && (
          <div className="absolute bottom-3 left-3 right-3">
            <span className="inline-block px-2.5 py-1 rounded-md text-[10px] font-sans font-medium bg-[#081D2E]/90 text-white backdrop-blur-xs truncate max-w-full">
              {item.program.title}
            </span>
          </div>
        )}
      </Link>

      <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between space-y-4 min-w-0">
        <div className="space-y-3">
          <div className="flex flex-col gap-1 text-xs font-sans text-[#64717C]">
            <div className="flex items-center gap-1.5 font-medium text-[#081D2E]">
              <Calendar className="w-3.5 h-3.5 text-[#B09C4B] shrink-0" />
              <span>{item.formattedDate}</span>
            </div>
            <div className="flex items-center gap-1.5 pl-5 text-[11px]">
              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
              <span>{item.formattedTimeRange}</span>
              <span className="font-semibold text-[#0D2C49] uppercase tracking-wide">({item.timezone})</span>
            </div>
          </div>

          <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#081D2E] group-hover:text-[#0D2C49] tracking-tight leading-snug transition-colors line-clamp-2">
            <Link href={`/events/${item.slug}`}>
              {item.title}
            </Link>
          </h2>

          {item.locationName && (
            <div className="flex items-start gap-1.5 text-xs font-sans text-[#64717C]">
              <MapPin className="w-3.5 h-3.5 text-[#B09C4B] shrink-0 mt-0.5" />
              <span className="line-clamp-1">{item.locationName}</span>
            </div>
          )}

          <p className="font-sans text-sm text-[#64717C] leading-relaxed line-clamp-2">
            {item.summary}
          </p>
        </div>

        <div className="pt-4 border-t border-[#D9DEE2]/70 flex items-center justify-between">
          <Link
            href={`/events/${item.slug}`}
            className="inline-flex items-center gap-1 text-xs font-sans font-semibold text-[#0D2C49] group-hover:text-[#B09C4B] transition-colors"
          >
            Convening Details
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>

          {regState.canRegister && regState.href ? (
            regState.isInternalForm ? (
              <Link
                href={regState.href}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-sans font-medium text-[#081D2E] bg-[#B09C4B]/20 hover:bg-[#B09C4B]/30 border border-[#B09C4B]/40 transition-colors"
              >
                Register →
              </Link>
            ) : (
              <a
                href={regState.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-sans font-medium text-[#081D2E] bg-[#B09C4B]/20 hover:bg-[#B09C4B]/30 border border-[#B09C4B]/40 transition-colors"
              >
                Register ↗
              </a>
            )
          ) : regState.closedReason ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-sans font-medium text-slate-500 bg-slate-100 border border-slate-200">
              {regState.closedReason}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

