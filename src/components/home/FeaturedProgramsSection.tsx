"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import Container from "@/components/ui/Container";
import { ScrollReveal } from "@/components/ui/ScrollReveal";
import { buttonStyles } from "@/components/ui/Button";
import ProgramCard, { type ProgramCardItem } from "@/components/programs/ProgramCard";
import ProgramFeatured from "@/components/programs/ProgramFeatured";

interface FeaturedProgramsSectionProps {
  programs: ProgramCardItem[];
}

export default function FeaturedProgramsSection({
  programs,
}: FeaturedProgramsSectionProps) {
  if (!programs || programs.length === 0) {
    return null;
  }

  return (
    <section
      className="relative w-full bg-white text-[#081D2E] py-20 sm:py-28 border-b border-[#D9DEE2]/80 overflow-hidden"
      aria-label="Featured Strategic Programs"
    >
      <Container wide>
        <ScrollReveal
          variant="fade-up"
          className="flex flex-col md:flex-row md:items-end justify-between mb-12 sm:mb-16 gap-6"
        >
          <div className="max-w-2xl">
            <div className="flex items-center gap-3 mb-4">
              <span className="h-px w-6 bg-[#B09C4B]" />
              <span
                className="text-xs sm:text-[0.8125rem] font-semibold uppercase tracking-[0.14em] text-[#0D2C49]"
                style={{ fontFamily: "var(--font-sans)" }}
              >
                Flagship Initiatives
              </span>
            </div>

            <h2
              className="text-3xl sm:text-4xl lg:text-[3rem] font-normal leading-[1.12] tracking-tight text-[#0D2C49]"
              style={{ fontFamily: "var(--font-serif)" }}
            >
              Featured programs &amp; diplomatic cohorts.
            </h2>
          </div>

          <div className="shrink-0">
            <Link
              href="/programs"
              className={buttonStyles({ variant: "outline", size: "md" })}
              style={{ fontFamily: "var(--font-sans)" }}
            >
              <span>Explore All Programs</span>
              <ArrowUpRight className="h-4 w-4 text-[#B09C4B] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white" />
            </Link>
          </div>
        </ScrollReveal>

        {programs.length === 1 ? (
          <ScrollReveal variant="fade-up" delay={60}>
            <ProgramFeatured item={programs[0]} />
          </ScrollReveal>
        ) : (
          <div
            className={`grid grid-cols-1 gap-8 ${
              programs.length === 2
                ? "md:grid-cols-2"
                : "md:grid-cols-2 lg:grid-cols-3"
            }`}
          >
            {programs.map((program) => (
              <ProgramCard key={program.id} item={program} />
            ))}
          </div>
        )}
      </Container>
    </section>
  );
}

