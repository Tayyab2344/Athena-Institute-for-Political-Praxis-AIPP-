"use client";

import { useState } from "react";
import { PerspectiveType } from "@prisma/client";
import { AlertCircle, ChevronDown, ChevronUp, FileEdit, Sparkles, Wand2 } from "lucide-react";
import { sanitizeHtmlContent } from "@/lib/perspectives/content";
import {
  DraftPerspectiveApiResponse,
  EditorialApiError,
  EditorialToneOption,
  RewritePerspectiveApiResponse,
  TONE_LABELS,
  callEditorialApi,
  htmlToSimpleProseMirrorDoc
} from "@/lib/ai/client/editorialClient";
import EditorialReviewPanel, { ReviewFieldItem } from "./EditorialReviewPanel";

interface EditorialPerspectiveStudioProps {
  perspectiveType: PerspectiveType;
  currentTitle: string;
  currentExcerpt: string;
  currentContentHtml: string;
  currentTags: string[];
  selectedText: string;
  onApplyDraftOrRevision: (updates: {
    title?: string;
    excerpt?: string;
    contentJson?: Record<string, unknown>;
    contentHtml?: string;
    tags?: string[];
    replaceSelectionOnly?: boolean;
  }) => void;
}

type PendingReviewState =
  | {
      kind: "draft";
      response: DraftPerspectiveApiResponse;
      baseSnapshot: Record<string, string>;
      regenerate: () => void;
    }
  | {
      kind: "rewrite";
      title: string;
      subtitle: string;
      response: RewritePerspectiveApiResponse;
      baseSnapshot: Record<string, string>;
      includeExcerptOnly?: boolean;
      replaceSelectionOnly?: boolean;
      regenerate: () => void;
    };

