import type { Metadata } from "next";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Container from "@/components/ui/Container";
import ContactHero from "@/components/contact/ContactHero";
import ContactInfo from "@/components/contact/ContactInfo";
import ContactForm from "@/components/contact/ContactForm";
import ContactClosing from "@/components/contact/ContactClosing";
import { ScrollReveal } from "@/components/ui/ScrollReveal";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildWebPageSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";

export const metadata: Metadata = constructMetadata({
  title: "Contact Us",
  description: "Connect with the Athena Institute for Political Praxis (AIPP). Inquire about diplomatic crisis simulations, research submissions, fellowships, and institutional partnerships.",
  path: "/contact"
});

export default function ContactPage() {
  const contactPageSchema = buildWebPageSchema({
    title: "Contact Us",
    description: "Connect with the Athena Institute for Political Praxis (AIPP). Inquire about diplomatic crisis simulations, research submissions, fellowships, and institutional partnerships.",
    path: "/contact",
    pageType: "ContactPage"
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Contact", item: "/contact" }
  ]);

  return (
    <main className="min-h-screen bg-white text-[#081D2E] flex flex-col font-sans selection:bg-[#0D2C49] selection:text-white">
      <JsonLd schema={[contactPageSchema, breadcrumbSchema]} />

      <Navbar />

      <ContactHero />

      <section className="py-16 sm:py-20 lg:py-24 bg-white relative">
        <div
          aria-hidden="true"
          className="aipp-meridian-grid pointer-events-none absolute inset-0 opacity-40"
        />
        <Container wide className="relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
            <ScrollReveal variant="fade-up" className="lg:col-span-5 lg:sticky lg:top-28">
              <ContactInfo />
            </ScrollReveal>

            <ScrollReveal variant="fade-up" delay={100} className="lg:col-span-7">
              <ContactForm />
            </ScrollReveal>
          </div>
        </Container>
      </section>

      <ContactClosing />

      <Footer />
    </main>
  );
}
