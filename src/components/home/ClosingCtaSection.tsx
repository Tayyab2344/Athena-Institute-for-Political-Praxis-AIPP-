"use client";

import { ArrowUpRight } from "lucide-react";
import Container from "@/components/ui/Container";
import { ScrollReveal } from "@/components/ui/ScrollReveal";
import { buttonStyles } from "@/components/ui/Button";
import DiplomaticConstellation from "@/components/ui/DiplomaticConstellation";

/* ─────────────────────────────────────────────────────────────
   Section 6: Closing CTA
   - Atmospheric diplomatic canvas with subtle meridian constellation
   - Unified gold pill CTA opening ContactModal
   ───────────────────────────────────────────────────────────── */

interface ClosingCtaSectionProps {
  onOpenContact: (pathway?: string) => void;
}

export default function ClosingCtaSection({ onOpenContact }: ClosingCtaSectionProps) {
  return (
    <section
      id="contact"
      className="relative w-full bg-gradient-to-br from-[#0D2C49] via-[#0B253E] to-[#081D2E] text-white py-20 sm:py-28 lg:py-32 overflow-hidden"
      aria-label="Engage With AIPP"
    >
      {/* Anchor target for #get-involved */}
      <div id="get-involved" className="scroll-mt-28" />

      <div
        aria-hidden="true"
        className="aipp-meridian-grid-dark pointer-events-none absolute inset-0 opacity-60"
      />
      <DiplomaticConstellation
        variant="dark"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] opacity-35"
      />

      <Container wide className="relative z-10">
        <ScrollReveal variant="fade-up" className="max-w-3xl mx-auto text-center space-y-6 sm:space-y-8">
          
          {/* Subtle Institutional Marker */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/20 bg-white/5 text-xs uppercase tracking-widest text-[#B09C4B] font-semibold backdrop-blur-xs">
            Institutional Engagement
          </div>

          {/* Impactful Heading */}
          <h2
            className="text-3xl sm:text-4xl lg:text-[3.25rem] font-normal leading-[1.12] tracking-tight text-white text-balance"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            Advance the future of international statecraft.
          </h2>

          {/* Short Description */}
          <p
            className="text-lg sm:text-xl leading-relaxed text-white/80 font-normal max-w-2xl mx-auto"
            style={{ fontFamily: "var(--font-sans)" }}
          >
            Partner with AIPP to support groundbreaking policy research, participate in executive diplomatic simulations, or collaborate on multilateral peace initiatives.
          </p>

          {/* Unified CTA Action */}
          <div className="pt-4 flex flex-wrap items-center justify-center gap-4 sm:gap-6">
            <button
              type="button"
              onClick={() => onOpenContact("General Inquiry")}
              className={buttonStyles({ variant: "gold", size: "lg" })}
              style={{ fontFamily: "var(--font-sans)" }}
            >
              <span>Connect With AIPP</span>
              <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </button>
          </div>

        </ScrollReveal>
      </Container>
    </section>
  );
}

