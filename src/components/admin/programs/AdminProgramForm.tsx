"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Save,
  Send,
  Archive,
  ChevronLeft,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Lock,
  Layers,
  RefreshCw
} from "lucide-react";
import { ContentStatus } from "@prisma/client";
import { normalizeSlug } from "@/lib/media/slug";
import MediaAssetField from "@/components/admin/media/MediaAssetField";
import AdminRichTextEditor from "@/components/admin/shared/AdminRichTextEditor";
import { SelectedMediaAsset } from "@/lib/media/selection";
import EditorialProgramEventAssistant from "@/components/admin/ai/EditorialProgramEventAssistant";

interface ProgramFormData {
  id?: string;
  title: string;
  slug: string;
  subtitle?: string | null;
  description: string;
  category: string;
  featured: boolean;
  orderIndex: number;
  status: ContentStatus;
  coverImageAssetId?: string | null;
  coverImageAsset?: {
    id: string;
    secureUrl: string;
    originalFilename: string;
    bytes: number;
    mimeType: string;
  } | null;
}

interface AdminProgramFormProps {
  initialData?: ProgramFormData;
  mode: "create" | "edit";
  canViewMedia: boolean;
  canUpload: boolean;
}

const CATEGORY_SUGGESTIONS = [
  "Leadership & Strategy",
  "Research & Analytics",
  "Diplomacy & Security",
  "Economic Policy",
  "Technology & Governance"
];

