import Image from "next/image";
import Link from "next/link";
import { User, ShieldCheck } from "lucide-react";

interface PerspectiveAuthorCardProps {
  author?: {
    id: string;
    name: string;
    slug: string;
    biography?: string | null;
    affiliation?: string | null;
    position?: string | null;
    photoUrl?: string | null;
  } | null;
  institutionalByline?: string | null;
}

export default function PerspectiveAuthorCard({
  author,
  institutionalByline
}: PerspectiveAuthorCardProps) {
  if (author) {
    return (
      <aside className="bg-[#F7F7F7] border border-[#D9DEE2] rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row items-start gap-5">
        {author.photoUrl ? (
          <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-[#B09C4B]/40 shrink-0">
            <Image
              src={author.photoUrl}
              alt={author.name}
              fill
              sizes="80px"
              className="object-cover"
            />
          </div>
        ) : (
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#0D2C49] text-[#B09C4B] flex items-center justify-center font-serif text-2xl font-bold shrink-0 border border-[#B09C4B]/40">
            {author.name.charAt(0)}
          </div>
        )}

        <div className="space-y-2 flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-serif text-xl font-semibold text-[#081D2E]">
              {author.name}
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-medium uppercase tracking-wider bg-[#0D2C49]/5 text-[#0D2C49] border border-[#0D2C49]/10">
              Fellow / Author
            </span>
          </div>

          {(author.position || author.affiliation) && (
            <p className="font-sans text-xs text-[#B09C4B] font-medium">
              {[author.position, author.affiliation].filter(Boolean).join(" · ")}
            </p>
          )}

          {author.biography && (
            <p className="font-sans text-xs sm:text-sm text-[#64717C] leading-relaxed">
              {author.biography}
            </p>
          )}

          <div className="pt-2">
            <Link
              href={`/research?author=${encodeURIComponent(author.slug || author.id)}`}
              className="text-xs font-sans text-[#0D2C49] font-medium hover:underline inline-flex items-center gap-1"
            >
              View scholar research & publications &rarr;
            </Link>
          </div>
        </div>
      </aside>
    );
  }

  if (institutionalByline) {
    return (
      <aside className="bg-[#081D2E] text-white border border-white/10 rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row items-start gap-5">
        <div className="w-16 h-16 rounded-full bg-[#0D2C49] border border-[#B09C4B]/40 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-8 h-8 text-[#B09C4B]" />
        </div>

        <div className="space-y-2 flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-serif text-xl font-semibold text-white">
              {institutionalByline}
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-sans font-medium uppercase tracking-wider bg-white/10 text-[#B09C4B]">
              Official Policy Position
            </span>
          </div>

          <p className="font-sans text-xs sm:text-sm text-slate-300 leading-relaxed">
            This analysis represents the collective policy evaluation, diplomatic findings, or formal institutional statement of the Athena Institute for Political Praxis.
          </p>
        </div>
      </aside>
    );
  }

  return null;
}

