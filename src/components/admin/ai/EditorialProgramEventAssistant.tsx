"use client";

import { useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { sanitizeHtmlContent } from "@/lib/perspectives/content";
import {
  EditorialApiError,
  ProgramEventAssistApiResponse,
  callEditorialApi,
  htmlToSimpleProseMirrorDoc
} from "@/lib/ai/client/editorialClient";
import EditorialReviewPanel, { ReviewFieldItem } from "./EditorialReviewPanel";

interface EditorialProgramEventAssistantProps {
  entityType: "PROGRAM" | "PROGRAM_EVENT";
  currentTitle: string;
  currentSlug: string;
  currentShortSummary: string;
  currentDescriptionHtml: string;
  categoryOrFormat: string;
  onApply: (updates: {
    title?: string;
    slug?: string;
    shortSummary?: string;
    descriptionHtml?: string;
    descriptionJson?: Record<string, unknown>;
  }) => void;
}

export default function EditorialProgramEventAssistant({
  entityType,
  currentTitle,
  currentSlug,
  currentShortSummary,
  currentDescriptionHtml,
  categoryOrFormat,
  onApply
}: EditorialProgramEventAssistantProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"DRAFT" | "IMPROVE">("DRAFT");
  const [outline, setOutline] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [suggestionResp, setSuggestionResp] = useState<ProgramEventAssistApiResponse | null>(null);
  const [baseSnapshot, setBaseSnapshot] = useState<Record<string, string>>({});

  const captureSnapshot = () => ({
    title: currentTitle,
    slug: currentSlug,
    shortSummary: currentShortSummary,
    descriptionHtml: currentDescriptionHtml
  });

  const handleGenerate = async () => {
    setErrorMsg(null);
    if (currentTitle.trim().length < 3) {
      setErrorMsg(`Enter a working ${entityType === "PROGRAM" ? "program" : "event"} title (at least 3 characters) first.`);
      return;
    }
    if (outline.trim().length < 10) {
      setErrorMsg("Provide an editorial outline of at least 10 characters describing core themes or goals.");
      return;
    }

    setBaseSnapshot(captureSnapshot());
    setLoading(true);
    try {
      const response = await callEditorialApi<ProgramEventAssistApiResponse>(
        "/api/admin/ai/editorial/program-event",
        {
          entityType,
          mode,
          title: currentTitle.trim(),
          categoryOrFormat: categoryOrFormat.trim() || undefined,
          outline: outline.trim(),
          existingDescription:
            mode === "IMPROVE" ? currentDescriptionHtml.replace(/<[^>]+>/g, " ").trim().slice(0, 3500) || undefined : undefined
        }
      );
      setSuggestionResp(response);
    } catch (err) {
      const e = err as EditorialApiError;
      setErrorMsg(e.message || "Failed to generate copy suggestion.");
    } finally {
      setLoading(false);
    }
  };

  const fields: ReviewFieldItem[] = suggestionResp
    ? [
        {
          key: "title",
          label: "Suggested Title",
          originalValue: currentTitle,
          proposedValue: suggestionResp.suggestion.suggestedTitle
        },
        {
          key: "slug",
          label: "Suggested Slug",
          originalValue: currentSlug,
          proposedValue: suggestionResp.suggestion.slugSuggestion
        },
        {
          key: "shortSummary",
          label: entityType === "PROGRAM" ? "Subtitle / Short Summary" : "Event Summary Excerpt",
          originalValue: currentShortSummary,
          proposedValue: suggestionResp.suggestion.shortSummary,
          multiline: true
        },
        {
          key: "descriptionHtml",
          label: "Detailed Description (TipTap HTML)",
          originalValue: currentDescriptionHtml,
          proposedValue: suggestionResp.suggestion.descriptionHtml,
          isHtmlPreview: true
        }
      ]
    : [];

  return (
    <div className="bg-white border border-[#D9DEE2] rounded-xl overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-[#0D2C49] text-white flex flex-wrap items-center justify-between gap-2 border-b border-[#B09C4B]/40">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#B09C4B]" />
          <span className="font-serif text-sm sm:text-base font-semibold">
            {entityType === "PROGRAM" ? "Program Editorial Assistant" : "Event Editorial Assistant"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 bg-[#081D2E] border border-[#B09C4B]/50 rounded hover:bg-white hover:text-[#081D2E] transition-colors"
        >
          <span>{open ? "Hide Assistant" : "Draft / Improve Copy"}</span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {open && (
        <div className="p-4 space-y-4 bg-[#F7F7F7]">
          <p className="text-xs text-[#243748] bg-white border border-[#D9DEE2] border-l-2 border-l-[#B09C4B] px-3 py-2 rounded-sm">
            AI assistance drafts institutional descriptions only and never invents dates, times, venues, speakers, partnerships, private meeting links, or registration details.
          </p>

          <div className="bg-white border border-[#D9DEE2] rounded-lg p-3.5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMode("DRAFT")}
                className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors ${
                  mode === "DRAFT"
                    ? "bg-[#0D2C49] text-white border-[#0D2C49]"
                    : "bg-[#F7F7F7] text-[#081D2E] border-[#D9DEE2]"
                }`}
              >
                Draft New Copy
              </button>
              <button
                type="button"
                onClick={() => setMode("IMPROVE")}
                className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors ${
                  mode === "IMPROVE"
                    ? "bg-[#0D2C49] text-white border-[#0D2C49]"
                    : "bg-[#F7F7F7] text-[#081D2E] border-[#D9DEE2]"
                }`}
              >
                Improve Existing Copy
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#243748] mb-1">
                Editorial Scope & Purpose Outline
              </label>
              <textarea
                rows={3}
                value={outline}
                onChange={(e) => setOutline(e.target.value)}
                placeholder="Describe institutional objectives, intended participants, and core themes..."
                className="w-full px-3 py-2 text-xs border border-[#D9DEE2] rounded focus:outline-hidden focus:border-[#B09C4B]"
              />
            </div>

            {errorMsg && (
              <div role="alert" className="p-2.5 bg-rose-50 border border-rose-200 rounded text-xs text-rose-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGenerate()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0D2C49] text-white text-xs font-semibold rounded-lg hover:bg-[#081D2E] disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#B09C4B]" />
                <span>{loading ? "Generating..." : "Generate Copy Suggestion"}</span>
              </button>
            </div>
          </div>

          {suggestionResp && (
            <EditorialReviewPanel
              key={suggestionResp.requestId}
              title="Review Program / Event Copy Suggestion"
              subtitle="Confirm missing operational details before applying text to the form."
              modelLabel={suggestionResp.model}
              advisoryNote={suggestionResp.advisoryNote}
              fields={fields}
              baseSnapshot={baseSnapshot}
              currentSnapshot={captureSnapshot()}
              warnings={suggestionResp.suggestion.missingDetails}
              isRegenerating={loading}
              onAccept={(accepted) => {
                const cleanHtml = accepted.descriptionHtml
                  ? sanitizeHtmlContent(accepted.descriptionHtml)
                  : undefined;
                onApply({
                  title: accepted.title?.trim() || undefined,
                  slug: accepted.slug?.trim() || undefined,
                  shortSummary: accepted.shortSummary?.trim() || undefined,
                  descriptionHtml: cleanHtml,
                  descriptionJson: cleanHtml ? htmlToSimpleProseMirrorDoc(cleanHtml) : undefined
                });
                setSuggestionResp(null);
              }}
              onReject={() => setSuggestionResp(null)}
              onRegenerate={() => void handleGenerate()}
            />
          )}
        </div>
      )}
    </div>
  );
}

