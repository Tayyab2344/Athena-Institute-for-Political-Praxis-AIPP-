import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Sparkles, Calendar, Layers, ShieldCheck } from "lucide-react";
import { ProgramCardItem } from "./ProgramCard";

export default function ProgramFeatured({ item }: { item: ProgramCardItem }) {
  return (
    <article className="group relative bg-[#081D2E] text-white rounded-3xl overflow-hidden border border-[#B09C4B]/30 shadow-xl transition-all duration-300">
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-[420px]">
        <div className="lg:col-span-7 relative min-h-[280px] lg:min-h-full overflow-hidden bg-[#0D2C49]">
          {item.coverImageAsset?.secureUrl ? (
            <Image
              src={item.coverImageAsset.secureUrl}
              alt={item.title}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 58vw"
              className="object-cover transition-transform duration-700 group-hover:scale-103"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-radial from-[#0D2C49] via-[#081D2E] to-[#040E17] text-white">
              <div className="w-16 h-16 rounded-full border border-[#B09C4B]/50 flex items-center justify-center mb-3 bg-white/10 backdrop-blur-xs">
                <span className="font-serif text-2xl font-bold text-[#B09C4B]">AIPP</span>
              </div>
              <span className="text-xs font-sans font-semibold uppercase tracking-[0.2em] text-[#B09C4B]">
                {item.category}
              </span>
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-[#081D2E] via-transparent to-transparent lg:hidden" />
        </div>

        <div className="lg:col-span-5 p-8 sm:p-10 lg:p-12 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#B09C4B]/20 text-[#B09C4B] border border-[#B09C4B]/40">
                <Sparkles className="w-3 h-3 text-[#B09C4B]" /> Flagship Initiative
              </span>
              <span className="px-3 py-1 rounded-full text-xs font-sans font-medium uppercase tracking-wider bg-white/10 text-slate-300 border border-white/10">
                {item.category}
              </span>
            </div>

            <h2 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-semibold text-white tracking-tight leading-snug group-hover:text-[#B09C4B] transition-colors">
              <Link href={`/programs/${item.slug}`}>
                {item.title}
              </Link>
            </h2>

            {item.subtitle && (
              <p className="font-sans text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#B09C4B]">
                {item.subtitle}
              </p>
            )}

            <p className="font-sans text-sm sm:text-base text-slate-300 leading-relaxed line-clamp-4">
              {item.description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}
            </p>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-sans text-slate-400">
              {item.publishedEventCount !== undefined && item.publishedEventCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-white bg-white/10 px-3 py-1 rounded-full">
                  <Calendar className="w-3.5 h-3.5 text-[#B09C4B]" />
                  {item.publishedEventCount} {item.publishedEventCount === 1 ? "Convening Scheduled" : "Convenings Scheduled"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-slate-300 bg-white/10 px-3 py-1 rounded-full">
                  <Layers className="w-3.5 h-3.5 text-[#B09C4B]" />
                  Strategic Track
                </span>
              )}
            </div>

            <Link
              href={`/programs/${item.slug}`}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#B09C4B] text-[#081D2E] hover:bg-white hover:text-[#081D2E] transition-all duration-300 shadow-md group-hover:shadow-lg shrink-0 cursor-pointer"
            >
              Explore Program
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

