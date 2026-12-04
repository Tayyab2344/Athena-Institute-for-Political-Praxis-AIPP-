import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Sparkles, Calendar, Layers } from "lucide-react";

export interface ProgramCardItem {
  id: string;
  title: string;
  slug: string;
  subtitle?: string | null;
  description: string;
  category: string;
  featured?: boolean;
  orderIndex?: number;
  publishedEventCount?: number;
  coverImageAsset?: {
    secureUrl: string;
    originalFilename?: string;
  } | null;
}

export default function ProgramCard({ item }: { item: ProgramCardItem }) {
  return (
    <article className="group flex flex-col bg-white border border-[#D9DEE2] rounded-2xl overflow-hidden hover:border-[#B09C4B]/50 transition-all duration-300 hover:shadow-lg">
      <Link
        href={`/programs/${item.slug}`}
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
            <div className="w-12 h-12 rounded-full border border-[#B09C4B]/40 flex items-center justify-center mb-2 bg-white/70 shadow-2xs">
              <span className="font-serif text-lg font-bold text-[#0D2C49]">AIPP</span>
            </div>
            <span className="text-[11px] font-sans font-semibold uppercase tracking-widest text-[#64717C]">
              {item.category}
            </span>
          </div>
        )}

        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          <span className="px-2.5 py-1 rounded-full text-[10px] font-sans font-semibold uppercase tracking-wider bg-white/95 text-[#0D2C49] border border-white/40 shadow-xs backdrop-blur-xs">
            {item.category}
          </span>
          {item.featured && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-sans font-semibold uppercase tracking-wider bg-[#081D2E] text-[#B09C4B] shadow-xs">
              <Sparkles className="w-2.5 h-2.5" /> Featured
            </span>
          )}
        </div>
      </Link>

      <div className="flex-1 p-6 flex flex-col justify-between space-y-4">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-sans text-[#64717C]">
            {item.publishedEventCount !== undefined && item.publishedEventCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-[#0D2C49] font-medium bg-[#0D2C49]/5 px-2.5 py-0.5 rounded-full">
                <Calendar className="w-3 h-3 text-[#B09C4B]" />
                {item.publishedEventCount} {item.publishedEventCount === 1 ? "Convening" : "Convenings"}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">
                <Layers className="w-3 h-3" />
                Strategic Track
              </span>
            )}
          </div>

          <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#081D2E] group-hover:text-[#0D2C49] tracking-tight leading-snug transition-colors line-clamp-2">
            <Link href={`/programs/${item.slug}`}>
              {item.title}
            </Link>
          </h2>

          {item.subtitle && (
            <p className="font-sans text-xs font-medium text-[#B09C4B] uppercase tracking-wider line-clamp-1">
              {item.subtitle}
            </p>
          )}

          <p className="font-sans text-sm text-[#64717C] leading-relaxed line-clamp-3">
            {item.description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}
          </p>
        </div>

        <div className="pt-4 border-t border-[#D9DEE2]/70 flex items-center justify-between">
          <Link
            href={`/programs/${item.slug}`}
            className="inline-flex items-center gap-1.5 text-xs font-sans font-semibold text-[#0D2C49] group-hover:text-[#B09C4B] transition-colors"
          >
            Explore Program Initiative
            <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}

