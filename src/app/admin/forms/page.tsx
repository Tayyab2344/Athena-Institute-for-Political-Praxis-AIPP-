import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import AdminFormsListClient from "@/components/admin/forms/AdminFormsListClient";

export const metadata = {
  title: "Forms & Surveys | AIPP Admin",
  description: "Manage dynamic registration forms, surveys, and submission records.",
};

export default async function AdminFormsPage() {
  const sessionData = await getAdminSessionFromCookies();
  if (!sessionData) {
    redirect("/admin/login?from=/admin/forms");
  }

  const { user } = sessionData;
  const canManageForms = hasPermission(user.role, "manage_forms");
  const canViewSubmissions = hasPermission(user.role, "view_form_submissions");

  if (!canManageForms && !canViewSubmissions) {
    return (
      <div className="max-w-3xl mx-auto py-8">
        <div className="bg-white border border-[#D9DEE2] rounded-xl p-6 sm:p-8 flex items-start gap-4 shadow-xs">
          <ShieldAlert className="w-6 h-6 text-[#B09C4B] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="font-serif text-xl sm:text-2xl font-medium text-[#081D2E]">
              Access Restricted
            </h1>
            <p className="text-xs sm:text-sm text-[#64717C]">
              Your role (<span className="font-mono text-[#081D2E]">{user.role}</span>) does not have permission to access CMS Forms.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AdminFormsListClient
      canManageForms={canManageForms}
      canViewSubmissions={canViewSubmissions}
    />
  );
}