export default function EditorialPerspectiveStudio({
  perspectiveType,
  currentTitle,
  currentExcerpt,
  currentContentHtml,
  currentTags,
  selectedText,
  onApplyDraftOrRevision
}: EditorialPerspectiveStudioProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [topic, setTopic] = useState("");
  const [keyPointsInput, setKeyPointsInput] = useState("");
  const [targetLengthWords, setTargetLengthWords] = useState(600);
  const [tone, setTone] = useState<EditorialToneOption>("INSTITUTIONAL_FORMAL");
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingReview, setPendingReview] = useState<PendingReviewState | null>(null);

  const captureSnapshot = (selectionTarget?: string) => ({
    title: currentTitle,
    excerpt: currentExcerpt,
    contentHtml: currentContentHtml,
    tags: currentTags.join(", "),
    selectedText: selectionTarget || ""
  });

  const runDraftGeneration = async () => {
    setErrorMsg(null);
    const parsedPoints = keyPointsInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (topic.trim().length < 5) {
      setErrorMsg("Enter a topic of at least 5 characters before generating a first draft.");
      return;
    }
    if (parsedPoints.length === 0) {
      setErrorMsg("Provide at least one key point (one per line) to anchor the draft.");
      return;
    }

    const baseSnapshot = captureSnapshot();
    setLoadingAction("draft");
    try {
      const response = await callEditorialApi<DraftPerspectiveApiResponse>(
        "/api/admin/ai/editorial/draft",
        {
          topic: topic.trim(),
          perspectiveType,
          keyPoints: parsedPoints.slice(0, 10),
          tone,
          targetLengthWords
        }
      );
      setPendingReview({
        kind: "draft",
        response,
        baseSnapshot,
        regenerate: () => void runDraftGeneration()
      });
    } catch (err) {
      const e = err as EditorialApiError;
      setErrorMsg(e.message || "Failed to generate first draft.");
    } finally {
      setLoadingAction(null);
    }
  };

  const runRewriteAction = async (opts: {
    actionKey: string;
    label: string;
    subtitle: string;
    mode: "REWRITE_IMPROVE" | "GRAMMAR_CLARITY_TONE";
    instructions: string;
    useSelection?: boolean;
    excerptOnly?: boolean;
  }) => {
    setErrorMsg(null);
    const sourceText = opts.useSelection
      ? selectedText.trim()
      : currentContentHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

    if (sourceText.length < 10) {
      setErrorMsg(
        opts.useSelection
          ? "Highlight at least 10 characters inside the editor first to rewrite a selection."
          : "Write or generate at least a short draft in the article editor first."
      );
      return;
    }

    const baseSnapshot = captureSnapshot(opts.useSelection ? selectedText : undefined);
    setLoadingAction(opts.actionKey);
    try {
      const response = await callEditorialApi<RewritePerspectiveApiResponse>(
        "/api/admin/ai/editorial/rewrite",
        {
          mode: opts.mode,
          title: currentTitle.trim() || undefined,
          text: opts.useSelection ? sourceText : undefined,
          contentHtml: opts.useSelection ? undefined : currentContentHtml,
          instructions: opts.instructions,
          tone
        }
      );

      setPendingReview({
        kind: "rewrite",
        title: opts.label,
        subtitle: opts.subtitle,
        response,
        baseSnapshot,
        includeExcerptOnly: opts.excerptOnly,
        replaceSelectionOnly: opts.useSelection,
        regenerate: () => void runRewriteAction(opts)
      });
    } catch (err) {
      const e = err as EditorialApiError;
      setErrorMsg(e.message || "Editorial AI request failed.");
    } finally {
      setLoadingAction(null);
    }
  };

  const buildReviewFields = (): ReviewFieldItem[] => {
    if (!pendingReview) return [];
    if (pendingReview.kind === "draft") {
      const d = pendingReview.response.draft;
      return [
        {
          key: "title",
          label: "Article Title",
          originalValue: currentTitle,
          proposedValue: d.title
        },
        {
          key: "excerpt",
          label: "Executive Excerpt",
          originalValue: currentExcerpt,
          proposedValue: d.excerpt,
          multiline: true
        },
        {
          key: "contentHtml",
          label: "Article Body (TipTap HTML)",
          originalValue: currentContentHtml,
          proposedValue: d.contentHtml,
          isHtmlPreview: true
        },
        {
          key: "tags",
          label: "Suggested Tags (comma-separated)",
          originalValue: currentTags.join(", "),
          proposedValue: d.suggestedTags.join(", ")
        }
      ];
    }

    const rev = pendingReview.response.revision;
    if (pendingReview.includeExcerptOnly) {
      return [
        {
          key: "excerpt",
          label: "Generated Executive Excerpt",
          originalValue: currentExcerpt,
          proposedValue: rev.plainText.slice(0, 480),
          multiline: true
        }
      ];
    }

    if (pendingReview.replaceSelectionOnly) {
      return [
        {
          key: "selectionHtml",
          label: "Rewritten Passage (Selected Text)",
          originalValue: selectedText,
          proposedValue: rev.contentHtml,
          isHtmlPreview: true
        }
      ];
    }

    const fields: ReviewFieldItem[] = [];
    if (rev.revisedTitle) {
      fields.push({
        key: "title",
        label: "Article Title",
        originalValue: currentTitle,
        proposedValue: rev.revisedTitle
      });
    }
    fields.push({
      key: "contentHtml",
      label: "Revised Article Content (TipTap HTML)",
      originalValue: currentContentHtml,
      proposedValue: rev.contentHtml,
      isHtmlPreview: true
    });
    return fields;
  };

  const handleAcceptReview = (accepted: Record<string, string>) => {
    if (!pendingReview) return;

    if (pendingReview.kind === "rewrite" && pendingReview.replaceSelectionOnly && accepted.selectionHtml) {
      const cleanHtml = sanitizeHtmlContent(accepted.selectionHtml);
      onApplyDraftOrRevision({
        contentHtml: cleanHtml,
        replaceSelectionOnly: true
      });
      setPendingReview(null);
      return;
    }

    const nextUpdates: {
      title?: string;
      excerpt?: string;
      contentJson?: Record<string, unknown>;
      contentHtml?: string;
      tags?: string[];
    } = {};

    if (typeof accepted.title === "string" && accepted.title.trim()) {
      nextUpdates.title = accepted.title.trim();
    }
    if (typeof accepted.excerpt === "string" && accepted.excerpt.trim()) {
      nextUpdates.excerpt = accepted.excerpt.trim();
    }
    if (typeof accepted.contentHtml === "string" && accepted.contentHtml.trim()) {
      const sanitizedHtml = sanitizeHtmlContent(accepted.contentHtml);
      nextUpdates.contentHtml = sanitizedHtml;
      nextUpdates.contentJson = htmlToSimpleProseMirrorDoc(sanitizedHtml);
    }
    if (typeof accepted.tags === "string") {
      nextUpdates.tags = accepted.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
    }

    onApplyDraftOrRevision(nextUpdates);
    setPendingReview(null);
  };

  return (
    <div className="bg-white border border-[#D9DEE2] rounded-xl overflow-hidden">
      <div className="px-4 py-3 bg-[#0D2C49] text-white flex flex-wrap items-center justify-between gap-2 border-b border-[#B09C4B]/30">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#B09C4B]" />
          <span className="font-serif text-sm sm:text-base font-medium">
            Editorial AI Studio
          </span>
          <span className="text-[10px] font-mono px-2 py-0.5 bg-[#081D2E] border border-[#B09C4B]/40 text-[#B09C4B] rounded-md">
            Human Review Required
          </span>
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          aria-expanded={drawerOpen}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 bg-[#081D2E] border border-[#B09C4B]/40 rounded-lg hover:bg-white hover:text-[#081D2E] transition-colors cursor-pointer"
        >
          <span>{drawerOpen ? "Hide AI Tools" : "Open AI Tools"}</span>
          {drawerOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {drawerOpen && (
        <div className="p-4 sm:p-5 space-y-4 bg-[#F7F7F7]">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Target editorial tone"
              value={tone}
              onChange={(e) => setTone(e.target.value as EditorialToneOption)}
              className="px-2.5 py-1.5 text-xs border border-[#D9DEE2] rounded-lg bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              {(Object.keys(TONE_LABELS) as EditorialToneOption[]).map((t) => (
                <option key={t} value={t}>
                  Tone: {TONE_LABELS[t]}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={Boolean(loadingAction)}
              onClick={() =>
                void runRewriteAction({
                  actionKey: "improve",
                  label: "Improve Entire Article",
                  subtitle: "Structural improvement while preserving existing factual scope.",
                  mode: "REWRITE_IMPROVE",
                  instructions: "Improve coherence, analytical depth, and diplomatic editorial flow without inventing new facts."
                })
              }
              className="px-3 py-1.5 text-xs font-semibold border border-[#D9DEE2] bg-white text-[#081D2E] rounded-lg hover:border-[#0D2C49] disabled:opacity-50"
            >
              {loadingAction === "improve" ? "Processing..." : "Improve Article"}
            </button>

            <button
              type="button"
              disabled={Boolean(loadingAction) || selectedText.trim().length < 10}
              onClick={() =>
                void runRewriteAction({
                  actionKey: "selection",
                  label: "Rewrite Selected Passage",
                  subtitle: "Applies strictly to highlighted editor text upon acceptance.",
                  mode: "REWRITE_IMPROVE",
                  instructions: "Rewrite only the highlighted excerpt cleanly in AIPP's formal tone.",
                  useSelection: true
                })
              }
              title={selectedText.trim().length < 10 ? "Highlight at least 10 characters in the editor first" : "Rewrite selected passage"}
              className="px-3 py-1.5 text-xs font-semibold border border-[#D9DEE2] bg-white text-[#081D2E] rounded-lg hover:border-[#0D2C49] disabled:opacity-50"
            >
              {loadingAction === "selection" ? "Processing..." : "Rewrite Selection"}
            </button>

            <button
              type="button"
              disabled={Boolean(loadingAction)}
              onClick={() =>
                void runRewriteAction({
                  actionKey: "grammar",
                  label: "Fix Grammar & Clarity",
                  subtitle: "Conservative syntax, grammar, and clarity refinement.",
                  mode: "GRAMMAR_CLARITY_TONE",
                  instructions: "Correct grammar, punctuation, and sentence clarity faithfully."
                })
              }
              className="px-3 py-1.5 text-xs font-semibold border border-[#D9DEE2] bg-white text-[#081D2E] rounded-lg hover:border-[#0D2C49] disabled:opacity-50"
            >
              {loadingAction === "grammar" ? "Processing..." : "Fix Grammar"}
            </button>

            <button
              type="button"
              disabled={Boolean(loadingAction)}
              onClick={() =>
                void runRewriteAction({
                  actionKey: "clarity",
                  label: "Improve Clarity & Structure",
                  subtitle: "Organizes arguments cleanly with logical headings and flow.",
                  mode: "REWRITE_IMPROVE",
                  instructions: "Clarify complex sentences and structure logical section headings."
                })
              }
              className="px-3 py-1.5 text-xs font-semibold border border-[#D9DEE2] bg-white text-[#081D2E] rounded-lg hover:border-[#0D2C49] disabled:opacity-50"
            >
              {loadingAction === "clarity" ? "Processing..." : "Clarity & Structure"}
            </button>

            <button
              type="button"
              disabled={Boolean(loadingAction)}
              onClick={() =>
                void runRewriteAction({
                  actionKey: "tone",
                  label: `Apply Tone: ${TONE_LABELS[tone]}`,
                  subtitle: "Adjusts stylistic register to selected editorial tone.",
                  mode: "GRAMMAR_CLARITY_TONE",
                  instructions: `Adapt style and register strictly to ${TONE_LABELS[tone]} without altering claims.`
                })
              }
              className="px-3 py-1.5 text-xs font-semibold border border-[#D9DEE2] bg-white text-[#081D2E] rounded-lg hover:border-[#0D2C49] disabled:opacity-50"
            >
              {loadingAction === "tone" ? "Processing..." : "Apply Tone"}
            </button>

            <button
              type="button"
              disabled={Boolean(loadingAction)}
              onClick={() =>
                void runRewriteAction({
                  actionKey: "excerpt",
                  label: "Generate Executive Excerpt",
                  subtitle: "Concise synopsis derived strictly from the current article draft.",
                  mode: "GRAMMAR_CLARITY_TONE",
                  instructions: "Summarize this draft into a concise 2-sentence executive excerpt under 450 characters.",
                  excerptOnly: true
                })
              }
              className="px-3 py-1.5 text-xs font-semibold border border-[#B09C4B] bg-[#FAF8F5] text-[#081D2E] rounded-lg hover:bg-[#B09C4B]/15 disabled:opacity-50"
            >
              <span className="inline-flex items-center gap-1">
                <FileEdit className="w-3 h-3 text-[#B09C4B]" />
                <span>{loadingAction === "excerpt" ? "Processing..." : "Generate Excerpt"}</span>
              </span>
            </button>
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-lg p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#081D2E] flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5 text-[#B09C4B]" />
                <span>First Draft Generator</span>
              </span>
              <span className="text-[11px] font-mono text-[#64717C]">{targetLengthWords} words target</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-[#243748] mb-1">
                  Topic & Thesis Focus
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g. Women leadership protocols in multilateral crisis negotiation"
                  className="w-full px-3 py-1.5 text-xs border border-[#D9DEE2] rounded focus:outline-hidden focus:border-[#B09C4B]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#243748] mb-1">
                  Word Target
                </label>
                <input
                  type="number"
                  min={150}
                  max={2000}
                  value={targetLengthWords}
                  onChange={(e) => setTargetLengthWords(Math.min(2000, Math.max(150, Number(e.target.value) || 600)))}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-[#D9DEE2] rounded focus:outline-hidden focus:border-[#B09C4B]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#243748] mb-1">
                Key Points (one point per line)
              </label>
              <textarea
                rows={3}
                value={keyPointsInput}
                onChange={(e) => setKeyPointsInput(e.target.value)}
                placeholder={"Simulation exercises improve delegation coordination\nEarly-warning channels reduce crisis escalation"}
                className="w-full px-3 py-2 text-xs border border-[#D9DEE2] rounded focus:outline-hidden focus:border-[#B09C4B]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={Boolean(loadingAction)}
                onClick={() => void runDraftGeneration()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0D2C49] text-white text-xs font-semibold rounded-lg hover:bg-[#081D2E] disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#B09C4B]" />
                <span>{loadingAction === "draft" ? "Generating Draft..." : "Generate First Draft"}</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {pendingReview && (
            <EditorialReviewPanel
              key={pendingReview.response.requestId}
              title={pendingReview.kind === "draft" ? "Review Generated First Draft" : pendingReview.title}
              subtitle={
                pendingReview.kind === "draft"
                  ? "Side-by-side comparison before inserting into the editor. Never auto-published."
                  : pendingReview.subtitle
              }
              modelLabel={pendingReview.response.model}
              advisoryNote={pendingReview.response.advisoryNote}
              fields={buildReviewFields()}
              baseSnapshot={pendingReview.baseSnapshot}
              currentSnapshot={captureSnapshot(
                pendingReview.kind === "rewrite" && pendingReview.replaceSelectionOnly ? selectedText : undefined
              )}
              warnings={
                pendingReview.kind === "draft"
                  ? pendingReview.response.draft.missingEvidence
                  : pendingReview.response.revision.missingEvidence
              }
              notes={
                pendingReview.kind === "rewrite" ? pendingReview.response.revision.editorialChanges : []
              }
              isRegenerating={Boolean(loadingAction)}
              onAccept={handleAcceptReview}
              onReject={() => setPendingReview(null)}
              onRegenerate={pendingReview.regenerate}
            />
          )}
        </div>
      )}
    </div>
  );
}

