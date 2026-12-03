"use client";

import { useState } from "react";
import { AlertCircle, AlertTriangle, BookOpenCheck, Check, Copy, ExternalLink, Sparkles } from "lucide-react";
import {
  EditorialApiError,
  ResearchSummaryApiResponse,
  callEditorialApi
} from "@/lib/ai/client/editorialClient";

export interface ApprovedSummaryCandidate {
  id: string;
  title: string;
  status: string;
  entityType: "PUBLICATION" | "PERSPECTIVE" | "PROGRAM" | "PROGRAM_EVENT";
}

interface ApprovedResearchSummarizerProps {
  candidates?: ApprovedSummaryCandidate[];
}

export default function ApprovedResearchSummarizer({
  candidates = []
}: ApprovedResearchSummarizerProps) {
  const [expanded, setExpanded] = useState(false);
  const [topicQuery, setTopicQuery] = useState("");
  const [targetAudience, setTargetAudience] = useState("Policy practitioners and institutional partners");
  const [maxWords, setMaxWords] = useState(250);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ResearchSummaryApiResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleCandidate = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < 6) next.add(id);
      return next;
    });
  };

  const handleSummarize = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const sourceRefs = candidates
      .filter((c) => selectedIds.has(c.id))
      .map((c) => ({ entityType: c.entityType, entityId: c.id }));

    if (sourceRefs.length === 0 && topicQuery.trim().length < 3) {
      setErrorMsg("Enter a topic query (at least 3 characters) or select approved published records.");
      return;
    }

    setLoading(true);
    try {
      const response = await callEditorialApi<ResearchSummaryApiResponse>(
        "/api/admin/ai/editorial/summarize-research",
        {
          topicQuery: topicQuery.trim() || undefined,
          sourceRefs: sourceRefs.length > 0 ? sourceRefs : undefined,
          targetAudience: targetAudience.trim() || undefined,
          maxWords
        }
      );
      setResult(response);
    } catch (err) {
      const apiErr = err as EditorialApiError;
      setErrorMsg(apiErr.message || "Failed to generate approved research summary.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopySummary = async () => {
    if (!result) return;
    const text = [
      result.researchSummary.executiveSummary,
      "",
      ...result.researchSummary.keyFindings.map((f) => `- ${f}`)
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg("Unable to copy summary to clipboard.");
    }
  };

  return (
    <section
      aria-label="Approved Public Research Summarization"
      className="bg-white border border-[#D9DEE2] rounded-xl overflow-hidden shadow-xs"
    >
      <div className="px-5 py-4 bg-[#0D2C49] text-white flex flex-wrap items-center justify-between gap-3 border-b border-[#B09C4B]/40">
        <div className="flex items-center gap-2.5">
          <BookOpenCheck className="w-5 h-5 text-[#B09C4B] shrink-0" />
          <div>
            <h2 className="font-serif text-lg font-medium text-white">
              Approved Public Research Summarization
            </h2>
            <p className="text-xs text-white/75">
              Synthesizes published AIPP records only. AI summaries require human verification.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="px-3.5 py-2 bg-[#081D2E] border border-[#B09C4B]/60 text-white text-xs font-semibold rounded-lg hover:bg-white hover:text-[#081D2E] transition-colors"
        >
          {expanded ? "Hide Summarizer" : "Open Summarizer"}
        </button>
      </div>

      {expanded && (
        <div className="p-5 space-y-5 bg-[#F7F7F7]">
          <form onSubmit={handleSummarize} className="bg-white border border-[#D9DEE2] rounded-lg p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1">
                  Topic Query (Searches Published Public Records)
                </label>
                <input
                  type="text"
                  value={topicQuery}
                  onChange={(e) => setTopicQuery(e.target.value)}
                  placeholder="e.g. multilateral crisis simulation, diplomatic statecraft, executive governance"
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1">
                  Target Word Limit
                </label>
                <input
                  type="number"
                  min={80}
                  max={800}
                  value={maxWords}
                  onChange={(e) => setMaxWords(Math.min(800, Math.max(80, Number(e.target.value) || 250)))}
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1">
                Intended Audience
              </label>
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
              />
            </div>

            {candidates.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E]">
                  Optional Publication Selection (Only Published Records Permitted by Backend)
                </span>
                <div className="max-h-36 overflow-y-auto border border-[#D9DEE2] rounded-lg divide-y divide-[#F7F7F7]">
                  {candidates.map((cand) => (
                    <label
                      key={cand.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#FAF8F5] cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(cand.id)}
                          onChange={() => toggleCandidate(cand.id)}
                          className="rounded border-[#D9DEE2] text-[#0D2C49]"
                        />
                        <span className="truncate font-medium text-[#081D2E]">{cand.title}</span>
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#F7F7F7] border border-[#D9DEE2] text-[#64717C] shrink-0">
                        {cand.status}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {errorMsg && (
              <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#64717C]">
                Drafts, future-dated entries, and private fields are automatically excluded server-side.
              </span>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0D2C49] text-white text-xs font-semibold rounded-lg hover:bg-[#081D2E] disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#B09C4B]" />
                <span>{loading ? "Synthesizing..." : "Summarize Approved Content"}</span>
              </button>
            </div>
          </form>

          {result && (
            <div className="bg-white border-2 border-[#B09C4B] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#D9DEE2]">
                <div>
                  <h3 className="font-serif text-lg font-medium text-[#081D2E]">
                    Research Synthesis Draft
                  </h3>
                  <p className="text-xs text-[#64717C]">
                    AI-assisted draft synthesis only — verify directly against primary sources; does not constitute peer-reviewed research verification.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#D9DEE2] rounded-lg hover:border-[#0D2C49] text-[#0D2C49]"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? "Copied" : "Copy Summary"}</span>
                </button>
              </div>

              {result.researchSummary.insufficientEvidence && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Evidence across currently approved published records is partial or insufficient for parts of this query.
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0D2C49]">
                  Executive Summary
                </h4>
                <p className="text-sm text-[#081D2E] leading-relaxed whitespace-pre-wrap">
                  {result.researchSummary.executiveSummary}
                </p>
              </div>

              {result.researchSummary.keyFindings.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0D2C49]">
                    Key Findings
                  </h4>
                  <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-[#243748]">
                    {result.researchSummary.keyFindings.map((finding, idx) => (
                      <li key={`kf-${idx}`}>{finding}</li>
                    ))}
                  </ul>
                </div>
              )}

              {result.researchSummary.sources.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0D2C49]">
                    Verified Published Citations ({result.researchSummary.sources.length})
                  </h4>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {result.researchSummary.sources.map((src, idx) => (
                      <li key={`${src.canonicalUrl}-${idx}`}>
                        <a
                          href={src.canonicalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 p-2.5 border border-[#D9DEE2] rounded-lg text-xs hover:border-[#0D2C49] bg-[#F7F7F7]"
                        >
                          <span className="truncate font-medium text-[#081D2E]">
                            [{idx + 1}] {src.title}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 text-[#B09C4B] shrink-0" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.researchSummary.missingInformation.length > 0 && (
                <div className="p-3 bg-[#FAF8F5] border border-[#B09C4B]/60 rounded-lg space-y-1 text-xs text-[#081D2E]">
                  <span className="font-semibold block text-[#0D2C49]">Missing Information Identified:</span>
                  <ul className="list-disc pl-5 space-y-0.5 text-[#243748]">
                    {result.researchSummary.missingInformation.map((item, idx) => (
                      <li key={`miss-${idx}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {result.researchSummary.excludedSourceRefs.length > 0 && (
                <div className="p-3 bg-[#F7F7F7] border border-[#D9DEE2] rounded-lg space-y-1 text-xs text-[#243748]">
                  <span className="font-semibold block text-[#081D2E]">
                    Excluded Source References ({result.researchSummary.excludedSourceRefs.length}):
                  </span>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {result.researchSummary.excludedSourceRefs.map((ref, idx) => (
                      <li key={`excl-${idx}`}>
                        <span className="font-mono">{ref.entityType}:{ref.entityId}</span> — {ref.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

