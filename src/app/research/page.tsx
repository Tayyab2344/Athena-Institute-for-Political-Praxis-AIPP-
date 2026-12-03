import JsonLd from "@/components/seo/JsonLd";
import { buildBreadcrumbSchema, buildWebPageSchema } from "@/lib/seo/jsonLd";
import ResearchClient from "./ResearchClient";

export const dynamic = "force-dynamic";

export default function PublicResearchLibraryPage() {
  const webPageSchema = buildWebPageSchema({
    title: "Empirical Policy Research Hub",
    description:
      "Independent empirical investigation, institutional audits, and geopolitical risk analysis equipping women negotiators with data-driven authority.",
    path: "/research",
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Research", item: "/research" },
  ]);

  return (
    <>
      <JsonLd schema={[webPageSchema, breadcrumbSchema]} />
      <ResearchClient />
    </>
  );
}
