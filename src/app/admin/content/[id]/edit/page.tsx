import { notFound, redirect } from "next/navigation";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import AdminContentForm from "@/components/admin/content/AdminContentForm";
import { getAdminSiteContentById, SiteContentNotFoundError } from "@/lib/siteContent/service";
import { ShieldAlert } from "lucide-react";

export const dynamic = "force-dynamic";

interface AdminContentEditPageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminContentEditPage({ params }: AdminContentEditPageProps) {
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
            Your role does not have authorization to edit website content sections.
          </p>
        </div>
      </div>
    );
  }

  const { id } = await params;
  let contentItem;

  try {
    contentItem = await getAdminSiteContentById(id);
  } catch (err) {
    if (err instanceof SiteContentNotFoundError) {
      notFound();
    }
    throw err;
  }

  return (
    <AdminContentForm
      mode="edit"
      user={user}
      initialItem={{
        id: contentItem.id,
        key: contentItem.key,
        group: contentItem.group,
        description: contentItem.description || "",
        publishedVersion: contentItem.publishedVersion,
        publishedJson: contentItem.publishedJson as Record<string, unknown> | null,
        publishedAt: contentItem.publishedAt ? contentItem.publishedAt.toISOString() : null,
        draftVersion: contentItem.draftVersion,
        draftJson: contentItem.draftJson as Record<string, unknown>,
        draftUpdatedAt: contentItem.draftUpdatedAt.toISOString(),
        lockVersion: contentItem.lockVersion,
        history: contentItem.history.map((h) => ({
          id: h.id,
          publishedVersion: h.publishedVersion,
          contentJson: h.contentJson as Record<string, unknown>,
          changeSummary: h.changeSummary,
          restoredFromVersion: h.restoredFromVersion,
          publishedAt: h.publishedAt.toISOString(),
          publishedBy: h.publishedBy
        }))
      }}
    />
  );
}
