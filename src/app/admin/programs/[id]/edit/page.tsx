import { redirect, notFound } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getAdminProgramById } from "@/lib/programs/service";
import AdminProgramForm from "@/components/admin/programs/AdminProgramForm";

export const metadata = {
  title: "Edit Program | AIPP Admin",
  description: "Edit program details and publication status."
};

export default async function AdminEditProgramPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const sessionData = await getAdminSessionFromCookies();
  if (!sessionData) {
    redirect("/admin/login?from=/admin/programs");
  }

  const { user } = sessionData;
  if (!hasPermission(user.role, "manage_programs")) {
    return (
      <div className="max-w-3xl mx-auto py-8">
        <div className="bg-white border border-[#D9DEE2] rounded-xl p-6 sm:p-8 flex items-start gap-4 shadow-xs">
          <ShieldAlert className="w-6 h-6 text-[#B09C4B] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="font-serif text-xl sm:text-2xl font-medium text-[#081D2E]">
              Access Restricted
            </h1>
            <p className="text-xs sm:text-sm font-sans text-[#64717C] leading-relaxed">
              Your account role (<span className="font-mono text-[#081D2E]">{user.role}</span>) does not have permission to edit Programs.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const { id } = await params;
  let programData;
  try {
    programData = await getAdminProgramById(id);
  } catch {
    notFound();
  }

  if (!programData) {
    notFound();
  }

  return (
    <AdminProgramForm
      mode="edit"
      initialData={{
        id: programData.id,
        title: programData.title,
        slug: programData.slug,
        subtitle: programData.subtitle,
        description: programData.description,
        category: programData.category,
        featured: programData.featured,
        orderIndex: programData.orderIndex,
        status: programData.status,
        coverImageAssetId: programData.coverImageAssetId,
        coverImageAsset: programData.coverImageAsset
      }}
      canViewMedia={hasPermission(user.role, "view_media")}
      canUpload={hasPermission(user.role, "upload_files")}
    />
  );
}

