"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import Container from "@/components/ui/Container";
import { ScrollReveal } from "@/components/ui/ScrollReveal";
import { buttonStyles } from "@/components/ui/Button";
import DiplomaticConstellation from "@/components/ui/DiplomaticConstellation";

interface AboutCtaSectionProps {
  onOpenContact: () => void;
}

export default function AboutCtaSection({ onOpenContact }: AboutCtaSectionProps) {
  return (
    <section
      className="relative w-full bg-gradient-to-br from-[#0D2C49] to-[#081D2E] text-white py-16 sm:py-20 lg:py-24 overflow-hidden"
      aria-label="Explore What We Offer CTA"
    >
      <div
        aria-hidden="true"
        className="aipp-meridian-grid-dark pointer-events-none absolute inset-0 opacity-50"
      />
      <DiplomaticConstellation
        variant="dark"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] opacity-30"
      />

      <Container wide className="relative z-10">
        <ScrollReveal variant="fade-up" className="max-w-3xl mx-auto text-center space-y-5 sm:space-y-6">

          {/* Institutional Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/20 bg-white/5 text-xs uppercase tracking-widest text-[#B09C4B] font-semibold backdrop-blur-xs">
            Institutional Programs
          </div>

          {/* Heading */}
          <h2
            className="text-3xl sm:text-4xl lg:text-[3rem] font-normal leading-[1.12] tracking-tight text-white text-balance"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            Discover the three pillars of AIPP&apos;s work.
          </h2>

          {/* Description */}
          <p
            className="text-base sm:text-lg leading-relaxed text-white/80 font-normal max-w-2xl mx-auto"
            style={{ fontFamily: "var(--font-sans)" }}
          >
            From empirical research and policy audits to immersive diplomatic simulation labs and strategic advocacy, explore how AIPP elevates women in statecraft.
          </p>

          {/* Unified Action CTAs */}
          <div className="pt-3 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/what-we-offer"
              className={buttonStyles({ variant: "gold", size: "lg" })}
              style={{ fontFamily: "var(--font-sans)" }}
            >
              <span>Explore What We Offer</span>
              <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>

            <button
              type="button"
              onClick={onOpenContact}
              className={buttonStyles({ variant: "outlineLight", size: "lg" })}
              style={{ fontFamily: "var(--font-sans)" }}
            >
              <span>Connect With Our Team</span>
            </button>
          </div>

        </ScrollReveal>
      </Container>
    </section>
  );
}
