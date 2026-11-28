import Link from "next/link";
import Image from "next/image";
import { Clock, Calendar, User, ArrowUpRight, Sparkles } from "lucide-react";
import { PerspectiveType } from "@prisma/client";

export interface PerspectiveCardItem {
  id: string;
  title: string;
  slug: string;
  type: PerspectiveType;
  excerpt: string;
  readingTimeMinutes?: number | null;
  featured?: boolean;
  publishedAt?: Date | string | null;
  institutionalByline?: string | null;
  author?: {
    id: string;
    name: string;
    slug: string;
    position?: string | null;
    affiliation?: string | null;
    photoUrl?: string | null;
  } | null;
  coverImageAsset?: {
    secureUrl: string;
    originalFilename: string;
  } | null;
  tags?: {
    id: string;
    name: string;
    slug: string;
  }[];
}

const TYPE_CONFIG: Record<PerspectiveType, { label: string; badgeClass: string }> = {
  COMMENTARY: {
    label: "Commentary",
    badgeClass: "bg-[#0D2C49]/5 text-[#0D2C49] border-[#0D2C49]/15"
  },
  POLICY_BRIEF: {
    label: "Policy Brief",
    badgeClass: "bg-[#B09C4B]/10 text-[#081D2E] border-[#B09C4B]/30"
  },
  EXPERT_PERSPECTIVE: {
    label: "Expert Perspective",
    badgeClass: "bg-[#081D2E]/5 text-[#081D2E] border-[#081D2E]/15"
  },
  INSTITUTIONAL_STATEMENT: {
    label: "Institutional Statement",
    badgeClass: "bg-[#0D2C49] text-white border-[#0D2C49]"
  },
  BLOG_POST: {
    label: "Dispatches",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200"
  }
};

function formatDate(dateInput?: Date | string | null): string {
  if (!dateInput) return "";
  try {
    const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  } catch {
    return "";
  }
}

export default function PerspectiveCard({ item }: { item: PerspectiveCardItem }) {
  const typeInfo = TYPE_CONFIG[item.type] || {
    label: item.type,
    badgeClass: "bg-gray-100 text-gray-800 border-gray-200"
  };

  const formattedDate = formatDate(item.publishedAt);

  return (
    <article className="group flex flex-col bg-white border border-[#D9DEE2] rounded-xl overflow-hidden hover:border-[#B09C4B]/50 transition-all duration-300 hover:shadow-md">
      <Link
        href={`/perspectives/${item.slug}`}
        className="relative aspect-16/10 w-full overflow-hidden bg-[#081D2E]/5 block"
      >
        {item.coverImageAsset?.secureUrl ? (
          <Image
            src={item.coverImageAsset.secureUrl}
            alt={item.title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-103"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-radial from-[#0D2C49]/5 via-[#081D2E]/10 to-[#081D2E]/20 text-[#0D2C49]">
            <div className="w-12 h-12 rounded-full border border-[#B09C4B]/40 flex items-center justify-center mb-2 bg-white/60">
              <span className="font-serif text-lg font-bold text-[#0D2C49]">AIPP</span>
            </div>
            <span className="text-[11px] font-sans font-medium uppercase tracking-widest text-[#64717C]">
              {typeInfo.label}
            </span>
          </div>
        )}

        <div className="absolute top-3 left-3 flex items-center gap-1.5 z-10">
          <span
            className={`px-2.5 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider rounded-md border backdrop-blur-xs ${typeInfo.badgeClass}`}
          >
            {typeInfo.label}
          </span>
          {item.featured && (
            <span
              className="p-1 bg-[#B09C4B] text-[#081D2E] rounded-md shadow-xs"
              title="Featured Editorial"
            >
              <Sparkles className="w-3 h-3 fill-current" />
            </span>
          )}
        </div>
      </Link>

      <div className="flex-1 flex flex-col p-5 sm:p-6 justify-between space-y-4">
        <div className="space-y-2.5">
          <div className="flex items-center gap-3 text-xs font-sans text-[#64717C]">
            {formattedDate && (
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[#B09C4B]" />
                {formattedDate}
              </span>
            )}
            {item.readingTimeMinutes && (
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#B09C4B]" />
                {item.readingTimeMinutes} min read
              </span>
            )}
          </div>

          <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#081D2E] leading-snug group-hover:text-[#0D2C49] transition-colors">
            <Link href={`/perspectives/${item.slug}`} className="hover:underline">
              {item.title}
            </Link>
          </h3>

          <p className="font-sans text-sm text-[#64717C] leading-relaxed line-clamp-3">
            {item.excerpt}
          </p>
        </div>

        <div className="pt-4 border-t border-[#D9DEE2]/60 flex items-center justify-between gap-3 text-xs font-sans">
          <div className="flex items-center gap-2 min-w-0">
            {item.author ? (
              <>
                {item.author.photoUrl ? (
                  <div className="relative w-7 h-7 rounded-full overflow-hidden shrink-0 border border-[#D9DEE2]">
                    <Image
                      src={item.author.photoUrl}
                      alt={item.author.name}
                      fill
                      sizes="28px"
                      className="object-cover"
                    />
                  </div>
                ) : (
                  <div className="w-7 h-7 rounded-full bg-[#0D2C49]/10 text-[#0D2C49] flex items-center justify-center font-bold text-xs shrink-0">
                    {item.author.name.charAt(0)}
                  </div>
                )}
                <div className="truncate">
                  <span className="font-medium text-[#081D2E] truncate block">
                    {item.author.name}
                  </span>
                  {item.author.affiliation && (
                    <span className="text-[10px] text-[#64717C] truncate block">
                      {item.author.affiliation}
                    </span>
                  )}
                </div>
              </>
            ) : item.institutionalByline ? (
              <div className="flex items-center gap-1.5 text-[#0D2C49] font-medium truncate">
                <User className="w-3.5 h-3.5 text-[#B09C4B] shrink-0" />
                <span className="truncate italic text-[11px]">{item.institutionalByline}</span>
              </div>
            ) : (
              <span className="text-[#64717C] text-xs">Athena Institute</span>
            )}
          </div>

          <Link
            href={`/perspectives/${item.slug}`}
            className="shrink-0 p-1.5 rounded-full text-[#081D2E] group-hover:text-[#0D2C49] group-hover:bg-[#0D2C49]/5 transition-colors"
            aria-label={`Read ${item.title}`}
          >
            <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </article>
  );
}

