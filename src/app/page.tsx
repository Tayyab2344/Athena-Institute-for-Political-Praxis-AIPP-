import type { Metadata } from "next";
import HomePageClient from "@/components/home/HomePageClient";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildOrganizationSchema, buildWebSiteSchema } from "@/lib/seo/jsonLd";

export const metadata: Metadata = constructMetadata({
  title: "Women Shaping Global Governance, Diplomacy & Public Policy | AIPP",
  description: "The Athena Institute for Political Praxis connects rigorous policy research, strategic negotiation training, and public advocacy to ensure women hold decisive mandates in global governance.",
  path: "/",
  type: "website"
});

export default function HomePage() {
  const organizationSchema = buildOrganizationSchema();
  const webSiteSchema = buildWebSiteSchema();

  return (
    <>
      <JsonLd schema={[organizationSchema, webSiteSchema]} />
      <HomePageClient />
    </>
  );
}
