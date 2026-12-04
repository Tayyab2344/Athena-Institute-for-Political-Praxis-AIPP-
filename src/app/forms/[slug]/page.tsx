import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Container from "@/components/ui/Container";
import PublicFormClient from "@/components/forms/PublicFormClient";
import { getPublicFormWithContext } from "@/lib/forms/service";
import { formatEventDate, formatEventTimeRange } from "@/lib/events/timezone";
import { constructMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

interface PublicFormPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ event?: string }>;
}

export async function generateMetadata({
  params,
}: PublicFormPageProps): Promise<Metadata> {
  const { slug } = await params;
  const ctx = await getPublicFormWithContext(slug).catch(() => null);

  if (!ctx) {
    return constructMetadata({
      title: "Form Not Found | AIPP",
      path: `/forms/${slug}`,
      noIndex: true,
    });
  }

  return constructMetadata({
    title: ctx.form.title,
    description:
      ctx.form.description?.slice(0, 160) ||
      "Official registration and data collection portal of the Athena Institute for Political Praxis.",
    path: `/forms/${ctx.form.slug}`,
  });
}

export default async function PublicFormPage({
  params,
  searchParams,
}: PublicFormPageProps) {
  const { slug } = await params;
  const { event: eventSlug } = await searchParams;

  const ctx = await getPublicFormWithContext(slug, eventSlug);
  if (!ctx) {
    notFound();
  }

  const linkedEventFormatted = ctx.linkedEvent
    ? {
        id: ctx.linkedEvent.id,
        title: ctx.linkedEvent.title,
        slug: ctx.linkedEvent.slug,
        formattedDate: formatEventDate(
          ctx.linkedEvent.startDateTime,
          ctx.linkedEvent.timezone
        ),
        formattedTimeRange: formatEventTimeRange(
          ctx.linkedEvent.startDateTime,
          ctx.linkedEvent.endDateTime,
          ctx.linkedEvent.timezone
        ),
        timezone: ctx.linkedEvent.timezone,
        capacity: ctx.linkedEvent.capacity,
      }
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F7]">
      <Navbar />
      <main className="flex-1 pt-28 sm:pt-32 pb-20 relative">
        <div
          aria-hidden="true"
          className="aipp-meridian-grid pointer-events-none absolute inset-0 opacity-45"
        />
        <Container className="relative z-10">
          <PublicFormClient
            form={ctx.form}
            linkedEvent={linkedEventFormatted}
            availability={ctx.availability}
          />
        </Container>
      </main>
      <Footer />
    </div>
  );
}

