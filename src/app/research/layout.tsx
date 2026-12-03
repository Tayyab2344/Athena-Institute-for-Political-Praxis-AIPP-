import type { Metadata } from "next";
import { constructMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = constructMetadata({
  title: "Empirical Policy Research Hub",
  description: "Independent empirical investigation, institutional audits, and geopolitical risk analysis equipping women negotiators with data-driven authority.",
  path: "/research"
});

export default function ResearchLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
