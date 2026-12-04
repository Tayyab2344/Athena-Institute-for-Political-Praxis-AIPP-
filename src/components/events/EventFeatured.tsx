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
  Sparkles
} from "lucide-react";
import { EventCardItem, getEventRegistrationState } from "./EventCard";
import { EventFormat } from "@prisma/client";

const FORMAT_CONFIG: Record<EventFormat, { label: string; icon: typeof MapPin }> = {
  IN_PERSON: { label: "In-Person Convening", icon: MapPin },
  VIRTUAL: { label: "Virtual Session", icon: Video },
  HYBRID: { label: "Hybrid Diplomatic Roundtable", icon: Building2 }
};

export default function EventFeatured({ item }: { item: EventCardItem }) {
  const regState = getEventRegistrationState(item);
  const isCancelled = regState.isCancelled;
  const formatInfo = FORMAT_CONFIG[item.format] || { label: item.format, icon: Globe };
  const FormatIcon = formatInfo.icon;
  const coverUrl = item.program?.coverImageAsset?.secureUrl;

  return (
    <article className="group relative bg-[#081D2E] text-white rounded-3xl overflow-hidden border border-[#B09C4B]/30 shadow-xl transition-all duration-300">
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-[380px]">
        <div className="lg:col-span-6 relative min-h-[240px] lg:min-h-full overflow-hidden bg-[#0D2C49]">
          {coverUrl ? (
            <Image
              src={coverUrl}
              alt={item.title}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover transition-transform duration-700 group-hover:scale-103"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-radial from-[#0D2C49] via-[#081D2E] to-[#040E17] text-white">
              <div className="w-16 h-16 rounded-full border border-[#B09C4B]/50 flex items-center justify-center mb-3 bg-white/10 backdrop-blur-xs">
                <span className="font-serif text-2xl font-bold text-[#B09C4B]">AIPP</span>
              </div>
              <span className="text-xs font-sans font-semibold uppercase tracking-[0.2em] text-[#B09C4B]">
                Diplomatic Convening
              </span>
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-[#081D2E] via-transparent to-transparent lg:hidden" />
        </div>

        <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-between space-y-6 min-w-0">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#B09C4B]/20 text-[#B09C4B] border border-[#B09C4B]/40">
                <Sparkles className="w-3 h-3 text-[#B09C4B]" /> Featured Upcoming Convening
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-sans font-medium uppercase tracking-wider bg-white/10 text-slate-300 border border-white/10">
                <FormatIcon className="w-3 h-3" /> {formatInfo.label}
              </span>
              {isCancelled && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-sans font-bold uppercase tracking-wider bg-rose-600 text-white">
                  <AlertTriangle className="w-3 h-3" /> Cancelled
                </span>
              )}
            </div>

            <div className="space-y-1 text-xs font-sans text-slate-300">
              <div className="flex items-center gap-2 font-medium text-white text-sm">
                <Calendar className="w-4 h-4 text-[#B09C4B] shrink-0" />
                <span>{item.formattedDate}</span>
              </div>
              <div className="flex items-center gap-2 pl-6 text-xs text-slate-300">
                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{item.formattedTimeRange}</span>
                <span className="font-semibold text-[#B09C4B] uppercase tracking-wide">({item.timezone})</span>
              </div>
            </div>

            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white tracking-tight leading-snug group-hover:text-[#B09C4B] transition-colors">
              <Link href={`/events/${item.slug}`}>
                {item.title}
              </Link>
            </h2>

            {item.locationName && (
              <div className="flex items-start gap-2 text-xs font-sans text-slate-300">
                <MapPin className="w-3.5 h-3.5 text-[#B09C4B] shrink-0 mt-0.5" />
                <span>{item.locationName}</span>
              </div>
            )}

            <p className="font-sans text-sm text-slate-300 leading-relaxed line-clamp-3">
              {item.summary}
            </p>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
            <Link
              href={`/events/${item.slug}`}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-white text-[#081D2E] hover:bg-[#B09C4B] hover:text-white transition-all duration-300 shadow-md shrink-0 cursor-pointer"
            >
              Convening Details
              <ArrowUpRight className="w-4 h-4" />
            </Link>

            {regState.canRegister && regState.href ? (
              regState.isInternalForm ? (
                <Link
                  href={regState.href}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#B09C4B] text-[#081D2E] hover:bg-white hover:text-[#081D2E] transition-all duration-300 shadow-md shrink-0 cursor-pointer"
                >
                  Register Now →
                </Link>
              ) : (
                <a
                  href={regState.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#B09C4B] text-[#081D2E] hover:bg-white hover:text-[#081D2E] transition-all duration-300 shadow-md shrink-0 cursor-pointer"
                >
                  Register Now ↗
                </a>
              )
            ) : regState.closedReason ? (
              <span className="inline-flex items-center px-4 py-2 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-white/10 text-slate-300 border border-white/15">
                {regState.closedReason}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

