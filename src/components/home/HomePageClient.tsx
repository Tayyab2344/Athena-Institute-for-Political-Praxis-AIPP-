"use client";

import { useState } from "react";
import Navbar from "@/components/layout/Navbar";
import HeroSection from "@/components/home/HeroSection";
import AboutSection from "@/components/home/AboutSection";
import OfferSection from "@/components/home/OfferSection";
import ResearchPerspectivesSection from "@/components/home/ResearchPerspectivesSection";
import ClosingCtaSection from "@/components/home/ClosingCtaSection";
import Footer from "@/components/layout/Footer";
import ContactModal from "@/components/ui/ContactModal";

export default function HomePageClient() {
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

