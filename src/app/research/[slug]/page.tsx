import { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { ArrowLeft, Download } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PublicationStatus } from "@prisma/client";
import { PUBLICATIONS_DATA } from "@/data/mockData";
import { constructMetadata } from "@/lib/seo/metadata";
import { buildArticleSchema, buildBreadcrumbSchema } from "@/lib/seo/jsonLd";
import JsonLd from "@/components/seo/JsonLd";
import PublicationCitationButton from "@/components/research/PublicationCitationButton";
import ReadingProgress from "@/components/ui/ReadingProgress";

interface PublicationDetailProps {
  params: Promise<{ slug: string }>;
}

interface FormattedPublication {
  id: string;
  slug: string;
  title: string;
  abstract: string;
  description: string | null;
  type: string | null;
  status?: string;
  publicationDate?: Date | string | null;
  year?: number | null;
  doi?: string | null;
  pdfUrl?: string | null;
  coverImageUrl?: string | null;
  category?: { name: string } | string | null;
  authors: Array<{ name: string }>;
}

async function getPublication(slug: string): Promise<FormattedPublication | null> {
  try {
    const publication = await prisma.publication.findFirst({
      where: {
        OR: [{ slug }, { id: slug }]
      },
      include: {
        category: true,
        journalIssue: {
          include: {
            journal: true
          }
        },
        authors: {
          orderBy: { order: "asc" },
          include: {
            author: true
          }
        },
        tags: {
          include: {
            tag: true
          }
        }
      }
    });

    if (publication && publication.status === PublicationStatus.PUBLISHED) {
      return {
        id: publication.id,
        slug: publication.slug,
        title: publication.title,
        abstract: publication.abstract || "",
        description: publication.description || null,
        type: publication.type || null,
        status: publication.status,
        publicationDate: publication.publicationDate,
        year: publication.year,
        doi: publication.doi,
        pdfUrl: publication.pdfUrl,
        coverImageUrl: publication.coverImageUrl,
        category: publication.category ? { name: publication.category.name } : null,
        authors: publication.authors.map((a) => ({ name: a.author.name }))
      };
    }
  } catch {}

  const fallback = PUBLICATIONS_DATA.find((p) => p.slug === slug || p.id === slug);
  if (fallback) {
    const fallbackAuthors = (fallback.authors && fallback.authors.length > 0)
      ? fallback.authors.map((a) => ({ name: a.name }))
      : (fallback.author ? [{ name: fallback.author }] : [{ name: "Athena Institute for Political Praxis" }]);

    return {
      id: fallback.id,
      slug: fallback.slug || fallback.id,
      title: fallback.title,
      abstract: fallback.abstract || fallback.excerpt || "",
      description: fallback.description || fallback.excerpt || null,
      type: fallback.type || null,
      status: fallback.status || "PUBLISHED",
      publicationDate: fallback.publicationDate || fallback.date || null,
      year: fallback.year || 2026,
      doi: fallback.doi || null,
      pdfUrl: fallback.pdfUrl || null,
      coverImageUrl: fallback.coverImageUrl || fallback.coverImage || null,
      category: typeof fallback.category === "object" && fallback.category !== null ? { name: fallback.category.name } : (typeof fallback.category === "string" ? { name: fallback.category } : null),
      authors: fallbackAuthors
    };
  }

  return null;
}

export async function generateMetadata({ params }: PublicationDetailProps): Promise<Metadata> {
  const { slug } = await params;
  const publication = await getPublication(slug);

  if (!publication) {
    return constructMetadata({
      title: "Publication Not Found | Research Archive",
      description: "The requested research publication could not be found in the AIPP research library.",
      path: `/research/${slug}`,
      noIndex: true
    });
  }

  const canonicalPath = `/research/${publication.slug || slug}`;
  const authorNames = publication.authors.length > 0
    ? publication.authors.map((a) => a.name)
    : ["Athena Institute for Political Praxis"];
  const abstractText = publication.abstract || publication.description || "";

  return constructMetadata({
    title: `${publication.title} | Empirical Policy Research`,
    description: abstractText.slice(0, 160),
    path: canonicalPath,
    type: "article",
    publishedTime: publication.publicationDate
      ? new Date(publication.publicationDate).toISOString()
      : undefined,
    authors: authorNames,
    ogImage: publication.coverImageUrl || "/ideas-strategy.jpg"
  });
}

