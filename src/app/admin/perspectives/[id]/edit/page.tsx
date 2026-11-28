import { notFound, redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { getAdminPerspectiveById } from "@/lib/perspectives/service";
import AdminPerspectiveForm from "@/components/admin/perspectives/AdminPerspectiveForm";

export const metadata = {
  title: "Edit Perspective | AIPP Admin",
  description: "Review, edit, and update editorial perspective and commentary."
};

export default async function AdminEditPerspectivePage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const sessionData = await getAdminSessionFromCookies();
  if (!sessionData) {
    redirect(`/admin/login?from=/admin/perspectives/${id}/edit`);
  }

  const { user } = sessionData;
  if (!hasPermission(user.role, "manage_perspectives")) {
    return (
      <div className="max-w-3xl mx-auto py-8">
        <div className="bg-white border border-[#D9DEE2] rounded-xl p-6 sm:p-8 flex items-start gap-4 shadow-xs">
          <ShieldAlert className="w-6 h-6 text-[#B09C4B] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="font-serif text-xl sm:text-2xl font-medium text-[#081D2E]">
              Access Restricted
            </h1>
            <p className="text-xs sm:text-sm font-sans text-[#64717C] leading-relaxed">
              Your account role (<span className="font-mono text-[#081D2E]">{user.role}</span>) does not have permission to edit perspectives.
            </p>
          </div>
        </div>
      </div>
    );
  }

  let perspective;
  try {
    perspective = await getAdminPerspectiveById(id);
  } catch {
    notFound();
  }

  const initialData = {
    id: perspective.id,
    title: perspective.title,
    slug: perspective.slug,
    type: perspective.type,
    excerpt: perspective.excerpt,
    contentJson: perspective.contentJson as Record<string, unknown>,
    contentHtml: perspective.contentHtml,
    readingTimeMinutes: perspective.readingTimeMinutes,
    featured: perspective.featured,
    status: perspective.status,
    publishedAt: perspective.publishedAt ? perspective.publishedAt.toISOString() : null,
    scheduledAt: perspective.scheduledAt ? perspective.scheduledAt.toISOString() : null,
    seoTitle: perspective.seoTitle,
    seoDescription: perspective.seoDescription,
    canonicalUrl: perspective.canonicalUrl,
    authorId: perspective.authorId,
    institutionalByline: perspective.institutionalByline,
    coverImageAssetId: perspective.coverImageAssetId,
    ogImageAssetId: perspective.ogImageAssetId,
    coverImageAsset: perspective.coverImageAsset
      ? {
          secureUrl: perspective.coverImageAsset.secureUrl,
          originalFilename: perspective.coverImageAsset.originalFilename,
          bytes: perspective.coverImageAsset.bytes,
          mimeType: perspective.coverImageAsset.mimeType
        }
      : null,
    ogImageAsset: perspective.ogImageAsset
      ? {
          secureUrl: perspective.ogImageAsset.secureUrl,
          originalFilename: perspective.ogImageAsset.originalFilename,
          bytes: perspective.ogImageAsset.bytes,
          mimeType: perspective.ogImageAsset.mimeType
        }
      : null,
    tags: perspective.tags.map((t) => ({
      id: t.tag.id,
      name: t.tag.name,
      slug: t.tag.slug
    }))
  };

  return (
    <AdminPerspectiveForm
      initialData={initialData}
      mode="edit"
      canViewMedia={hasPermission(user.role, "view_media")}
      canUpload={hasPermission(user.role, "upload_files")}
    />
  );
}

