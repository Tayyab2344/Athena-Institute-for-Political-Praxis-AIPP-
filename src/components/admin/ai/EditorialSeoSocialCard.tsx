"use client";

import { useState } from "react";
import { AlertCircle, Check, Copy, Globe, Share2, Sparkles } from "lucide-react";
import {
  EditorialApiError,
  EditorialToneOption,
  SeoGenerateApiResponse,
  SocialGenerateApiResponse,
  TONE_LABELS,
  callEditorialApi
} from "@/lib/ai/client/editorialClient";
import EditorialReviewPanel, { ReviewFieldItem } from "./EditorialReviewPanel";

interface EditorialSeoSocialCardProps {
  entityType: "PERSPECTIVE" | "PROGRAM" | "PROGRAM_EVENT" | "PUBLICATION";
  title: string;
  summaryOrExcerpt: string;
  bodyText?: string;
  currentSlug: string;
  currentSeoTitle: string;
  currentSeoDescription: string;
  canonicalUrl?: string;
  focusKeywords?: string[];
  onApplySeo: (accepted: {
    seoTitle?: string;
    seoDescription?: string;
    slug?: string;
  }) => void;
}

export default function EditorialSeoSocialCard({
  entityType,
  title,
  summaryOrExcerpt,
  bodyText,
  currentSlug,
  currentSeoTitle,
  currentSeoDescription,
  canonicalUrl,
  focusKeywords,
  onApplySeo
}: EditorialSeoSocialCardProps) {
  const [tone, setTone] = useState<EditorialToneOption>("INSTITUTIONAL_FORMAL");
  const [seoLoading, setSeoLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [seoDraft, setSeoDraft] = useState<SeoGenerateApiResponse | null>(null);
  const [seoBaseSnapshot, setSeoBaseSnapshot] = useState<Record<string, string>>({});

  const [socialDraft, setSocialDraft] = useState<SocialGenerateApiResponse | null>(null);
  const [copiedPlatform, setCopiedPlatform] = useState<string | null>(null);

  const previewTitle = currentSeoTitle.trim() || title.trim() || "AIPP Publication Title";
  const previewSlug = currentSlug.trim() || "article-slug";
  const previewDesc =
    currentSeoDescription.trim() ||
    summaryOrExcerpt.trim() ||
    "Institutional policy brief and research analysis from the Athena Institute for Political Praxis.";

  const handleGenerateSeo = async () => {
    setErrorMsg(null);
    if (title.trim().length < 3 || summaryOrExcerpt.trim().length < 10) {
      setErrorMsg("Enter a headline (at least 3 chars) and excerpt/summary (at least 10 chars) before generating SEO metadata.");
      return;
    }

    const base = {
      seoTitle: currentSeoTitle,
      seoDescription: currentSeoDescription,
      slug: currentSlug
    };
    setSeoBaseSnapshot(base);
    setSeoLoading(true);
    try {
      const res = await callEditorialApi<SeoGenerateApiResponse>("/api/admin/ai/editorial/seo", {
        entityType: entityType === "PROGRAM_EVENT" ? "PROGRAM_EVENT" : entityType,
        title: title.trim(),
        summaryOrExcerpt: summaryOrExcerpt.trim(),
        bodyText: bodyText?.slice(0, 5000),
        focusKeywords
      });
      setSeoDraft(res);
    } catch (err) {
      const e = err as EditorialApiError;
      setErrorMsg(e.message || "Failed to generate SEO suggestions.");
    } finally {
      setSeoLoading(false);
    }
  };

  const handleGenerateSocial = async () => {
    setErrorMsg(null);
    if (title.trim().length < 3 || summaryOrExcerpt.trim().length < 10) {
      setErrorMsg("Enter a title and summary/excerpt before generating social captions.");
      return;
    }
    setSocialLoading(true);
    try {
      const res = await callEditorialApi<SocialGenerateApiResponse>("/api/admin/ai/editorial/social", {
        title: title.trim(),
        summary: summaryOrExcerpt.trim(),
        canonicalUrl: canonicalUrl?.trim() || undefined,
        platforms: ["LINKEDIN", "NEWSLETTER_TEASER", "X"],
        tone
      });
      setSocialDraft(res);
    } catch (err) {
      const e = err as EditorialApiError;
      setErrorMsg(e.message || "Failed to generate social captions.");
    } finally {
      setSocialLoading(false);
    }
  };

  const handleCopyCaption = async (platform: string, caption: string, hashtags: string[]) => {
    const tagLine =
      hashtags.length > 0
        ? `\n\n${hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")}`
        : "";
    try {
      await navigator.clipboard.writeText(`${caption}${tagLine}`);
      setCopiedPlatform(platform);
      setTimeout(() => setCopiedPlatform(null), 1800);
    } catch {
      setErrorMsg("Clipboard write blocked in this browser context.");
    }
  };

  const seoFields: ReviewFieldItem[] = seoDraft
    ? [
        {
          key: "seoTitle",
          label: "SEO Meta Title",
          originalValue: currentSeoTitle,
          proposedValue: seoDraft.seo.seoTitle
        },
        {
          key: "seoDescription",
          label: "SEO Meta Description",
          originalValue: currentSeoDescription,
          proposedValue: seoDraft.seo.seoDescription,
          multiline: true
        },
        {
          key: "slug",
          label: "Suggested URL Slug",
          originalValue: currentSlug,
          proposedValue: seoDraft.seo.slugSuggestion
        }
      ]
    : [];

  return (
    <div className="space-y-4 border-t border-[#D9DEE2] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#B09C4B]" />
          <span className="text-xs font-semibold uppercase tracking-wider text-[#081D2E]">
            AI SEO & Social Assistant
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Social caption editorial tone"
            value={tone}
            onChange={(e) => setTone(e.target.value as EditorialToneOption)}
            className="px-2.5 py-1.5 text-xs border border-[#D9DEE2] rounded-lg bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
          >
            {(Object.keys(TONE_LABELS) as EditorialToneOption[]).map((t) => (
              <option key={t} value={t}>
                {TONE_LABELS[t]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleGenerateSeo}
            disabled={seoLoading || socialLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#0D2C49] text-[#0D2C49] bg-white rounded-lg hover:bg-[#0D2C49] hover:text-white transition-colors disabled:opacity-50"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{seoLoading ? "Drafting SEO..." : "Suggest SEO Metadata"}</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateSocial}
            disabled={seoLoading || socialLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#B09C4B] text-[#081D2E] bg-[#FAF8F5] rounded-lg hover:bg-[#B09C4B]/15 transition-colors disabled:opacity-50"
          >
            <Share2 className="w-3.5 h-3.5 text-[#B09C4B]" />
            <span>{socialLoading ? "Drafting Captions..." : "LinkedIn & Newsletter Captions"}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="bg-[#F7F7F7] border border-[#D9DEE2] rounded-lg p-3.5 space-y-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64717C] block">
          Live Search Snippet Preview
        </span>
        <p className="text-sm font-semibold text-[#0D2C49] truncate">
          {seoDraft ? seoDraft.seo.seoTitle : previewTitle}
        </p>
        <p className="text-[11px] font-mono text-[#243748] truncate">
          https://aipp.org.pk/perspectives/{seoDraft ? seoDraft.seo.slugSuggestion : previewSlug}
        </p>
        <p className="text-xs text-[#64717C] line-clamp-2">
          {seoDraft ? seoDraft.seo.seoDescription : previewDesc}
        </p>
      </div>

      {seoDraft && (
        <div className="space-y-3">
          {seoDraft.seo.keywords.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-semibold text-[#081D2E]">Suggested keywords:</span>
              {seoDraft.seo.keywords.map((kw) => (
                <span
                  key={kw}
                  className="px-2 py-0.5 bg-[#F7F7F7] border border-[#D9DEE2] text-[#243748] rounded"
                >
                  {kw}
                </span>
              ))}
            </div>
          )}

          <EditorialReviewPanel
            key={seoDraft.requestId}
            title="Review SEO Metadata Suggestions"
            subtitle="Inspect generated SEO title, meta description, and slug before applying."
            modelLabel={seoDraft.model}
            advisoryNote={seoDraft.advisoryNote}
            fields={seoFields}
            baseSnapshot={seoBaseSnapshot}
            currentSnapshot={{
              seoTitle: currentSeoTitle,
              seoDescription: currentSeoDescription,
              slug: currentSlug
            }}
            notes={seoDraft.seo.rationale}
            isRegenerating={seoLoading}
            onAccept={(accepted) => {
              onApplySeo({
                seoTitle: accepted.seoTitle,
                seoDescription: accepted.seoDescription,
                slug: accepted.slug
              });
              setSeoDraft(null);
            }}
            onReject={() => setSeoDraft(null)}
            onRegenerate={handleGenerateSeo}
          />
        </div>
      )}

      {socialDraft && (
        <div className="bg-[#F7F7F7] border border-[#D9DEE2] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="font-serif text-base font-semibold text-[#081D2E]">
                Social & Newsletter Caption Drafts
              </h4>
              <p className="text-[11px] text-[#64717C]">{socialDraft.advisoryNote}</p>
            </div>
            <button
              type="button"
              onClick={() => setSocialDraft(null)}
              className="text-xs font-semibold text-[#64717C] hover:text-[#081D2E]"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {socialDraft.social.captions.map((item) => (
              <div
                key={item.platform}
                className="bg-white border border-[#D9DEE2] rounded-lg p-3 space-y-2 flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-semibold text-[#0D2C49]">
                      {item.platform.replace("_", " ")}
                    </span>
                    <span className="text-[10px] font-mono text-[#64717C]">
                      {item.characterCount} chars
                    </span>
                  </div>
                  <p className="text-xs text-[#081D2E] whitespace-pre-wrap leading-relaxed">
                    {item.caption}
                  </p>
                  {item.hashtags.length > 0 && (
                    <p className="text-[11px] text-[#64717C]">
                      {item.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")}
                    </p>
                  )}
                </div>

                <div className="pt-2 border-t border-[#F7F7F7] flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleCopyCaption(item.platform, item.caption, item.hashtags)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-[#D9DEE2] rounded hover:border-[#0D2C49] text-[#0D2C49]"
                  >
                    {copiedPlatform === item.platform ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-700" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Draft</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

