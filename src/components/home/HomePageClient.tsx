"use client";

import { useState } from "react";
import Navbar from "@/components/layout/Navbar";
import HeroSection from "@/components/home/HeroSection";
import AboutSection from "@/components/home/AboutSection";
import OfferSection from "@/components/home/OfferSection";
import FeaturedProgramsSection from "@/components/home/FeaturedProgramsSection";
import ResearchPerspectivesSection from "@/components/home/ResearchPerspectivesSection";
import ClosingCtaSection from "@/components/home/ClosingCtaSection";
import Footer from "@/components/layout/Footer";
import ContactModal from "@/components/ui/ContactModal";
import type { ProgramCardItem } from "@/components/programs/ProgramCard";

interface HomePageClientProps {
  featuredPrograms?: ProgramCardItem[];
}

export default function HomePageClient({ featuredPrograms = [] }: HomePageClientProps) {
  const [isContactOpen, setIsContactOpen] = useState(false);
  const [contactPathway, setContactPathway] = useState("General Inquiry");

  const handleOpenContact = (pathway?: string) => {
    if (pathway) {
      setContactPathway(pathway);
    } else {
      setContactPathway("General Inquiry");
    }
    setIsContactOpen(true);
  };

  return (
    <main className="min-h-screen bg-white text-[#081D2E] flex flex-col font-sans selection:bg-[#0D2C49] selection:text-white">
      <Navbar onOpenContact={() => handleOpenContact("General Inquiry")} />
      <HeroSection />
      <AboutSection />
      <OfferSection />
      <FeaturedProgramsSection programs={featuredPrograms} />
      <ResearchPerspectivesSection />
      <ClosingCtaSection onOpenContact={handleOpenContact} />
      <Footer onOpenContact={handleOpenContact} />
      <ContactModal
        isOpen={isContactOpen}
        onClose={() => setIsContactOpen(false)}
        defaultPathway={contactPathway}
      />
    </main>
  );
}

