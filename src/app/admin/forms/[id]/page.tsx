import { redirect, notFound } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { FormNotFoundError, getAdminFormById } from "@/lib/forms/service";
import AdminFormDetailClient from "@/components/admin/forms/AdminFormDetailClient";

export const metadata = {
  title: "Form Responses | AIPP Admin",
};

export default async function AdminFormDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const sessionData = await getAdminSessionFromCookies();
  if (!sessionData) {
    redirect(`/admin/login?from=/admin/forms/${id}`);
  }

  const { user } = sessionData;
  const canViewSubmissions = hasPermission(user.role, "view_form_submissions");
  const canManageForms = hasPermission(user.role, "manage_forms");

  if (!canViewSubmissions && !canManageForms) {
    return (
      <div className="max-w-3xl mx-auto py-8">
        <div className="bg-white border border-[#D9DEE2] rounded-xl p-6 sm:p-8 flex items-start gap-4 shadow-xs">
          <ShieldAlert className="w-6 h-6 text-[#B09C4B] shrink-0 mt-0.5" />
          <p className="text-sm text-[#64717C]">Insufficient permissions to view form details.</p>
        </div>
      </div>
    );
  }

  if (!canViewSubmissions && canManageForms) {
    redirect(`/admin/forms/${id}/edit`);
  }

  let form;
  try {
    form = await getAdminFormById(id);
  } catch (err) {
    if (err instanceof FormNotFoundError) notFound();
    throw err;
  }

  return (
    <AdminFormDetailClient
      form={form}
      canManageForms={canManageForms}
      canManageSubmissions={hasPermission(user.role, "manage_form_submissions")}
      canExport={hasPermission(user.role, "export_form_submissions")}
    />
  );
}

