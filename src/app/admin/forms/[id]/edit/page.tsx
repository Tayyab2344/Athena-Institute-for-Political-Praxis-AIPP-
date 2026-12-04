import { redirect, notFound } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { FormNotFoundError, getAdminFormById } from "@/lib/forms/service";
import AdminFormBuilder from "@/components/admin/forms/AdminFormBuilder";

export const metadata = {
  title: "Edit Form Builder | AIPP Admin",
};

export default async function AdminEditFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const sessionData = await getAdminSessionFromCookies();
  if (!sessionData) {
    redirect(`/admin/login?from=/admin/forms/${id}/edit`);
  }

  const { user } = sessionData;
  if (!hasPermission(user.role, "manage_forms")) {
    return (
      <div className="max-w-3xl mx-auto py-8">
        <div className="bg-white border border-[#D9DEE2] rounded-xl p-6 sm:p-8 flex items-start gap-4 shadow-xs">
          <ShieldAlert className="w-6 h-6 text-[#B09C4B] shrink-0 mt-0.5" />
          <p className="text-sm text-[#64717C]">Insufficient permissions to edit forms.</p>
        </div>
      </div>
    );
  }

  let form;
  try {
    form = await getAdminFormById(id);
  } catch (err) {
    if (err instanceof FormNotFoundError) notFound();
    throw err;
  }

  return (
    <AdminFormBuilder
      mode="edit"
      initialData={{
        ...form,
        closesAt: form.closesAt ? form.closesAt.toISOString() : null,
      }}
    />
  );
}

