import { Metadata } from "next";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getPublicSiteContent, getSiteContentPreview } from "@/lib/siteContent/service";
import AboutPageClient from "@/components/about/AboutPageClient";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildWebPageSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";
import {
  AboutHeroContent,
  WhoWeAreContent,
  MissionVisionContent,
  ApproachContent
} from "@/lib/siteContent/types";

export const revalidate = 60;

export const metadata: Metadata = constructMetadata({
  title: "About the Institute",
  description: "The Athena Institute for Political Praxis connects rigorous policy research, strategic negotiation training, and public advocacy to ensure women hold decisive mandates in global governance.",
  path: "/about",
  type: "website"
});

interface AboutPageProps {
  searchParams: Promise<{
    preview?: string;
  }>;
}

export default async function AboutPage({ searchParams }: AboutPageProps) {
  const resolvedParams = await searchParams;
  let isPreview = false;

  if (resolvedParams?.preview === "true") {
    const session = await getAdminSessionFromCookies();
    if (session && hasPermission(session.user.role, "manage_site_content")) {
      isPreview = true;
    }
  }

  const fetcher = isPreview ? getSiteContentPreview : getPublicSiteContent;

  const [heroContent, whoWeAreContent, missionVisionContent, approachContent] = await Promise.all([
    fetcher<AboutHeroContent>("about.hero"),
    fetcher<WhoWeAreContent>("about.who_we_are"),
    fetcher<MissionVisionContent>("about.mission_vision"),
    fetcher<ApproachContent>("about.approach")
  ]);

  const aboutSchema = buildWebPageSchema({
    title: "About the Institute | Athena Institute for Political Praxis",
    description: "The Athena Institute for Political Praxis connects rigorous policy research, strategic negotiation training, and public advocacy to ensure women hold decisive mandates in global governance.",
    path: "/about",
    pageType: "AboutPage"
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "About", item: "/about" }
  ]);

  return (
    <>
      <JsonLd schema={[aboutSchema, breadcrumbSchema]} />
      <AboutPageClient
        heroContent={heroContent}
        whoWeAreContent={whoWeAreContent}
        missionVisionContent={missionVisionContent}
        approachContent={approachContent}
        isPreview={isPreview}
      />
    </>
  );
}
