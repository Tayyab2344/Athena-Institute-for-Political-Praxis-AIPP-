"use client";

import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import Container from "@/components/ui/Container";
import { buttonStyles } from "@/components/ui/Button";
import DiplomaticConstellation from "@/components/ui/DiplomaticConstellation";

interface ResearchEndingProps {
  onOpenContact?: () => void;
}

export default function ResearchEnding({ onOpenContact }: ResearchEndingProps) {
  return (
    <section
      className="py-16 sm:py-24 bg-gradient-to-br from-[#0D2C49] to-[#081D2E] text-white relative overflow-hidden"
      aria-label="Research Conclusion"
    >
      <div
        aria-hidden="true"
        className="aipp-meridian-grid-dark pointer-events-none absolute inset-0 opacity-45"
      />
      <DiplomaticConstellation
        variant="dark"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[540px] h-[540px] opacity-30"
      />

      {/* Visual composition: Large research document fading into dark navy background */}
      <div className="absolute inset-0 flex items-center justify-center opacity-10 pointer-events-none select-none">
        <div className="w-[850px] h-[500px] border border-white/40 p-12 bg-white/5 backdrop-blur-sm transform rotate-[-2deg] rounded-xl">
          <div className="border-b border-white/30 pb-4 mb-6 flex justify-between">
            <span className="font-mono text-xs text-white">AIPP DOCTRINAL DISPATCH // FINAL RECORD</span>
            <span className="font-mono text-xs text-[var(--hero-gold)]">CLASSIFIED &rarr; OPEN</span>
          </div>
          <div className="space-y-4">
            <div className="h-4 bg-white/20 rounded w-3/4" />
            <div className="h-4 bg-white/10 rounded w-full" />
            <div className="h-4 bg-white/15 rounded w-5/6" />
            <div className="h-4 bg-white/10 rounded w-2/3" />
          </div>
        </div>
      </div>

      <Container className="relative z-10">
        <div className="max-w-3xl mx-auto text-center">
          <div className="w-12 h-12 mx-auto rounded-full bg-[var(--hero-gold)]/20 border border-[var(--hero-gold)]/40 flex items-center justify-center text-[var(--hero-gold)] mb-6">
            <BookOpen className="h-5 w-5" />
          </div>

          <h2 className="font-serif text-3xl sm:text-5xl font-normal leading-tight text-white">
            Turn complex questions into useful knowledge.
          </h2>

          <p className="mt-6 text-sm sm:text-base text-slate-300 font-sans font-light max-w-xl mx-auto leading-relaxed">
            Whether you represent a foreign ministry seeking empirical treaty backing, an academic institute, or an emerging diplomat formulating doctrine, AIPP welcomes institutional collaboration.
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/research"
              className={buttonStyles({ variant: "gold", size: "lg" })}
            >
              <span>Explore Research Archive</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>

            <button
              type="button"
              onClick={onOpenContact}
              className={buttonStyles({ variant: "outlineLight", size: "lg" })}
            >
              <span>Connect With AIPP</span>
            </button>
          </div>
        </div>
      </Container>
    </section>
  );
}