export default async function ResearchDetailPage({ params }: PublicationDetailProps) {
  const { slug } = await params;
  const publication = await getPublication(slug);

  if (!publication) {
    return (
      <main className="min-h-screen bg-background text-foreground flex flex-col font-sans">
        <Navbar />
        <div className="flex-grow flex flex-col items-center justify-center py-40 space-y-4 px-4 text-center">
          <h1 className="font-serif text-3xl text-[#0D1B2A]">Publication Not Found</h1>
          <p className="text-xs font-sans text-[#5C6470]">The requested research paper may have been archived or moved.</p>
          <Link href="/research" className="px-6 py-3 rounded-full bg-[#0A192F] text-white text-xs font-sans font-semibold hover:bg-[#172E54] transition-colors">
            Return to Research Library
          </Link>
        </div>
        <Footer />
      </main>
    );
  }

  const authorNames = publication.authors.length > 0
    ? publication.authors.map((a) => a.name).join(", ")
    : "Athena Institute for Political Praxis";
  const primaryAuthor = publication.authors[0]?.name || "Athena Institute for Political Praxis";

  const categoryName = typeof publication.category === "object" && publication.category !== null
    ? publication.category.name
    : publication.category;

  const citationText = `${authorNames} (${publication.year || 2026}). "${publication.title}". Athena Institute for Political Praxis (AIPP). DOI: ${publication.doi || "10.1080/aipp.2026"}.`;

  const abstractText = publication.abstract || publication.description || "";

  const articleSchema = buildArticleSchema({
    title: publication.title,
    description: abstractText.slice(0, 250),
    path: `/research/${publication.slug || slug}`,
    imageUrl: publication.coverImageUrl,
    publishedAt: publication.publicationDate ? new Date(publication.publicationDate).toISOString() : undefined,
    authorName: primaryAuthor,
    articleType: "Article"
  });

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: "Research", item: "/research" },
    { name: publication.title, item: `/research/${publication.slug || slug}` }
  ]);

  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col font-sans">
      <JsonLd schema={[articleSchema, breadcrumbSchema]} />
      <Navbar />
      <ReadingProgress />

      <section className="pt-36 pb-16 surface-muted border-b border-border">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 md:px-12 space-y-6">
          <Link
            href="/research"
            className="inline-flex items-center gap-2 text-xs font-sans font-medium text-[#0A192F] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Research Archive</span>
          </Link>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {publication.type && (
                <span className="px-3.5 py-1 rounded-full bg-[#0A192F] text-white text-[10px] font-sans uppercase tracking-widest font-semibold">
                  {publication.type.replace("_", " ")}
                </span>
              )}
              <span className="text-xs font-sans text-[#5C6470]">
                {publication.publicationDate
                  ? new Date(publication.publicationDate).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
                  : (publication.year || "Published")}
              </span>
              {categoryName && (
                <span className="px-3 py-1 rounded-full bg-white text-[#958772] text-[10px] font-sans font-semibold border border-[#0A192F]/10">
                  {categoryName}
                </span>
              )}
            </div>

            <h1 className="font-serif text-2xl sm:text-4xl lg:text-5xl font-normal text-[#0D1B2A] leading-tight">
              {publication.title}
            </h1>

            <div className="pt-2 flex flex-wrap items-center gap-6 text-xs font-sans text-[#0A192F] font-medium border-t border-[#0A192F]/10">
              <div>
                <span className="text-[#5C6470] block text-[10px] uppercase font-semibold">Author(s)</span>
                <span className="text-[#0D1B2A] font-semibold text-sm">
                  {authorNames}
                </span>
              </div>
              {publication.doi && (
                <div>
                  <span className="text-[#5C6470] block text-[10px] uppercase font-semibold">DOI Reference</span>
                  <span className="font-mono text-[#0A192F]">{publication.doi}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-white flex-grow">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 md:px-12 space-y-10 sm:space-y-12">
          <div className="p-5 sm:p-8 rounded-2xl sm:rounded-3xl bg-[#F7F6F2] border border-[#0A192F]/10 shadow-sm space-y-4">
            <h2 className="font-serif text-xl text-[#0D1B2A] font-semibold">Executive Abstract</h2>
            <p className="text-sm sm:text-base font-sans text-[#5C6470] font-light leading-relaxed">
              {publication.abstract}
            </p>
          </div>

          {publication.description && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl sm:text-2xl text-[#0D1B2A] font-semibold">Research Methodology & Analysis</h2>
              <div className="text-sm font-sans text-[#5C6470] font-light leading-relaxed space-y-4 whitespace-pre-line">
                {publication.description}
              </div>
            </div>
          )}

          <div className="p-5 sm:p-6 rounded-2xl bg-[#F7F6F2] border border-[#0A192F]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="block font-serif text-sm font-semibold text-[#0D1B2A]">Academic Citation Notice</span>
              <span className="text-xs font-sans text-[#5C6470]">
                Archived under Athena Institute for Political Praxis Open Research Initiative.
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
              <PublicationCitationButton citationText={citationText} />

              {publication.pdfUrl && (
                <a
                  href={publication.pdfUrl}
                  download
                  className="w-full sm:w-auto justify-center px-6 py-2.5 rounded-full bg-[#0A192F] text-white text-xs font-sans font-semibold hover:bg-[#172E54] transition-colors flex items-center gap-2 shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF Document</span>
                </a>
              )}
            </div>
          </div>

          {publication.pdfUrl ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-xl sm:text-2xl text-[#0D1B2A] font-semibold">Institutional PDF Reader</h2>
                <a
                  href={publication.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-sans text-[#0A192F] font-semibold underline flex items-center gap-1"
                >
                  <span>Open PDF in New Window</span>
                </a>
              </div>

              <div className="rounded-2xl border border-[#0A192F]/20 overflow-hidden shadow-2xl bg-[#06101E] aspect-[4/3] md:aspect-[16/10] min-h-[360px] sm:min-h-[480px]">
                <iframe
                  src={publication.pdfUrl}
                  className="w-full h-full border-none"
                  title={publication.title}
                />
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-2xl bg-[#F7F6F2] text-center text-xs font-sans text-[#5C6470]">
              Document available via AIPP Library Request. Contact research taskforce for full text.
            </div>
          )}
        </div>
      </section>

      <Footer />
    </main>
  );
}
