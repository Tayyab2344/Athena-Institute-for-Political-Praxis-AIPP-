import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Calendar, Clock, Sparkles, User } from "lucide-react";
import { PerspectiveCardItem } from "./PerspectiveCard";

const TYPE_CONFIG = {
  COMMENTARY: "Commentary",
  POLICY_BRIEF: "Policy Brief",
  EXPERT_PERSPECTIVE: "Expert Perspective",
  INSTITUTIONAL_STATEMENT: "Institutional Statement",
  BLOG_POST: "Dispatches"
};

function formatDate(dateInput?: Date | string | null): string {
  if (!dateInput) return "";
  try {
    const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    return d.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric"
    });
  } catch {
    return "";
  }
}

export default function PerspectiveFeatured({ item }: { item: PerspectiveCardItem }) {
  const typeLabel = TYPE_CONFIG[item.type] || item.type;
  const formattedDate = formatDate(item.publishedAt);

  return (
    <section className="relative bg-[#081D2E] text-white rounded-2xl overflow-hidden shadow-xl border border-white/10">
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[460px]">
        <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-between space-y-6 z-10">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#B09C4B]/20 border border-[#B09C4B]/40 text-[#B09C4B] rounded-full text-xs font-sans font-medium uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" /> Featured Analysis
              </span>
              <span className="px-2.5 py-1 bg-white/10 text-slate-200 rounded-full text-xs font-sans font-medium uppercase tracking-wider">
                {typeLabel}
              </span>
            </div>

            <h2 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-semibold text-white leading-tight">
              <Link href={`/perspectives/${item.slug}`} className="hover:text-slate-200 transition-colors">
                {item.title}
              </Link>
            </h2>

            <p className="font-sans text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
              {item.excerpt}
            </p>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {item.author ? (
                <>
                  {item.author.photoUrl ? (
                    <div className="relative w-10 h-10 rounded-full overflow-hidden border border-[#B09C4B]/40 shrink-0">
                      <Image
                        src={item.author.photoUrl}
                        alt={item.author.name}
                        fill
                        sizes="40px"
                        className="object-cover"
                      />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[#0D2C49] border border-[#B09C4B]/40 text-[#B09C4B] flex items-center justify-center font-bold text-sm shrink-0">
                      {item.author.name.charAt(0)}
                    </div>
                  )}
                  <div className="leading-tight">
                    <span className="font-sans text-sm font-medium text-white block">
                      {item.author.name}
                    </span>
                    <span className="font-sans text-xs text-slate-400 block">
                      {item.author.position || item.author.affiliation || "AIPP Fellow"}
                    </span>
                  </div>
                </>
              ) : item.institutionalByline ? (
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4 text-[#B09C4B]" />
                  <span className="font-sans text-xs text-slate-300 italic">
                    {item.institutionalByline}
                  </span>
                </div>
              ) : (
                <span className="font-sans text-xs text-slate-300">
                  Athena Institute for Political Praxis
                </span>
              )}
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-center gap-3 text-xs font-sans text-slate-400">
                {formattedDate && (
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#B09C4B]" />
                    {formattedDate}
                  </span>
                )}
                {item.readingTimeMinutes && (
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#B09C4B]" />
                    {item.readingTimeMinutes} min
                  </span>
                )}
              </div>

              <Link
                href={`/perspectives/${item.slug}`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#B09C4B] text-[#081D2E] font-sans text-xs sm:text-sm font-semibold hover:bg-white transition-colors shrink-0 shadow-md"
              >
                Read Analysis <ArrowUpRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[280px] lg:min-h-full bg-[#0D2C49]">
          {item.coverImageAsset?.secureUrl ? (
            <Image
              src={item.coverImageAsset.secureUrl}
              alt={item.title}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 42vw"
              className="object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-[#0D2C49] via-[#081D2E] to-[#04101A] text-slate-300">
              <div className="w-20 h-20 rounded-full border border-[#B09C4B]/40 flex items-center justify-center mb-4 bg-white/5">
                <span className="font-serif text-3xl font-bold text-[#B09C4B]">AIPP</span>
              </div>
              <span className="text-xs font-sans tracking-widest uppercase text-slate-400">
                Lead Perspective
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#081D2E]/80 via-transparent to-transparent lg:hidden" />
        </div>
      </div>
    </section>
  );
}

