import { redirect } from "next/navigation";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import AdminContentClient from "@/components/admin/content/AdminContentClient";
import { ShieldAlert } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminContentPage() {
  const sessionData = await getAdminSessionFromCookies();

  if (!sessionData) {
    redirect("/admin/login");
  }

  const { user } = sessionData;
  const canManage = hasPermission(user.role, "manage_site_content");

  if (!canManage) {
    return (
      <div className="max-w-4xl mx-auto py-12 px-4">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 sm:p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-rose-900">
            Access Restricted
          </h1>
          <p className="font-sans text-sm text-rose-700 max-w-md mx-auto">
            Your role does not have authorization to manage website content sections. Only institutional editors and super administrators may modify site copy.
          </p>
        </div>
      </div>
    );
  }

  return <AdminContentClient user={user} />;
}
