import type { Metadata } from "next";
import JsonLd from "@/components/seo/JsonLd";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildWebPageSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";

export const metadata: Metadata = constructMetadata({
  title: "Get Involved & Institutional Collaboration",
  description: "Engage with AIPP through diplomatic fellowships, empirical research submissions, and multilateral leadership initiatives.",
  path: "/get-involved"
});

export default function GetInvolvedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const webPageSchema = buildWebPageSchema({
    title: "Get Involved & Institutional Collaboration",
    description: "Engage with AIPP through diplomatic fellowships, empirical research submissions, and multilateral leadership initiatives.",
    path: "/get-involved"
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Get Involved", item: "/get-involved" }
  ]);

  return (
    <>
      <JsonLd schema={[webPageSchema, breadcrumbSchema]} />
      {children}
    </>
  );
}

