"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Save,
  Send,
  Archive,
  Trash2,
  ExternalLink,
  ChevronLeft,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Clock,
  Tag as TagIcon,
  X,
  Plus,
  HelpCircle,
  FileText,
  Lock,
  Globe
} from "lucide-react";
import { PerspectiveType, ContentStatus } from "@prisma/client";
import { normalizeSlug } from "@/lib/media/slug";
import MediaAssetField from "@/components/admin/media/MediaAssetField";
import PerspectiveRichTextEditor from "./PerspectiveRichTextEditor";
import { SelectedMediaAsset } from "@/lib/media/selection";
import EditorialPerspectiveStudio from "@/components/admin/ai/EditorialPerspectiveStudio";
import EditorialSeoSocialCard from "@/components/admin/ai/EditorialSeoSocialCard";

interface AuthorOption {
  id: string;
  name: string;
  affiliation?: string | null;
  position?: string | null;
}

interface PerspectiveFormData {
  id?: string;
  title: string;
  slug: string;
  type: PerspectiveType;
  excerpt: string;
  contentJson: Record<string, unknown>;
  contentHtml?: string | null;
  readingTimeMinutes: number;
  featured: boolean;
  status: ContentStatus;
  publishedAt?: string | null;
  scheduledAt?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  canonicalUrl?: string | null;
  authorId?: string | null;
  institutionalByline?: string | null;
  coverImageAssetId?: string | null;
  ogImageAssetId?: string | null;
  coverImageAsset?: {
    secureUrl: string;
    originalFilename: string;
    bytes: number;
    mimeType: string;
  } | null;
  ogImageAsset?: {
    secureUrl: string;
    originalFilename: string;
    bytes: number;
    mimeType: string;
  } | null;
  tags?: { id?: string; name: string; slug: string }[];
}

interface AdminPerspectiveFormProps {
  initialData?: PerspectiveFormData;
  mode: "create" | "edit";
  canViewMedia: boolean;
  canUpload: boolean;
}

const TYPE_OPTIONS: { label: string; value: PerspectiveType; desc: string }[] = [
  { label: "Commentary", value: "COMMENTARY", desc: "Short, sharp analytical reaction to current developments" },
  { label: "Policy Brief", value: "POLICY_BRIEF", desc: "Concise actionable policy assessment and recommendations" },
  { label: "Expert Perspective", value: "EXPERT_PERSPECTIVE", desc: "In-depth thematic essay by academic or domain fellow" },
  { label: "Institutional Statement", value: "INSTITUTIONAL_STATEMENT", desc: "Official position or announcement on behalf of AIPP" },
  { label: "Blog Post", value: "BLOG_POST", desc: "Informal research note, event summary, or dispatch" }
];

