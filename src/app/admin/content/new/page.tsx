import { redirect } from "next/navigation";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import AdminContentForm from "@/components/admin/content/AdminContentForm";
import { ShieldAlert } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminContentNewPage() {
  const sessionData = await getAdminSessionFromCookies();

  if (!sessionData) {
    redirect("/admin/login");
  }

  const { user } = sessionData;
  const canManage = hasPermission(user.role, "manage_site_content");

  if (!canManage) {
    return (
      <div className="max-w-4xl mx-auto py-12 px-4">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-8 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
          <h1 className="font-serif text-2xl font-semibold text-rose-900">
            Access Restricted
          </h1>
          <p className="font-sans text-sm text-rose-700">
            Your role does not have authorization to create new website content sections.
          </p>
        </div>
      </div>
    );
  }

  return <AdminContentForm mode="create" user={user} />;
}
