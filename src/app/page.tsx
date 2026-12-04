import type { Metadata } from "next";
import HomePageClient from "@/components/home/HomePageClient";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildOrganizationSchema, buildWebSiteSchema } from "@/lib/seo/jsonLd";
import { listPublicPrograms } from "@/lib/programs/service";
import type { ProgramCardItem } from "@/components/programs/ProgramCard";

export const revalidate = 60;

export const metadata: Metadata = constructMetadata({
  title: "Women Shaping Global Governance, Diplomacy & Public Policy | AIPP",
  description: "The Athena Institute for Political Praxis connects rigorous policy research, strategic negotiation training, and public advocacy to ensure women hold decisive mandates in global governance.",
  path: "/",
  type: "website"
});

export default async function HomePage() {
  const organizationSchema = buildOrganizationSchema();
  const webSiteSchema = buildWebSiteSchema();

  let featuredPrograms: ProgramCardItem[] = [];
  try {
    const res = await listPublicPrograms({ page: 1, limit: 3, featured: "true" });
    featuredPrograms = res.items;
  } catch (err) {
    console.error("[homepage] Unable to load featured programs:", err);
  }

  return (
    <>
      <JsonLd schema={[organizationSchema, webSiteSchema]} />
      <HomePageClient featuredPrograms={featuredPrograms} />
    </>
  );
}