export default function AdminPerspectiveForm({
  initialData,
  mode,
  canViewMedia,
  canUpload
}: AdminPerspectiveFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle] = useState(initialData?.title || "");
  const [slug, setSlug] = useState(initialData?.slug || "");
  const [isSlugManual, setIsSlugManual] = useState(Boolean(initialData?.slug));
  const [type, setType] = useState<PerspectiveType>(initialData?.type || "COMMENTARY");
  const [excerpt, setExcerpt] = useState(initialData?.excerpt || "");
  const [contentJson, setContentJson] = useState<Record<string, unknown>>(
    initialData?.contentJson || { type: "doc", content: [{ type: "paragraph" }] }
  );
  const [contentHtml, setContentHtml] = useState<string>(initialData?.contentHtml || "");
  const [readingTime, setReadingTime] = useState<number>(initialData?.readingTimeMinutes || 5);
  const [featured, setFeatured] = useState<boolean>(initialData?.featured || false);
  const [status, setStatus] = useState<ContentStatus>(initialData?.status || "DRAFT");
  const [authorId, setAuthorId] = useState<string>(initialData?.authorId || "");
  const [institutionalByline, setInstitutionalByline] = useState<string>(initialData?.institutionalByline || "");
  const [seoTitle, setSeoTitle] = useState<string>(initialData?.seoTitle || "");
  const [seoDescription, setSeoDescription] = useState<string>(initialData?.seoDescription || "");
  const [canonicalUrl, setCanonicalUrl] = useState<string>(initialData?.canonicalUrl || "");

  const [coverAssetId, setCoverAssetId] = useState<string | null>(initialData?.coverImageAssetId || null);
  const [coverUrl, setCoverUrl] = useState<string>(initialData?.coverImageAsset?.secureUrl || "");
  const [coverFilename, setCoverFilename] = useState<string>(initialData?.coverImageAsset?.originalFilename || "");
  const [coverBytes, setCoverBytes] = useState<number | undefined>(initialData?.coverImageAsset?.bytes);
  const [coverMime, setCoverMime] = useState<string | undefined>(initialData?.coverImageAsset?.mimeType);

  const [ogAssetId, setOgAssetId] = useState<string | null>(initialData?.ogImageAssetId || null);
  const [ogUrl, setOgUrl] = useState<string>(initialData?.ogImageAsset?.secureUrl || "");
  const [ogFilename, setOgFilename] = useState<string>(initialData?.ogImageAsset?.originalFilename || "");
  const [ogBytes, setOgBytes] = useState<number | undefined>(initialData?.ogImageAsset?.bytes);
  const [ogMime, setOgMime] = useState<string | undefined>(initialData?.ogImageAsset?.mimeType);

  const [tags, setTags] = useState<string[]>(
    initialData?.tags?.map((t) => t.name) || []
  );
  const [newTagInput, setNewTagInput] = useState("");

  const [authors, setAuthors] = useState<AuthorOption[]>([]);
  const [loadingAuthors, setLoadingAuthors] = useState(true);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [selectedEditorText, setSelectedEditorText] = useState("");
  const [pendingSelectionReplacement, setPendingSelectionReplacement] = useState<{
    token: number;
    html: string;
  } | null>(null);

  useEffect(() => {
    async function loadAuthors() {
      try {
        const res = await fetch("/api/authors?limit=100");
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.authors)) {
            setAuthors(data.authors);
          }
        }
      } catch {
      } finally {
        setLoadingAuthors(false);
      }
    }
    loadAuthors();
  }, []);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!isSlugManual && mode === "create") {
      setSlug(normalizeSlug(val));
    }
  };

  const handleContentChange = (json: Record<string, unknown>, html: string) => {
    setContentJson(json);
    setContentHtml(html);

    const text = html.replace(/<[^>]+>/g, " ").trim();
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    const computed = Math.max(1, Math.ceil(wordCount / 200));
    setReadingTime(computed);
  };

  const handleAddTag = () => {
    const trimmed = newTagInput.trim().replace(/^#/, "");
    if (trimmed && !tags.includes(trimmed)) {
      setTags([...tags, trimmed]);
      setNewTagInput("");
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const handleSelectCover = (asset: SelectedMediaAsset) => {
    setCoverAssetId(asset.id);
    setCoverUrl(asset.secureUrl);
    setCoverFilename(asset.originalFilename);
    setCoverBytes(asset.bytes);
    setCoverMime(asset.mimeType);
  };

  const handleClearCover = () => {
    setCoverAssetId(null);
    setCoverUrl("");
    setCoverFilename("");
    setCoverBytes(undefined);
    setCoverMime(undefined);
  };

  const handleSelectOg = (asset: SelectedMediaAsset) => {
    setOgAssetId(asset.id);
    setOgUrl(asset.secureUrl);
    setOgFilename(asset.originalFilename);
    setOgBytes(asset.bytes);
    setOgMime(asset.mimeType);
  };

  const handleClearOg = () => {
    setOgAssetId(null);
    setOgUrl("");
    setOgFilename("");
    setOgBytes(undefined);
    setOgMime(undefined);
  };

  const validateForm = () => {
    if (title.trim().length < 3) {
      setErrorMsg("Title must be at least 3 characters.");
      return false;
    }
    if (excerpt.trim().length < 5) {
      setErrorMsg("Excerpt must be at least 5 characters.");
      return false;
    }
    return true;
  };

  const handleSubmit = async (targetStatus?: ContentStatus) => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!validateForm()) return;

    const finalStatus = targetStatus || status;

    const payload = {
      title: title.trim(),
      slug: slug.trim() || undefined,
      type,
      excerpt: excerpt.trim(),
      contentJson,
      contentHtml,
      readingTimeMinutes: Math.max(1, readingTime),
      featured,
      status: finalStatus,
      authorId: authorId ? authorId : null,
      institutionalByline: institutionalByline.trim() || null,
      coverImageAssetId: coverAssetId || null,
      ogImageAssetId: ogAssetId || null,
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
      canonicalUrl: canonicalUrl.trim() || null,
      tagNames: tags
    };

    startTransition(async () => {
      try {
        const url = mode === "create"
          ? "/api/admin/perspectives"
          : `/api/admin/perspectives/${initialData?.id}`;
        const method = mode === "create" ? "POST" : "PATCH";

        const res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });

        const data = await res.json();

        if (!res.ok) {
          setErrorMsg(data.error || "Failed to save perspective.");
          return;
        }

        setStatus(finalStatus);
        setSuccessMsg(
          finalStatus === "PUBLISHED"
            ? "Perspective published successfully!"
            : "Perspective draft saved successfully!"
        );

        if (mode === "create" && data.id) {
          setTimeout(() => {
            router.push(`/admin/perspectives/${data.id}/edit`);
          }, 800);
        } else {
          router.refresh();
        }
      } catch {
        setErrorMsg("Network error occurred while saving.");
      }
    });
  };

  const handleDelete = async () => {
    if (!initialData?.id) return;

    startTransition(async () => {
      try {
        const res = await fetch(`/api/admin/perspectives/${initialData.id}`, {
          method: "DELETE"
        });
        if (res.ok) {
          router.push("/admin/perspectives");
        } else {
          const data = await res.json();
          setErrorMsg(data.error || "Failed to delete perspective.");
          setConfirmDeleteOpen(false);
        }
      } catch {
        setErrorMsg("Failed to delete perspective.");
        setConfirmDeleteOpen(false);
      }
    });
  };

  const currentSlug = slug || normalizeSlug(title);

  return (
    <div className="space-y-6 pb-16">
      <div className="bg-white rounded-xl border border-[#D9DEE2] shadow-xs p-5 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-sans text-[#64717C]">
            <Link
              href="/admin/perspectives"
              className="hover:text-[#0D2C49] flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> All Perspectives
            </Link>
            <span>/</span>
            <span className="text-[#081D2E] font-medium">
              {mode === "create" ? "New Perspective" : "Edit Perspective"}
            </span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#081D2E] tracking-tight">
            {title.trim() ? title : mode === "create" ? "Untitled Perspective" : "Edit Perspective"}
          </h1>
          <div className="flex items-center gap-2 pt-1">
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold uppercase tracking-wider flex items-center gap-1 ${
                status === "PUBLISHED"
                  ? "bg-emerald-100 text-emerald-800"
                  : status === "ARCHIVED"
                  ? "bg-gray-100 text-gray-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {status === "PUBLISHED" ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <Clock className="w-3 h-3" />
              )}
              {status}
            </span>
            <span className="text-xs font-sans text-[#64717C]">
              Est. reading time: {readingTime} min
            </span>
            {featured && (
              <span className="px-2 py-0.5 rounded-full bg-[#B09C4B]/20 text-[#081D2E] text-[10px] font-sans font-semibold uppercase tracking-wider flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-[#B09C4B]" /> Featured
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {currentSlug && (
            <a
              href={`/api/perspectives/${currentSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 text-xs font-sans font-medium text-[#081D2E] bg-white border border-[#D9DEE2] rounded-lg hover:bg-[#F7F7F7] transition-colors flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#64717C]" /> Preview
            </a>
          )}

          <button
            type="button"
            onClick={() => handleSubmit("DRAFT")}
            disabled={isPending}
            className="px-4 py-2 text-xs font-sans font-medium text-[#081D2E] bg-white border border-[#D9DEE2] rounded-lg hover:bg-[#F7F7F7] disabled:opacity-50 transition-colors flex items-center gap-1.5 shadow-2xs"
          >
            <Save className="w-3.5 h-3.5 text-[#64717C]" /> Save Draft
          </button>

          {status !== "PUBLISHED" ? (
            <button
              type="button"
              onClick={() => setConfirmPublishOpen(true)}
              disabled={isPending}
              className="px-4 py-2 text-xs font-sans font-medium text-white bg-[#0D2C49] rounded-lg hover:bg-[#081D2E] disabled:opacity-50 transition-colors flex items-center gap-1.5 shadow-2xs"
            >
              <Send className="w-3.5 h-3.5 text-[#B09C4B]" /> Publish
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSubmit("PUBLISHED")}
              disabled={isPending}
              className="px-4 py-2 text-xs font-sans font-medium text-white bg-[#0D2C49] rounded-lg hover:bg-[#081D2E] disabled:opacity-50 transition-colors flex items-center gap-1.5 shadow-2xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Update Published
            </button>
          )}

          {status === "PUBLISHED" && (
            <button
              type="button"
              onClick={() => handleSubmit("ARCHIVED")}
              disabled={isPending}
              className="px-3.5 py-2 text-xs font-sans font-medium text-[#64717C] bg-white border border-[#D9DEE2] rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-1.5"
              title="Archive perspective"
            >
              <Archive className="w-3.5 h-3.5" /> Archive
            </button>
          )}

          {mode === "edit" && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={isPending}
              className="p-2 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors"
              title="Delete perspective"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-sm font-sans">
            <p className="font-semibold">Error saving perspective</p>
            <p className="text-xs text-rose-800 mt-0.5">{errorMsg}</p>
          </div>
          <button
            onClick={() => setErrorMsg(null)}
            className="ml-auto text-rose-500 hover:text-rose-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-4 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div className="text-sm font-sans font-medium">{successMsg}</div>
          <button
            onClick={() => setSuccessMsg(null)}
            className="ml-auto text-emerald-500 hover:text-emerald-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-xl border border-[#D9DEE2] p-5 sm:p-6 space-y-4 shadow-xs">
            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Article Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g. Strategic Imperatives in Post-Quantum Cryptography"
                maxLength={200}
                className="w-full px-3.5 py-2.5 text-base font-serif bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B] transition-colors"
              />
              <div className="flex justify-between items-center text-[11px] font-sans text-[#64717C] mt-1">
                <span>Core headline displayed across editorial feeds and previews</span>
                <span>{title.length}/200</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
                  URL Slug
                </label>
                <button
                  type="button"
                  onClick={() => setIsSlugManual(!isSlugManual)}
                  className="text-[11px] font-sans text-[#B09C4B] hover:underline"
                >
                  {isSlugManual ? "Auto-generate from title" : "Edit slug manually"}
                </button>
              </div>
              <div className="flex items-center rounded-lg border border-[#D9DEE2] bg-[#F7F7F7] overflow-hidden focus-within:border-[#B09C4B]">
                <span className="px-3 text-xs font-mono text-[#64717C] select-none">
                  /perspectives/
                </span>
                <input
                  type="text"
                  value={slug}
                  disabled={!isSlugManual && mode === "create"}
                  onChange={(e) => {
                    setIsSlugManual(true);
                    setSlug(normalizeSlug(e.target.value));
                  }}
                  placeholder="article-slug"
                  className="flex-1 px-3 py-2 text-xs font-mono bg-white focus:outline-hidden"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Executive Excerpt <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="A concise synopsis introducing the central thesis or policy findings..."
                className="w-full px-3.5 py-2.5 text-sm font-sans bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B] transition-colors"
              />
              <div className="flex justify-between items-center text-[11px] font-sans text-[#64717C] mt-1">
                <span>Displayed on index cards, search results, and Open Graph previews</span>
                <span>{excerpt.length}/500</span>
              </div>
            </div>
          </div>

          <EditorialPerspectiveStudio
            perspectiveType={type}
            currentTitle={title}
            currentExcerpt={excerpt}
            currentContentHtml={contentHtml}
            currentTags={tags}
            selectedText={selectedEditorText}
            onApplyDraftOrRevision={(updates) => {
              if (updates.replaceSelectionOnly && updates.contentHtml) {
                setPendingSelectionReplacement({
                  token: Date.now(),
                  html: updates.contentHtml
                });
                return;
              }
              if (updates.title) {
                handleTitleChange(updates.title);
              }
              if (updates.excerpt) {
                setExcerpt(updates.excerpt);
              }
              if (updates.contentJson && updates.contentHtml !== undefined) {
                handleContentChange(updates.contentJson, updates.contentHtml);
              }
              if (updates.tags) {
                setTags(updates.tags);
              }
            }}
          />

          <div className="bg-white rounded-xl border border-[#D9DEE2] p-5 sm:p-6 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
                  Editorial Content <span className="text-rose-500">*</span>
                </label>
                <p className="text-xs font-sans text-[#64717C] mt-0.5">
                  TipTap rich-text editor saving canonical ProseMirror JSON
                </p>
              </div>
              <span className="text-xs font-mono text-[#64717C]">
                {readingTime} min read
              </span>
            </div>

            <PerspectiveRichTextEditor
              value={contentJson}
              onChange={handleContentChange}
              onSelectionTextChange={setSelectedEditorText}
              pendingSelectionReplacement={pendingSelectionReplacement}
            />
          </div>

          <div className="bg-white rounded-xl border border-[#D9DEE2] p-5 sm:p-6 space-y-4 shadow-xs">
            <h2 className="text-sm font-sans font-semibold uppercase tracking-wider text-[#081D2E] flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#B09C4B]" /> SEO & Social Metadata
            </h2>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1">
                SEO Meta Title
              </label>
              <input
                type="text"
                value={seoTitle || ""}
                onChange={(e) => setSeoTitle(e.target.value)}
                maxLength={200}
                placeholder="Custom browser tab title (defaults to headline if empty)"
                className="w-full px-3 py-2 text-xs font-sans bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
              />
              <div className="text-right text-[11px] font-sans text-[#64717C] mt-1">
                {(seoTitle || "").length}/200
              </div>
            </div>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1">
                SEO Meta Description
              </label>
              <textarea
                value={seoDescription || ""}
                onChange={(e) => setSeoDescription(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder="Custom search snippet description (defaults to excerpt if empty)"
                className="w-full px-3 py-2 text-xs font-sans bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
              />
              <div className="text-right text-[11px] font-sans text-[#64717C] mt-1">
                {(seoDescription || "").length}/500
              </div>
            </div>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1">
                Canonical URL
              </label>
              <input
                type="url"
                value={canonicalUrl || ""}
                onChange={(e) => setCanonicalUrl(e.target.value)}
                placeholder="https://aipp.org/perspectives/example"
                className="w-full px-3 py-2 text-xs font-sans bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
              />
            </div>

            <EditorialSeoSocialCard
              entityType="PERSPECTIVE"
              title={title}
              summaryOrExcerpt={excerpt}
              bodyText={contentHtml.replace(/<[^>]+>/g, " ").trim()}
              currentSlug={slug}
              currentSeoTitle={seoTitle || ""}
              currentSeoDescription={seoDescription || ""}
              canonicalUrl={
                canonicalUrl?.trim() ||
                (slug.trim() ? `https://aipp.org.pk/perspectives/${slug.trim()}` : undefined)
              }
              focusKeywords={tags}
              onApplySeo={(accepted) => {
                if (accepted.seoTitle !== undefined) setSeoTitle(accepted.seoTitle);
                if (accepted.seoDescription !== undefined) setSeoDescription(accepted.seoDescription);
                if (accepted.slug) {
                  setIsSlugManual(true);
                  setSlug(normalizeSlug(accepted.slug));
                }
              }}
            />
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-[#D9DEE2] p-5 space-y-4 shadow-xs">
            <h2 className="text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
              Classification & Type
            </h2>

            <div>
              <label className="block text-xs font-sans text-[#64717C] mb-1.5">
                Perspective Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as PerspectiveType)}
                className="w-full px-3 py-2 text-xs font-sans bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
              >
                {TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] font-sans text-[#64717C] mt-1">
                {TYPE_OPTIONS.find((o) => o.value === type)?.desc}
              </p>
            </div>

            <div className="pt-2 border-t border-[#D9DEE2]">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="w-4 h-4 rounded text-[#0D2C49] focus:ring-[#B09C4B] border-[#D9DEE2]"
                />
                <span className="text-xs font-sans font-medium text-[#081D2E] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#B09C4B]" /> Feature prominently on homepage & hero feeds
                </span>
              </label>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#D9DEE2] p-5 space-y-4 shadow-xs">
            <h2 className="text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
              Attribution & Authorship
            </h2>

            <div>
              <label className="block text-xs font-sans text-[#64717C] mb-1.5">
                Primary Author / Scholar
              </label>
              <select
                value={authorId}
                onChange={(e) => setAuthorId(e.target.value)}
                disabled={loadingAuthors}
                className="w-full px-3 py-2 text-xs font-sans bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B] disabled:opacity-50"
              >
                <option value="">-- No specific individual author --</option>
                {authors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} {a.position ? `(${a.position})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-sans text-[#64717C] mb-1.5">
                Institutional Byline
              </label>
              <input
                type="text"
                value={institutionalByline}
                onChange={(e) => setInstitutionalByline(e.target.value)}
                maxLength={200}
                placeholder="e.g. AIPP Security Taskforce"
                className="w-full px-3 py-2 text-xs font-sans bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
              />
              <p className="text-[11px] font-sans text-[#64717C] mt-1">
                Custom editorial attribution for collective or taskforce papers
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#D9DEE2] p-5 space-y-4 shadow-xs">
            <h2 className="text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
              Media Imagery
            </h2>

            <MediaAssetField
              field="perspective_cover"
              label="Article Cover Thumbnail"
              assetId={coverAssetId}
              url={coverUrl}
              fileName={coverFilename}
              fileSize={coverBytes}
              mimeType={coverMime}
              canViewMedia={canViewMedia}
              canUpload={canUpload}
              onSelectAsset={handleSelectCover}
              onClear={handleClearCover}
            />

            <div className="pt-2 border-t border-[#D9DEE2]">
              <MediaAssetField
                field="perspective_og"
                label="Social Sharing (Open Graph)"
                assetId={ogAssetId}
                url={ogUrl}
                fileName={ogFilename}
                fileSize={ogBytes}
                mimeType={ogMime}
                canViewMedia={canViewMedia}
                canUpload={canUpload}
                onSelectAsset={handleSelectOg}
                onClear={handleClearOg}
              />
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#D9DEE2] p-5 space-y-4 shadow-xs">
            <h2 className="text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] flex items-center gap-1.5">
              <TagIcon className="w-3.5 h-3.5 text-[#B09C4B]" /> Topic Tags
            </h2>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Add tag (e.g. AI Governance)..."
                className="flex-1 px-3 py-1.5 text-xs font-sans bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
              />
              <button
                type="button"
                onClick={handleAddTag}
                className="px-3 py-1.5 bg-[#0D2C49] text-white rounded-lg text-xs font-sans font-medium hover:bg-[#081D2E] transition-colors"
              >
                Add
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 min-h-[40px]">
              {tags.length === 0 ? (
                <span className="text-xs font-sans text-[#64717C] italic">
                  No tags added yet.
                </span>
              ) : (
                tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#F7F7F7] border border-[#D9DEE2] rounded-full text-xs font-sans text-[#081D2E]"
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      className="text-[#64717C] hover:text-rose-600 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {confirmPublishOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#D9DEE2] max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-[#0D2C49]">
              <Send className="w-5 h-5 text-[#B09C4B]" />
              <h3 className="font-serif text-lg font-medium text-[#081D2E]">
                Publish Perspective?
              </h3>
            </div>
            <p className="text-xs font-sans text-[#64717C] leading-relaxed">
              This will make &ldquo;{title}&rdquo; publicly accessible on the AIPP website immediately.
              It will appear in perspectives feeds, public search, and social sharing previews.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPublishOpen(false)}
                className="px-4 py-2 text-xs font-sans font-medium text-[#081D2E] bg-white border border-[#D9DEE2] rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmPublishOpen(false);
                  handleSubmit("PUBLISHED");
                }}
                disabled={isPending}
                className="px-4 py-2 text-xs font-sans font-medium text-white bg-[#0D2C49] rounded-lg hover:bg-[#081D2E]"
              >
                Confirm & Publish
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-rose-200 max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <Trash2 className="w-5 h-5" />
              <h3 className="font-serif text-lg font-medium text-[#081D2E]">
                Delete Perspective?
              </h3>
            </div>
            <p className="text-xs font-sans text-[#64717C] leading-relaxed">
              Are you sure you want to delete &ldquo;{title}&rdquo;? This action cannot be undone.
              Media assets associated with this article will remain safely in the media catalog.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 text-xs font-sans font-medium text-[#081D2E] bg-white border border-[#D9DEE2] rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isPending}
                className="px-4 py-2 text-xs font-sans font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
