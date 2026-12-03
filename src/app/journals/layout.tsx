import type { Metadata } from "next";
import { constructMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = constructMetadata({
  title: "Academic Journals & Policy Issues",
  description: "Peer-reviewed strategic publications, diplomatic journals, and archival research issues convened by the Athena Institute for Political Praxis.",
  path: "/journals"
});

export default function JournalsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
