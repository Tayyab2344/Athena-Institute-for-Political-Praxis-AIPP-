import { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { prisma } from "@/lib/prisma";
import { JournalStatus, PublicationStatus } from "@prisma/client";
import { DETERMINISTIC_ISSUE_ORDER_BY } from "@/lib/media/journalLifecycle";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildWebPageSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";
import JsonLd from "@/components/seo/JsonLd";
import JournalDetailView from "@/components/journals/JournalDetailView";

interface JournalDetailProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ issue?: string }>;
}

async function getJournal(slug: string) {
  try {
    const journal = await prisma.journal.findFirst({
      where: {
        AND: [{ OR: [{ id: slug }, { slug }] }, { status: JournalStatus.PUBLISHED }]
      },
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
        status: true,
        coverImageUrl: true,
        issues: {
          where: { status: JournalStatus.PUBLISHED },
          orderBy: DETERMINISTIC_ISSUE_ORDER_BY,
          select: {
            id: true,
            volume: true,
            issue: true,
            title: true,
            description: true,
            status: true,
            coverImageUrl: true,
            pdfUrl: true,
            publishedAt: true,
            publications: {
              where: { status: PublicationStatus.PUBLISHED },
              orderBy: { updatedAt: "desc" },
              select: {
                id: true,
                title: true,
                slug: true,
                type: true,
                abstract: true
              }
            }
          }
        }
      }
    });

    if (journal && journal.issues.length > 0) {
      return {
        ...journal,
        issues: journal.issues.map((iss) => ({
          ...iss,
          publishedAt: iss.publishedAt ? iss.publishedAt.toISOString() : null
        }))
      };
    }
  } catch {}

  return null;
}

export async function generateMetadata({ params, searchParams }: JournalDetailProps): Promise<Metadata> {
  const { slug } = await params;
  const journal = await getJournal(slug);

  if (!journal) {
    return constructMetadata({
      title: "Journal Issue Not Found | AIPP Journals",
      description: "The requested academic journal could not be found in the AIPP institutional repository.",
      path: `/journals/${slug}`,
      noIndex: true
    });
  }

  const { issue: queryIssueId } = await searchParams;
  const activeIssue = (queryIssueId && journal.issues.find((i) => i.id === queryIssueId)) || journal.issues[0];
  const canonicalPath = `/journals/${journal.slug || slug}`;
  const pageTitle = activeIssue ? `${activeIssue.title} | ${journal.title}` : journal.title;
  const pageDesc = activeIssue?.description || journal.description || "Academic journal published by Athena Institute for Political Praxis.";
  const coverImage = activeIssue?.coverImageUrl || journal.coverImageUrl || "/ideas-strategy.jpg";

  return constructMetadata({
    title: pageTitle,
    description: pageDesc.slice(0, 160),
    path: canonicalPath,
    type: "article",
    ogImage: coverImage
  });
}

export default async function JournalDetailPage({ params, searchParams }: JournalDetailProps) {
  const { slug } = await params;
  const { issue: queryIssueId } = await searchParams;
  const journal = await getJournal(slug);

  if (!journal) {
    return (
      <main className="min-h-screen bg-background text-foreground flex flex-col font-sans">
        <Navbar />
        <div className="flex-grow flex flex-col items-center justify-center py-40 space-y-4 px-4 text-center">
          <h1 className="font-serif text-3xl text-[#081D2E]">Journal Issue Not Found</h1>
          <p className="text-xs font-sans text-[#5C6470]">
            The requested journal issue may have been moved, unpublished, or archived.
          </p>
          <Link
            href="/journals"
            className="px-6 py-3 rounded-full bg-[#0D2C49] text-white text-xs font-sans font-semibold hover:bg-[#081D2E] transition-colors"
          >
            Return to Journal Archive
          </Link>
        </div>
        <Footer />
      </main>
    );
  }

  const activeIssue = (queryIssueId && journal.issues.find((i) => i.id === queryIssueId)) || journal.issues[0];
  const pageTitle = activeIssue ? `${activeIssue.title} | ${journal.title}` : journal.title;
  const pageDesc = activeIssue?.description || journal.description || "Academic journal published by Athena Institute for Political Praxis.";

  const webPageSchema = buildWebPageSchema({
    title: pageTitle,
    description: pageDesc.slice(0, 250),
    path: `/journals/${journal.slug || slug}`
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Journals", item: "/journals" },
    { name: journal.title, item: `/journals/${journal.slug || slug}` }
  ]);

  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col font-sans">
      <JsonLd schema={[webPageSchema, breadcrumbSchema]} />
      <Navbar />
      <JournalDetailView journal={journal} initialIssueId={queryIssueId} />
      <Footer />
    </main>
  );
}
