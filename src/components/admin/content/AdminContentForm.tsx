"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Save,
  Send,
  Eye,
  History,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RotateCcw,
  Sparkles,
  FileText,
  X,
  ExternalLink,
  ChevronDown,
  Layers,
  Archive
} from "lucide-react";
import AdminRichTextEditor from "@/components/admin/shared/AdminRichTextEditor";
import MediaAssetField from "@/components/admin/media/MediaAssetField";
import { SelectedMediaAsset } from "@/lib/media/selection";

interface FormAdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface HistoryRevision {
  id: string;
  publishedVersion: number;
  contentJson: Record<string, unknown>;
  changeSummary?: string | null;
  restoredFromVersion?: number | null;
  publishedAt: string;
  publishedBy?: { id: string; name: string; email: string } | null;
}

interface InitialContentItem {
  id: string;
  key: string;
  group: string;
  description: string;
  publishedVersion: number;
  publishedJson: Record<string, unknown> | null;
  publishedAt?: string | null;
  draftVersion: number;
  draftJson: Record<string, unknown>;
  draftUpdatedAt: string;
  lockVersion: number;
  history: HistoryRevision[];
}

function readStringField(
  source: Record<string, unknown> | null | undefined,
  key: string
): string {
  const value = source?.[key];
  return typeof value === "string" ? value : "";
}

interface AdminContentFormProps {
  mode: "create" | "edit";
  user: FormAdminUser;
  initialItem?: InitialContentItem;
}

const PRESETS = [
  {
    key: "about.hero",
    group: "about",
    description: "About Page: Hero title, narrative, and CTA links",
    sample: {
      eyebrow: "About the Institute",
      heading: "Women shaping diplomacy, policy, and public action.",
      bodyHtml: "<p>The Athena Institute for Political Praxis connects rigorous policy research, strategic negotiation training, and public advocacy to ensure women hold decisive mandates in global governance.</p>",
      primaryActionLabel: "Discover AIPP",
      primaryActionHref: "#who-we-are",
      secondaryActionLabel: "What We Offer",
      secondaryActionHref: "/what-we-offer"
    }
  },
  {
    key: "about.who_we_are",
    group: "about",
    description: "About Page: Who We Are narrative and Founder profile",
    sample: {
      eyebrow: "Who We Are",
      heading: "A non-partisan institute for serious ideas and decisive representation.",
      bodyHtml: "<p>Founded by <strong>Tayyaba Atiq</strong>, the Athena Institute for Political Praxis (AIPP) operates at the intersection of international policy research, diplomatic simulation, and strategic advocacy.</p><p>We believe global governance becomes more stable, accountable, and durable when women participate directly in the design and execution of foreign policy.</p>",
      founderName: "Tayyaba Atiq",
      founderTitle: "Founder, Athena Institute for Political Praxis",
      founderBio: "Leading AIPP's institutional mission to elevate women across diplomatic affairs, statecraft, empirical policy research, and multilateral decision-making worldwide."
    }
  },
  {
    key: "about.mission_vision",
    group: "about",
    description: "About Page: Mission & Vision core mandates",
    sample: {
      eyebrow: "Purpose & Horizon",
      heading: "The mandate driving our institutional praxis.",
      missionTitle: "To equip and elevate women leaders with the empirical evidence, crisis simulation tools, and public platforms needed to resolve complex international security challenges.",
      missionBody: "We advance systemic inclusion across bilateral delegations, treaty negotiations, and diplomatic ministries worldwide—moving women's leadership from token representation to decisive mandate.",
      visionTitle: "A global governance architecture where women hold equal, decisive authority in international diplomacy, peacebuilding, and multilateral statecraft.",
      visionBody: "Grounded in the proven empirical principle that multilateral agreements are 35% more durable and conflict resolution is significantly more lasting when women lead negotiation delegations."
    }
  },
  {
    key: "about.approach",
    group: "about",
    description: "About Page: Methodology, inquiry, and practice pillars",
    sample: {
      eyebrow: "Methodology & Practice",
      heading: "How we translate evidence into diplomatic impact.",
      subtitle: "AIPP operates across three interconnected disciplines, ensuring that research informs crisis preparation, and crisis preparation translates into institutional policy."
    }
  },
  {
    key: "contact.info",
    group: "contact",
    description: "Contact Page: Secretariat credentials and liaisons",
    sample: {
      eyebrow: "Official Communications",
      heading: "Contact the Executive Secretariat",
      inquiriesEmail: "contact@aipp.org.pk",
      liaisonOffices: "Geneva & Washington, D.C.",
      secretariatNotes: "Diplomatic correspondence, bilateral simulation partnerships, and media briefing requests are processed according to institutional protocol."
    }
  },
  {
    key: "home.hero",
    group: "home",
    description: "Homepage: Flagship statement and introduction",
    sample: {
      eyebrow: "Diplomatic Leadership",
      heading: "Empowering Women in Global Governance",
      bodyHtml: "<p>Advancing international statecraft, crisis simulation, and strategic policy research led by women diplomats and policy architects.</p>"
    }
  }
];

