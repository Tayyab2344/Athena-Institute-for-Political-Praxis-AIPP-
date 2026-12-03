import type { Metadata } from "next";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildWebPageSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";

export const metadata: Metadata = constructMetadata({
  title: "What We Offer | Diplomatic Pillars",
  description: "AIPP connects empirical policy research, strategic diplomatic simulation, and public advocacy to elevate women leaders in multilateral governance.",
  path: "/what-we-offer"
});

export default function WhatWeOfferLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const webPageSchema = buildWebPageSchema({
    title: "What We Offer",
    description: "AIPP connects empirical policy research, strategic diplomatic simulation, and public advocacy to elevate women leaders in multilateral governance.",
    path: "/what-we-offer"
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "What We Offer", item: "/what-we-offer" }
  ]);

  return (
    <>
      <JsonLd schema={[webPageSchema, breadcrumbSchema]} />
      {children}
    </>
  );
}
