import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import AdminFormBuilder from "@/components/admin/forms/AdminFormBuilder";

export const metadata = {
  title: "Create Form | AIPP Admin",
  description: "Build a dynamic CMS form, survey, or event registration sheet.",
};

export default async function AdminNewFormPage() {
  const sessionData = await getAdminSessionFromCookies();
  if (!sessionData) {
    redirect("/admin/login?from=/admin/forms/new");
  }

  const { user } = sessionData;
  if (!hasPermission(user.role, "manage_forms")) {
    return (
      <div className="max-w-3xl mx-auto py-8">
        <div className="bg-white border border-[#D9DEE2] rounded-xl p-6 sm:p-8 flex items-start gap-4 shadow-xs">
          <ShieldAlert className="w-6 h-6 text-[#B09C4B] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="font-serif text-xl sm:text-2xl font-medium text-[#081D2E]">
              Access Restricted
            </h1>
            <p className="text-xs sm:text-sm text-[#64717C]">
              Your role (<span className="font-mono text-[#081D2E]">{user.role}</span>) does not have permission to create CMS Forms.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <AdminFormBuilder mode="create" />;
}