export default function AdminContentForm({
  mode,
  user,
  initialItem
}: AdminContentFormProps) {
  const router = useRouter();

  const canViewMedia = user.role === "SUPER_ADMIN" || user.role === "EDITOR";
  const canUpload = user.role === "SUPER_ADMIN" || user.role === "EDITOR";

  const [key, setKey] = useState(initialItem?.key || "");
  const [group, setGroup] = useState(initialItem?.group || "about");
  const [description, setDescription] = useState(initialItem?.description || "");

  const [draftJson, setDraftJson] = useState<Record<string, unknown>>(
    initialItem?.draftJson || {
      eyebrow: "",
      heading: "",
      bodyHtml: "",
      primaryActionLabel: "",
      primaryActionHref: "",
      secondaryActionLabel: "",
      secondaryActionHref: ""
    }
  );

  const [coverImageAssetId, setCoverImageAssetId] = useState<string | null>(
    typeof initialItem?.draftJson?.coverImageAssetId === "string"
      ? initialItem.draftJson.coverImageAssetId
      : null
  );
  const [coverImageUrl, setCoverImageUrl] = useState<string>(
    readStringField(initialItem?.draftJson, "coverImageUrl")
  );
  const [coverImageFileName, setCoverImageFileName] = useState<string>(
    readStringField(initialItem?.draftJson, "coverImageFileName")
  );

  const [lockVersion, setLockVersion] = useState(initialItem?.lockVersion || 1);
  const [publishedVersion, setPublishedVersion] = useState(initialItem?.publishedVersion || 0);
  const [draftVersion, setDraftVersion] = useState(initialItem?.draftVersion || 1);
  const [history, setHistory] = useState<HistoryRevision[]>(initialItem?.history || []);

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [showPublishModal, setShowPublishModal] = useState(false);
  const [changeSummary, setChangeSummary] = useState("");
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [restoreCandidate, setRestoreCandidate] = useState<HistoryRevision | null>(null);

  const handleApplyPreset = (presetKey: string) => {
    const found = PRESETS.find((p) => p.key === presetKey);
    if (!found) return;
    setKey(found.key);
    setGroup(found.group);
    setDescription(found.description);
    setDraftJson(found.sample);
  };

  const handleFieldChange = (fieldName: string, value: unknown) => {
    setDraftJson((prev) => ({
      ...prev,
      [fieldName]: value
    }));
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);

    const payloadDraft = {
      ...draftJson,
      coverImageAssetId,
      coverImageUrl,
      coverImageFileName
    };

    try {
      if (mode === "create") {
        const res = await fetch("/api/admin/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: key.trim(),
            group: group.trim(),
            description: description.trim() || null,
            draftJson: payloadDraft
          })
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Failed to create content section");
        }

        const data = await res.json();
        router.push(`/admin/content/${data.id}/edit`);
        return;
      }

      if (!initialItem) return;

      const res = await fetch(`/api/admin/content/${initialItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: description.trim() || null,
          draftJson: payloadDraft,
          expectedLockVersion: lockVersion
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to update draft");
      }

      const updated = await res.json();
      setLockVersion(updated.lockVersion);
      setDraftVersion(updated.draftVersion);
      setSuccess("Draft saved successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!initialItem) return;
    setPublishing(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/admin/content/${initialItem.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          changeSummary: changeSummary.trim() || null,
          expectedLockVersion: lockVersion
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Publishing failed");
      }

      const updated = await res.json();
      setLockVersion(updated.lockVersion);
      setPublishedVersion(updated.publishedVersion);
      setShowPublishModal(false);
      setChangeSummary("");
      setSuccess(`Published as version ${updated.publishedVersion}.`);

      const refreshRes = await fetch(`/api/admin/content/${initialItem.id}`);
      if (refreshRes.ok) {
        const fullItem = await refreshRes.json();
        setHistory(fullItem.history || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publishing failed");
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    if (!initialItem) return;
    if (!confirm("Are you sure you want to unpublish this content? Public pages will revert to default institutional fallbacks.")) {
      return;
    }

    setUnpublishing(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/admin/content/${initialItem.id}/unpublish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedLockVersion: lockVersion
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Unpublish failed");
      }

      const updated = await res.json();
      setLockVersion(updated.lockVersion);
      setPublishedVersion(0);
      setSuccess("Content section has been unpublished.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unpublish failed");
    } finally {
      setUnpublishing(false);
    }
  };

  const handleRestore = async () => {
    if (!initialItem || !restoreCandidate) return;
    setRestoring(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/admin/content/${initialItem.id}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetVersion: restoreCandidate.publishedVersion,
          changeSummary: `Restored historical revision v${restoreCandidate.publishedVersion}`,
          expectedLockVersion: lockVersion
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Version restoration failed");
      }

      const updated = await res.json();
      setLockVersion(updated.lockVersion);
      setPublishedVersion(updated.publishedVersion);
      setDraftVersion(updated.draftVersion);
      setDraftJson(updated.draftJson);
      setCoverImageAssetId(updated.draftJson?.coverImageAssetId || null);
      setCoverImageUrl(updated.draftJson?.coverImageUrl || "");
      setCoverImageFileName(updated.draftJson?.coverImageFileName || "");
      setRestoreCandidate(null);
      setShowHistoryModal(false);
      setSuccess(`Restored version v${restoreCandidate.publishedVersion} as active v${updated.publishedVersion}.`);

      const refreshRes = await fetch(`/api/admin/content/${initialItem.id}`);
      if (refreshRes.ok) {
        const fullItem = await refreshRes.json();
        setHistory(fullItem.history || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restoration failed");
    } finally {
      setRestoring(false);
    }
  };

  const previewUrl = group === "about" ? "/about?preview=true" : group === "contact" ? "/contact?preview=true" : "/?preview=true";

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#D9DEE2]">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/content"
            className="p-2 rounded-lg text-slate-500 hover:text-[#081D2E] hover:bg-slate-100 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-[#B09C4B]">
                {mode === "create" ? "New Section" : "Content Editor"}
              </span>
              {publishedVersion > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[9px] font-sans font-semibold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Published v{publishedVersion}
                </span>
              )}
            </div>
            <h1 className="font-serif text-2xl font-semibold text-[#081D2E] tracking-tight">
              {mode === "create" ? "Initialize Content Section" : `Edit Section: ${key}`}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mode === "edit" && (
            <>
              <button
                type="button"
                onClick={() => setShowHistoryModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans font-medium text-slate-700 bg-white border border-[#D9DEE2] hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-slate-500" />
                <span>Revisions ({history.length})</span>
              </button>

              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans font-medium text-slate-700 bg-white border border-[#D9DEE2] hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-[#B09C4B]" />
                <span>Preview Draft ↗</span>
              </a>

              {publishedVersion > 0 && (
                <button
                  type="button"
                  onClick={handleUnpublish}
                  disabled={unpublishing}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Unpublish</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={saving || publishing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 text-slate-600" />
            <span>{saving ? "Saving..." : "Save Draft"}</span>
          </button>

          {mode === "edit" && (
            <button
              type="button"
              onClick={() => setShowPublishModal(true)}
              disabled={publishing || saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-semibold text-white bg-[#0D2C49] hover:bg-[#081D2E] transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
            >
              <Send className="w-3.5 h-3.5 text-[#B09C4B]" />
              <span>Publish Live</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-sans flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-sans flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {mode === "create" && (
        <div className="bg-slate-50 border border-[#D9DEE2] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-sans font-semibold text-[#081D2E]">
              Quick-Start Template Presets:
            </span>
            <span className="text-[11px] text-slate-500">
              Select an institutional page section to prefill fields
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => handleApplyPreset(p.key)}
                className="px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-white border border-[#D9DEE2] hover:border-[#B09C4B] hover:text-[#0D2C49] transition-colors cursor-pointer"
              >
                {p.key}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        <div className="md:col-span-8 space-y-6">
          <div className="bg-white border border-[#D9DEE2] rounded-2xl p-6 shadow-2xs space-y-5">
            <h2 className="font-serif text-lg font-semibold text-[#081D2E] border-b border-[#D9DEE2] pb-3">
              Section Identifiers
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                  Unique Key <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  disabled={mode === "edit"}
                  placeholder="e.g. about.hero or contact.info"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B] disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                  Content Group <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                  disabled={mode === "edit"}
                  placeholder="e.g. about, home, contact"
                  className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B] disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                Internal Description / Context
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief administrative description of where this block renders"
                className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B]"
              />
            </div>
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-2xl p-6 shadow-2xs space-y-5">
            <h2 className="font-serif text-lg font-semibold text-[#081D2E] border-b border-[#D9DEE2] pb-3">
              Editorial Content Fields
            </h2>

            <div className="space-y-1.5">
              <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                Eyebrow Marker Text
              </label>
              <input
                type="text"
                value={readStringField(draftJson, "eyebrow")}
                onChange={(e) => handleFieldChange("eyebrow", e.target.value)}
                placeholder="e.g. About the Institute or Purpose & Horizon"
                className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                Main Display Headline
              </label>
              <input
                type="text"
                value={readStringField(draftJson, "heading")}
                onChange={(e) => handleFieldChange("heading", e.target.value)}
                placeholder="Primary section headline"
                className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                Lead Narrative / Subtitle
              </label>
              <textarea
                rows={3}
                value={readStringField(draftJson, "subtitle") || readStringField(draftJson, "lead")}
                onChange={(e) => handleFieldChange("subtitle", e.target.value)}
                placeholder="Introductory paragraph or supporting narrative"
                className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                Body Narrative (Rich Text)
              </label>
              <AdminRichTextEditor
                value={readStringField(draftJson, "bodyHtml")}
                onChange={(html: string) => handleFieldChange("bodyHtml", html)}
              />
            </div>
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-2xl p-6 shadow-2xs space-y-5">
            <h2 className="font-serif text-lg font-semibold text-[#081D2E] border-b border-[#D9DEE2] pb-3">
              Action Links &amp; Buttons
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                  Primary Button Label
                </label>
                <input
                  type="text"
                  value={readStringField(draftJson, "primaryActionLabel")}
                  onChange={(e) => handleFieldChange("primaryActionLabel", e.target.value)}
                  placeholder="e.g. Discover AIPP"
                  className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                  Primary Button Link (URL or Hash)
                </label>
                <input
                  type="text"
                  value={readStringField(draftJson, "primaryActionHref")}
                  onChange={(e) => handleFieldChange("primaryActionHref", e.target.value)}
                  placeholder="e.g. #who-we-are or /contact"
                  className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                  Secondary Button Label
                </label>
                <input
                  type="text"
                  value={readStringField(draftJson, "secondaryActionLabel")}
                  onChange={(e) => handleFieldChange("secondaryActionLabel", e.target.value)}
                  placeholder="e.g. What We Offer"
                  className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                  Secondary Button Link
                </label>
                <input
                  type="text"
                  value={readStringField(draftJson, "secondaryActionHref")}
                  onChange={(e) => handleFieldChange("secondaryActionHref", e.target.value)}
                  placeholder="e.g. /what-we-offer"
                  className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B]"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="md:col-span-4 space-y-6">
          <div className="bg-white border border-[#D9DEE2] rounded-2xl p-6 shadow-2xs space-y-4">
            <h3 className="font-serif text-lg font-semibold text-[#081D2E] border-b border-[#D9DEE2] pb-3">
              Section Imagery
            </h3>
            <p className="text-xs font-sans text-slate-500 leading-relaxed">
              Attach an institutional photograph from the media library. Per institutional policy, human photography must feature women only.
            </p>
            <MediaAssetField
              field="publication_cover"
              label="Section Visual"
              helperText="Approved asset. Recommended 4:3 or 16:9 ratio."
              assetId={coverImageAssetId}
              url={coverImageUrl}
              fileName={coverImageFileName}
              canViewMedia={canViewMedia}
              canUpload={canUpload}
              onSelectAsset={(asset: SelectedMediaAsset) => {
                setCoverImageAssetId(asset.id);
                setCoverImageUrl(asset.secureUrl);
                setCoverImageFileName(asset.originalFilename);
              }}
              onClear={() => {
                setCoverImageAssetId(null);
                setCoverImageUrl("");
                setCoverImageFileName("");
              }}
            />
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-2xl p-6 shadow-2xs space-y-3">
            <h3 className="font-serif text-lg font-semibold text-[#081D2E] border-b border-[#D9DEE2] pb-3">
              Lifecycle Status
            </h3>

            <div className="space-y-2 text-xs font-sans">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Publication:</span>
                <span className="font-semibold text-[#081D2E]">
                  {publishedVersion > 0 ? `Version ${publishedVersion}` : "Unpublished Draft"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Draft Revision:</span>
                <span className="font-semibold text-[#081D2E]">v{draftVersion}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Lock Concurrency:</span>
                <span className="font-mono text-slate-600">v{lockVersion}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-[#D9DEE2] space-y-2">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={saving || publishing}
                className="w-full py-2.5 rounded-lg text-xs font-sans font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                {saving ? "Saving Draft..." : "Save Draft"}
              </button>

              {mode === "edit" && (
                <button
                  type="button"
                  onClick={() => setShowPublishModal(true)}
                  disabled={publishing || saving}
                  className="w-full py-2.5 rounded-lg text-xs font-sans font-semibold text-white bg-[#0D2C49] hover:bg-[#081D2E] transition-colors cursor-pointer shadow-2xs"
                >
                  Publish Changes Live
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {showPublishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#D9DEE2] space-y-4">
            <div className="flex items-center justify-between border-b border-[#D9DEE2] pb-3">
              <h2 className="font-serif text-lg font-semibold text-[#081D2E]">
                Publish Content to Production
              </h2>
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="font-sans text-xs text-slate-600 leading-relaxed">
              Publishing will update the live website immediately and append an immutable entry to the audit revision history.
            </p>

            <div className="space-y-1.5">
              <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                Change Summary / Editorial Note
              </label>
              <textarea
                rows={3}
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="e.g. Updated leadership narrative with verified founding credentials"
                className="w-full px-3 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                disabled={publishing}
                className="px-4 py-2 rounded-lg text-xs font-sans font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={publishing}
                className="px-4 py-2 rounded-lg text-xs font-sans font-semibold text-white bg-[#0D2C49] hover:bg-[#081D2E] transition-colors cursor-pointer disabled:opacity-50"
              >
                {publishing ? "Publishing..." : "Confirm & Publish"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-[#D9DEE2] space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#D9DEE2] pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-[#B09C4B]" />
                <h2 className="font-serif text-lg font-semibold text-[#081D2E]">
                  Revision History: {key}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="font-sans text-xs text-slate-600 shrink-0">
              Historical revisions are protected by immutable database triggers. Restoring a revision creates a new version, preserving all past audit trails.
            </p>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {history.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs font-sans">
                  No historical published revisions recorded yet.
                </div>
              ) : (
                history.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-4 rounded-xl border border-[#D9DEE2] bg-slate-50/70 hover:bg-white transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#0D2C49] bg-slate-200/60 px-2 py-0.5 rounded">
                          v{rev.publishedVersion}
                        </span>
                        {rev.restoredFromVersion && (
                          <span className="text-[10px] font-sans font-medium text-[#B09C4B] bg-[#B09C4B]/10 px-2 py-0.5 rounded">
                            Restored from v{rev.restoredFromVersion}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500">
                          {new Date(rev.publishedAt).toLocaleString("en-US")}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setRestoreCandidate(rev)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-sans font-medium text-[#0D2C49] bg-white border border-[#D9DEE2] hover:border-[#B09C4B] transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 text-[#B09C4B]" />
                        <span>Restore This Version</span>
                      </button>
                    </div>

                    <p className="text-xs font-sans text-slate-700 italic">
                      {rev.changeSummary || "No change note recorded"}
                    </p>
                    <div className="text-[10px] text-slate-400">
                      Published by: {rev.publishedBy?.name || "System"}
                    </div>
                  </div>
                ))
              )}
            </div>

            {restoreCandidate && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2 shrink-0">
                <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>Restore Snapshot v{restoreCandidate.publishedVersion}?</span>
                </div>
                <p className="text-xs text-amber-800">
                  This will publish a new version copying all fields from v{restoreCandidate.publishedVersion}.
                </p>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRestoreCandidate(null)}
                    disabled={restoring}
                    className="px-3 py-1 rounded-md text-xs font-medium text-slate-700 hover:bg-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleRestore}
                    disabled={restoring}
                    className="px-3 py-1 rounded-md text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800"
                  >
                    {restoring ? "Restoring..." : "Confirm Restoration"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
