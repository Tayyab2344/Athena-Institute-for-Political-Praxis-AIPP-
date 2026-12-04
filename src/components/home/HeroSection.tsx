"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ArrowDown } from "lucide-react";
import Container from "@/components/ui/Container";
import { buttonStyles } from "@/components/ui/Button";
import DiplomaticConstellation from "@/components/ui/DiplomaticConstellation";

/* ─────────────────────────────────────────────────────────────
   Section 2: Hero
   - Cinematic editorial layout with architectural meridian motion
   - Clear visual hierarchy, unified pill CTAs, glassmorphic portrait caption
   ───────────────────────────────────────────────────────────── */

export default function HeroSection() {
  return (
    <section
      className="relative w-full bg-white text-[#081D2E] pt-28 sm:pt-36 lg:pt-40 pb-20 sm:pb-28 lg:pb-32 overflow-hidden border-b border-[#D9DEE2]/80"
      aria-label="AIPP Introduction Hero"
    >
      {/* Architectural blueprint coordinate grid & soft atmospheric wash */}
      <div
        aria-hidden="true"
        className="aipp-meridian-grid pointer-events-none absolute inset-0 opacity-75"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgba(176,156,75,0.12)_0%,rgba(13,44,73,0.03)_45%,transparent_72%)]"
      />

      <Container wide className="relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">

          {/* Left Column: Typography & Intentional Action (7 cols) */}
          <div className="lg:col-span-7 flex flex-col justify-center">

            {/* Subtle Eyebrow Marker */}
            <div className="hero-animate-eyebrow inline-flex items-center gap-3 mb-6">
              <span className="h-px w-8 bg-[#B09C4B]" />
              <span
                className="text-xs sm:text-[0.8125rem] font-semibold uppercase tracking-[0.16em] text-[#0D2C49]"
                style={{ fontFamily: "var(--font-sans)" }}
              >
                Athena Institute for Political Praxis
              </span>
            </div>

            {/* Powerful Headline: 64-80px Desktop, 42-52px Mobile */}
            <h1
              className="hero-animate-heading text-[2.625rem] sm:text-[3.25rem] md:text-[3.75rem] lg:text-[4.25rem] xl:text-[4.75rem] font-normal leading-[1.05] tracking-tight text-[#0D2C49] text-balance mb-6 sm:mb-8"
              style={{ fontFamily: "var(--font-serif)" }}
            >
              Women shaping the{" "}
              <span className="italic text-[#0D2C49] underline decoration-[#B09C4B]/70 decoration-1 underline-offset-8">
                conversations
              </span>{" "}
              that shape our world.
            </h1>

            {/* Supporting Paragraph */}
            <p
              className="hero-animate-body text-lg sm:text-[1.1875rem] lg:text-[1.25rem] leading-relaxed text-[#243748] font-normal max-w-2xl mb-8 sm:mb-10"
              style={{ fontFamily: "var(--font-sans)" }}
            >
              Advancing empirical research, strategic crisis simulation, and public advocacy to elevate women leaders in multilateral diplomacy and global statecraft.
            </p>

            {/* Dual Unified CTAs */}
            <div className="hero-animate-cta flex flex-wrap items-center gap-4">
              <a
                href="#what-we-offer"
                className={buttonStyles({ variant: "primary", size: "lg" })}
                style={{ fontFamily: "var(--font-sans)" }}
              >
                <span>Explore Our Work</span>
                <ArrowDown className="h-4 w-4 text-[#B09C4B] transition-transform duration-200 group-hover:translate-y-0.5" />
              </a>

              <Link
                href="/about"
                className={buttonStyles({ variant: "outline", size: "lg" })}
                style={{ fontFamily: "var(--font-sans)" }}
              >
                <span>About the Institute</span>
                <ArrowUpRight className="h-4 w-4 text-[#B09C4B] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white" />
              </Link>
            </div>

            {/* Compact Institutional Pillar Telemetry Strip */}
            <div className="hero-animate-cta mt-10 pt-6 border-t border-[#D9DEE2]/80 grid grid-cols-3 gap-4 sm:gap-8 max-w-xl">
              {[
                { idx: "01", label: "Empirical Research" },
                { idx: "02", label: "Crisis Simulations" },
                { idx: "03", label: "Public Advocacy" },
              ].map((pillar) => (
                <div key={pillar.idx} className="space-y-1">
                  <span
                    className="block text-xl sm:text-2xl font-light text-[#B09C4B]"
                    style={{ fontFamily: "var(--font-serif)" }}
                  >
                    {pillar.idx}
                  </span>
                  <span
                    className="block text-xs font-medium text-[#243748]"
                    style={{ fontFamily: "var(--font-sans)" }}
                  >
                    {pillar.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Editorial Photograph + Live Meridian Orbit Graphic (5 cols) */}
          <div className="hero-animate-image lg:col-span-5 relative">
            <DiplomaticConstellation
              variant="light"
              className="absolute -top-16 -right-14 w-[420px] h-[420px] sm:w-[490px] sm:h-[490px] opacity-80"
            />

            <div className="relative mx-auto w-full max-w-md lg:max-w-none z-10">
              <div className="relative overflow-hidden rounded-2xl border border-[#D9DEE2] bg-white/80 p-2.5 shadow-[0_24px_60px_-15px_rgba(13,44,73,0.16)] backdrop-blur-xs">
                <div className="relative aspect-[4/5] sm:aspect-[3/4] lg:aspect-[4/5] w-full overflow-hidden rounded-xl bg-[#0D2C49]">
                  <Image
                    src="/hero-diplomat.jpg"
                    alt="Senior woman diplomat addressing an international policy assembly"
                    fill
                    priority
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 540px"
                    className="object-cover object-top transition-transform duration-700 ease-out hover:scale-105"
                  />
                  {/* Frosted dark obsidian caption overlay */}
                  <div className="absolute inset-x-3 bottom-3 sm:inset-x-4 sm:bottom-4 rounded-xl border border-white/15 bg-[#081D2E]/82 p-4 sm:p-5 backdrop-blur-md">
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#B09C4B] animate-pulse motion-reduce:animate-none" />
                      <p
                        className="text-[0.6875rem] uppercase tracking-[0.18em] text-[#B09C4B] font-semibold"
                        style={{ fontFamily: "var(--font-sans)" }}
                      >
                        Diplomatic Leadership
                      </p>
                    </div>
                    <p
                      className="text-sm sm:text-base text-white/95 font-medium mt-1.5 leading-snug"
                      style={{ fontFamily: "var(--font-serif)" }}
                    >
                      Multilateral accords endure longer when women lead negotiation delegations.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </Container>
    </section>
  );
}

