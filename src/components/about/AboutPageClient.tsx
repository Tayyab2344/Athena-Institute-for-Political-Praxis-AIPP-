"use client";

import { useState } from "react";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import ContactModal from "@/components/ui/ContactModal";
import AboutHero from "@/components/about/AboutHero";
import WhoWeAreSection from "@/components/about/WhoWeAreSection";
import MissionVisionSection from "@/components/about/MissionVisionSection";
import ApproachSection from "@/components/about/ApproachSection";
import AboutCtaSection from "@/components/about/AboutCtaSection";
import {
  AboutHeroContent,
  WhoWeAreContent,
  MissionVisionContent,
  ApproachContent
} from "@/lib/siteContent/types";

interface AboutPageClientProps {
  heroContent?: AboutHeroContent | null;
  whoWeAreContent?: WhoWeAreContent | null;
  missionVisionContent?: MissionVisionContent | null;
  approachContent?: ApproachContent | null;
  isPreview?: boolean;
}

export default function AboutPageClient({
  heroContent,
  whoWeAreContent,
  missionVisionContent,
  approachContent,
  isPreview = false
}: AboutPageClientProps) {
  const [isContactOpen, setIsContactOpen] = useState(false);

  return (
    <main className="min-h-screen bg-white text-[#081D2E] flex flex-col font-sans selection:bg-[#0D2C49] selection:text-white">
      {isPreview && (
        <div className="bg-[#B09C4B] text-[#081D2E] px-4 py-2.5 text-center text-sm font-semibold tracking-wide flex items-center justify-center gap-2 sticky top-0 z-50 shadow-md">
          <span>CMS Draft Preview Mode — You are viewing unpublished draft content.</span>
          <Link href="/admin/content" className="underline font-bold hover:text-white transition-colors ml-2">
            Back to Content CMS
          </Link>
        </div>
      )}

      <Navbar onOpenContact={() => setIsContactOpen(true)} />

      <AboutHero content={heroContent || undefined} />

      <WhoWeAreSection content={whoWeAreContent || undefined} />

      <MissionVisionSection content={missionVisionContent || undefined} />

      <ApproachSection content={approachContent || undefined} />

      <AboutCtaSection onOpenContact={() => setIsContactOpen(true)} />

      <Footer onOpenContact={() => setIsContactOpen(true)} />

      <ContactModal
        isOpen={isContactOpen}
        onClose={() => setIsContactOpen(false)}
        defaultPathway="Institutional Collaboration"
      />
    </main>
  );
}

