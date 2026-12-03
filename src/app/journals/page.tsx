import JsonLd from "@/components/seo/JsonLd";
import { buildBreadcrumbSchema, buildWebPageSchema } from "@/lib/seo/jsonLd";
import JournalsClient from "./JournalsClient";

export const dynamic = "force-dynamic";

export default function PublicJournalsPage() {
  const webPageSchema = buildWebPageSchema({
    title: "Academic Journals & Policy Issues",
    description:
      "Peer-reviewed strategic publications, diplomatic journals, and archival research issues convened by the Athena Institute for Political Praxis.",
    path: "/journals",
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Journals", item: "/journals" },
  ]);

  return (
    <>
      <JsonLd schema={[webPageSchema, breadcrumbSchema]} />
      <JournalsClient />
    </>
  );
}
