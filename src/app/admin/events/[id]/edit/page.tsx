import { redirect, notFound } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getAdminEventById } from "@/lib/programs/service";
import AdminEventForm from "@/components/admin/events/AdminEventForm";

export const metadata = {
  title: "Edit Event | AIPP Admin",
  description: "Edit event agenda, schedule, venue, and registration."
};

export default async function AdminEditEventPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const sessionData = await getAdminSessionFromCookies();
  if (!sessionData) {
    redirect("/admin/login?from=/admin/events");
  }

  const { user } = sessionData;
  if (!hasPermission(user.role, "manage_events")) {
    return (
      <div className="max-w-3xl mx-auto py-8">
        <div className="bg-white border border-[#D9DEE2] rounded-xl p-6 sm:p-8 flex items-start gap-4 shadow-xs">
          <ShieldAlert className="w-6 h-6 text-[#B09C4B] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="font-serif text-xl sm:text-2xl font-medium text-[#081D2E]">
              Access Restricted
            </h1>
            <p className="text-xs sm:text-sm font-sans text-[#64717C] leading-relaxed">
              Your account role (<span className="font-mono text-[#081D2E]">{user.role}</span>) does not have permission to edit Events.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const { id } = await params;
  let eventData;
  try {
    eventData = await getAdminEventById(id);
  } catch {
    notFound();
  }

  if (!eventData) {
    notFound();
  }

  return (
    <AdminEventForm
      mode="edit"
      initialData={{
        id: eventData.id,
        programId: eventData.programId,
        title: eventData.title,
        slug: eventData.slug,
        summary: eventData.summary,
        descriptionHtml: eventData.descriptionHtml,
        descriptionJson: eventData.descriptionJson as Record<string, unknown> | null,
        format: eventData.format,
        locationName: eventData.locationName,
        locationAddress: eventData.locationAddress,
        virtualMeetingUrl: eventData.virtualMeetingUrl,
        isVirtualUrlPrivate: eventData.isVirtualUrlPrivate,
        internalNotes: eventData.internalNotes,
        registrationFormId: eventData.registrationFormId,
        registrationUrl: eventData.registrationUrl,
        registrationDeadline: eventData.registrationDeadline ? eventData.registrationDeadline.toISOString() : null,
        startDateTime: eventData.startDateTime.toISOString(),
        endDateTime: eventData.endDateTime.toISOString(),
        timezone: eventData.timezone,
        capacity: eventData.capacity,
        isCancelled: eventData.isCancelled,
        eventStatus: eventData.eventStatus,
        status: eventData.status,
        program: eventData.program ? {
          id: eventData.program.id,
          title: eventData.program.title,
          slug: eventData.program.slug,
          coverImageAsset: eventData.program.coverImageAsset ? {
            secureUrl: eventData.program.coverImageAsset.secureUrl
          } : null
        } : null
      }}
    />
  );
}