export default function AdminProgramForm({
  initialData,
  mode,
  canViewMedia,
  canUpload
}: AdminProgramFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle] = useState(initialData?.title || "");
  const [slug, setSlug] = useState(initialData?.slug || "");
  const [isSlugManual, setIsSlugManual] = useState(Boolean(initialData?.slug));
  const [subtitle, setSubtitle] = useState(initialData?.subtitle || "");
  const [descriptionHtml, setDescriptionHtml] = useState(initialData?.description || "");
  const [category, setCategory] = useState(initialData?.category || "Leadership & Strategy");
  const [featured, setFeatured] = useState(initialData?.featured ?? false);
  const [orderIndex, setOrderIndex] = useState<number>(initialData?.orderIndex ?? 0);
  const [status, setStatus] = useState<ContentStatus>(initialData?.status || "DRAFT");

  const [coverAssetId, setCoverAssetId] = useState<string | null>(initialData?.coverImageAssetId || null);
  const [coverUrl, setCoverUrl] = useState(initialData?.coverImageAsset?.secureUrl || "");
  const [coverFileName, setCoverFileName] = useState(initialData?.coverImageAsset?.originalFilename || "");
  const [coverFileSize, setCoverFileSize] = useState<number | undefined>(initialData?.coverImageAsset?.bytes);
  const [coverMimeType, setCoverMimeType] = useState<string | undefined>(initialData?.coverImageAsset?.mimeType);

  const [formError, setFormError] = useState<string | null>(null);
  const [errorIssues, setErrorIssues] = useState<string[]>([]);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!isSlugManual) {
      setSlug(normalizeSlug(val));
    }
  };

  const handleSelectCoverAsset = (asset: SelectedMediaAsset) => {
    setCoverAssetId(asset.id);
    setCoverUrl(asset.secureUrl);
    setCoverFileName(asset.originalFilename);
    setCoverFileSize(asset.bytes);
    setCoverMimeType(asset.mimeType);
  };

  const handleClearCover = () => {
    setCoverAssetId(null);
    setCoverUrl("");
    setCoverFileName("");
    setCoverFileSize(undefined);
    setCoverMimeType(undefined);
  };

  const submitForm = async (targetStatus: ContentStatus) => {
    setFormError(null);
    setErrorIssues([]);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) {
      setFormError("Title must be at least 3 characters.");
      return;
    }

    const trimmedSlug = (slug || normalizeSlug(trimmedTitle)).trim();
    if (trimmedSlug.length < 2) {
      setFormError("A valid slug with at least 2 characters is required.");
      return;
    }

    const trimmedDescription = descriptionHtml.trim();
    if (trimmedDescription.length < 10) {
      setFormError("Program description must be at least 10 characters.");
      return;
    }

    const trimmedCategory = category.trim();
    if (trimmedCategory.length < 2) {
      setFormError("Category must be at least 2 characters.");
      return;
    }

    const payload = {
      title: trimmedTitle,
      slug: trimmedSlug,
      subtitle: subtitle.trim() || null,
      description: trimmedDescription,
      category: trimmedCategory,
      featured,
      orderIndex: Number(orderIndex) || 0,
      status: targetStatus,
      coverImageAssetId: coverAssetId
    };

    try {
      const url = mode === "create" ? "/api/admin/programs" : `/api/admin/programs/${initialData?.id}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          issues?: string[];
        };
        if (Array.isArray(data.issues) && data.issues.length > 0) {
          setErrorIssues(data.issues);
        }
        throw new Error(data.error || `Failed to ${mode} program`);
      }

      await res.json();
      startTransition(() => {
        router.push("/admin/programs");
        router.refresh();
      });
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "An unexpected error occurred while saving."
      );
      setConfirmPublishOpen(false);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-[#D9DEE2]">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/programs"
            className="p-2 border border-[#D9DEE2] rounded-lg text-[#081D2E] hover:bg-[#F7F7F7] transition-colors"
            title="Back to Programs"
          >
            <ChevronLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#081D2E]">
              {mode === "create" ? "Create Program" : "Edit Program"}
            </h1>
            <p className="text-xs sm:text-sm font-sans text-[#64717C] mt-0.5">
              {mode === "create"
                ? "Draft a new institutional program or initiative."
                : `Editing: ${initialData?.title || "Program"}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {status === "PUBLISHED" ? (
            <button
              type="button"
              onClick={() => submitForm(ContentStatus.ARCHIVED)}
              disabled={isPending}
              className="px-3.5 py-2 border border-[#D9DEE2] text-slate-700 text-xs sm:text-sm font-medium rounded-lg hover:bg-slate-100 hover:border-slate-400 hover:shadow-xs hover:-translate-y-px active:translate-y-0 transition-all duration-150 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Archive className="w-4 h-4" />
              <span>Archive</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => submitForm(ContentStatus.DRAFT)}
            disabled={isPending}
            className="px-4 py-2 border border-[#D9DEE2] bg-white text-[#081D2E] text-xs sm:text-sm font-medium rounded-lg hover:bg-[#FAF8F5] hover:border-[#0D2C49] hover:shadow-sm hover:-translate-y-px active:translate-y-0 transition-all duration-150 flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4 text-[#64717C]" />
            <span>{isPending ? "Saving..." : "Save Draft"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (status === "PUBLISHED") {
                submitForm(ContentStatus.PUBLISHED);
              } else {
                setConfirmPublishOpen(true);
              }
            }}
            disabled={isPending}
            className="px-4 py-2 bg-[#081D2E] text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-[#0D2C49] hover:shadow-md hover:-translate-y-px active:translate-y-0 transition-all duration-150 flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4 text-[#B09C4B]" />
            <span>{status === "PUBLISHED" ? "Update Published" : "Publish Program"}</span>
          </button>
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="bg-rose-50/70 border border-rose-300 rounded-xl p-4 flex items-start gap-3 text-xs sm:text-sm text-rose-900 animate-in fade-in shadow-2xs"
        >
          <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <p className="font-semibold text-rose-950">Validation Error</p>
            {errorIssues.length > 0 ? (
              <ul className="list-disc pl-4 space-y-0.5 text-xs sm:text-[13px] text-rose-900">
                {errorIssues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            ) : (
              <p>{formError}</p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-4 shadow-xs">
            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Program Title <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g. Strategic Security & Governance Dialogue"
                className="w-full px-3.5 py-2.5 text-base sm:text-lg font-serif font-medium text-[#081D2E] rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B] transition-colors"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Subtitle / Tagline
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Optional one-line contextual summary"
                className="w-full px-3.5 py-2 text-xs sm:text-sm font-sans text-[#081D2E] rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B] transition-colors"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
                  URL Slug <span className="text-rose-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsSlugManual(!isSlugManual)}
                  className="text-[11px] font-sans font-medium text-[#B09C4B] hover:text-[#081D2E] transition-colors"
                >
                  {isSlugManual ? "Auto-generate from title" : "Manual override"}
                </button>
              </div>
              <div className="relative flex items-center">
                <span className="pl-3.5 pr-1 text-xs font-mono text-[#64717C] select-none bg-[#F7F7F7] border border-r-0 border-[#D9DEE2] rounded-l-lg py-2">
                  /programs/
                </span>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setIsSlugManual(true);
                    setSlug(normalizeSlug(e.target.value));
                  }}
                  placeholder="program-slug"
                  className="flex-1 px-3 py-2 text-xs sm:text-sm font-mono text-[#081D2E] rounded-r-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B] transition-colors"
                  required
                />
              </div>
            </div>
          </div>

          <EditorialProgramEventAssistant
            entityType="PROGRAM"
            currentTitle={title}
            currentSlug={slug}
            currentShortSummary={subtitle}
            currentDescriptionHtml={descriptionHtml}
            categoryOrFormat={category}
            onApply={(updates) => {
              if (updates.title) handleTitleChange(updates.title);
              if (updates.slug) {
                setIsSlugManual(true);
                setSlug(normalizeSlug(updates.slug));
              }
              if (updates.shortSummary !== undefined) setSubtitle(updates.shortSummary);
              if (updates.descriptionHtml !== undefined) setDescriptionHtml(updates.descriptionHtml);
            }}
          />

          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
                Detailed Description & Overview <span className="text-rose-600">*</span>
              </label>
              <span className="text-[11px] font-sans text-[#64717C]">
                TipTap Rich Text
              </span>
            </div>
            <AdminRichTextEditor
              value={descriptionHtml}
              onChange={(html) => setDescriptionHtml(html)}
              placeholder="Provide a comprehensive description of the program..."
            />
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-4 shadow-xs">
            <h3 className="font-serif text-base font-medium text-[#081D2E] pb-2 border-b border-[#D9DEE2]">
              Classification & Settings
            </h3>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Category <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Category name"
                className="w-full px-3 py-2 text-xs sm:text-sm font-sans text-[#081D2E] rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
                required
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {CATEGORY_SUGGESTIONS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-2 py-0.5 rounded text-[11px] font-sans transition-all duration-150 cursor-pointer ${category === cat
                      ? "bg-[#081D2E] text-white"
                      : "bg-[#F7F7F7] border border-[#D9DEE2] text-[#64717C] hover:border-[#081D2E] hover:bg-white hover:text-[#081D2E]"
                      }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                  Order Index
                </label>
                <input
                  type="number"
                  value={orderIndex}
                  onChange={(e) => setOrderIndex(parseInt(e.target.value, 10) || 0)}
                  min={0}
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono text-[#081D2E] rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
                />
              </div>

              <div>
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                  Editorial Status
                </label>
                <div className="px-3 py-2 text-xs font-mono font-medium rounded-lg border border-[#D9DEE2] bg-[#F7F7F7] text-[#081D2E]">
                  {status}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-[#D9DEE2]">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="rounded border-[#D9DEE2] text-[#B09C4B] focus:ring-[#B09C4B] w-4 h-4"
                />
                <span className="text-xs font-sans font-medium text-[#081D2E] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#B09C4B]" />
                  <span>Feature on Homepage and Index</span>
                </span>
              </label>
            </div>
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-4 shadow-xs">
            <h3 className="font-serif text-base font-medium text-[#081D2E] pb-2 border-b border-[#D9DEE2]">
              Cover Media Asset
            </h3>

            <MediaAssetField
              field="program_cover"
              label="Program Cover Image"
              helperText="Approved folder: aipp/programs/covers. Recommended 16:9 ratio."
              assetId={coverAssetId}
              url={coverUrl}
              fileName={coverFileName}
              fileSize={coverFileSize}
              mimeType={coverMimeType}
              canViewMedia={canViewMedia}
              canUpload={canUpload}
              onSelectAsset={handleSelectCoverAsset}
              onClear={handleClearCover}
            />
          </div>
        </div>
      </div>

      {confirmPublishOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#081D2E]/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#D9DEE2] shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-serif text-lg font-medium text-[#081D2E]">
                  Publish Program Immediately?
                </h3>
                <p className="text-xs font-sans text-[#64717C]">
                  This program will become immediately visible to the public at{" "}
                  <span className="font-mono text-[#081D2E]">/programs/{slug}</span>.
                  Any associated published events will also become visible.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPublishOpen(false)}
                disabled={isPending}
                className="px-4 py-2 border border-[#D9DEE2] rounded-lg text-xs font-medium text-[#081D2E] hover:bg-[#FAF8F5] hover:border-[#0D2C49] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => submitForm(ContentStatus.PUBLISHED)}
                disabled={isPending}
                className="px-4 py-2 bg-[#081D2E] text-white rounded-lg text-xs font-medium hover:bg-[#0D2C49] hover:shadow-md hover:-translate-y-px active:translate-y-0 transition-all duration-150 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isPending && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm & Publish</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

