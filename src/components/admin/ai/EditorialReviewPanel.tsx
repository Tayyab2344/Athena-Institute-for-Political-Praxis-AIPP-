"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, CheckSquare, RefreshCw, Square, X } from "lucide-react";
import { sanitizeHtmlContent } from "@/lib/perspectives/content";
import {
  EditorialConflictItem,
  detectEditorialFieldConflicts
} from "@/lib/ai/client/editorialClient";

export interface ReviewFieldItem {
  key: string;
  label: string;
  originalValue: string;
  proposedValue: string;
  isHtmlPreview?: boolean;
  multiline?: boolean;
}

interface EditorialReviewPanelProps {
  title: string;
  subtitle?: string;
  modelLabel?: string;
  advisoryNote: string;
  fields: ReviewFieldItem[];
  baseSnapshot: Record<string, string>;
  currentSnapshot: Record<string, string>;
  warnings?: string[];
  notes?: string[];
  isRegenerating?: boolean;
  onAccept: (acceptedValues: Record<string, string>) => void;
  onReject: () => void;
  onRegenerate: () => void;
}

export default function EditorialReviewPanel({
  title,
  subtitle,
  modelLabel,
  advisoryNote,
  fields,
  baseSnapshot,
  currentSnapshot,
  warnings = [],
  notes = [],
  isRegenerating = false,
  onAccept,
  onReject,
  onRegenerate
}: EditorialReviewPanelProps) {
  const [editedValues, setEditedValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const f of fields) {
      initial[f.key] = f.proposedValue;
    }
    return initial;
  });

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(
    () => new Set(fields.map((f) => f.key))
  );

  const [conflicts, setConflicts] = useState<EditorialConflictItem[]>([]);
  const [forceOverwriteConfirmed, setForceOverwriteConfirmed] = useState(false);

  const fieldsSignature = useMemo(
    () => fields.map((f) => `${f.key}:${f.proposedValue}`).join("|"),
    [fields]
  );

  const [prevFieldsSignature, setPrevFieldsSignature] = useState(fieldsSignature);
  if (prevFieldsSignature !== fieldsSignature) {
    setPrevFieldsSignature(fieldsSignature);
    const nextValues: Record<string, string> = {};
    for (const f of fields) {
      nextValues[f.key] = f.proposedValue;
    }
    setEditedValues(nextValues);
    setSelectedKeys(new Set(fields.map((f) => f.key)));
    setConflicts([]);
    setForceOverwriteConfirmed(false);
  }

  const toggleField = (key: string) => {
    setConflicts((prev) => prev.filter((c) => c.key !== key));
    setForceOverwriteConfirmed(false);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleFieldEdit = (key: string, value: string) => {
    setEditedValues((prev) => ({ ...prev, [key]: value }));
  };

  const executeApply = (keysToApply: string[], bypassConflictCheck: boolean) => {
    if (keysToApply.length === 0) return;

    const labelsMap: Record<string, string> = {};
    for (const f of fields) labelsMap[f.key] = f.label;

    if (!bypassConflictCheck) {
      const check = detectEditorialFieldConflicts({
        baseSnapshot,
        currentSnapshot,
        selectedKeys: keysToApply,
        labels: labelsMap
      });
      if (check.hasConflicts) {
        setConflicts(check.conflicts);
        return;
      }
    }

    const accepted: Record<string, string> = {};
    for (const key of keysToApply) {
      accepted[key] = editedValues[key] ?? "";
    }
    setConflicts([]);
    onAccept(accepted);
  };

  const handleApplySelected = () => {
    executeApply(Array.from(selectedKeys), forceOverwriteConfirmed);
  };

  const handleAcceptAll = () => {
    const allKeys = fields.map((f) => f.key);
    setSelectedKeys(new Set(allKeys));
    executeApply(allKeys, forceOverwriteConfirmed);
  };

  return (
    <section
      aria-label="AI Editorial Comparison and Review"
      className="border-2 border-[#B09C4B] bg-white rounded-xl shadow-md overflow-hidden"
    >
      <div className="bg-[#0D2C49] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#B09C4B]/40">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-serif text-base font-semibold text-white">{title}</h3>
            <span className="text-[11px] font-mono px-2 py-0.5 bg-[#081D2E] border border-[#B09C4B]/50 text-[#B09C4B] rounded-sm">
              Draft Review Only
            </span>
          </div>
          {subtitle && <p className="text-xs text-white/80 mt-0.5">{subtitle}</p>}
        </div>
        {modelLabel && (
          <span className="text-[11px] font-mono text-white/75">{modelLabel}</span>
        )}
      </div>

      <div className="p-4 sm:p-5 space-y-4 bg-[#F7F7F7]">
        <p className="text-xs text-[#243748] bg-white border border-[#D9DEE2] border-l-2 border-l-[#B09C4B] px-3 py-2 rounded-sm">
          {advisoryNote}
        </p>

        {warnings.length > 0 && (
          <div
            role="note"
            className="bg-[#FAF8F5] border border-[#B09C4B]/60 rounded-lg p-3 space-y-1 text-xs text-[#081D2E]"
          >
            <p className="font-semibold text-[#0D2C49]">Missing details / editorial verification needed:</p>
            <ul className="list-disc pl-5 space-y-0.5 text-[#243748]">
              {warnings.map((w, idx) => (
                <li key={`warn-${idx}`}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {notes.length > 0 && (
          <div className="bg-white border border-[#D9DEE2] rounded-lg p-3 space-y-1 text-xs text-[#243748]">
            <p className="font-semibold text-[#081D2E]">Editorial Notes:</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {notes.map((n, idx) => (
                <li key={`note-${idx}`}>{n}</li>
              ))}
            </ul>
          </div>
        )}

        {conflicts.length > 0 && (
          <div
            role="alert"
            className="border-2 border-amber-500 bg-amber-50 rounded-lg p-4 space-y-3 text-xs text-[#081D2E]"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-950">
                  Concurrent Editing Conflict Detected
                </p>
                <p className="text-amber-900">
                  The editor content changed after AI generation started. Review the conflicting fields below before deciding whether to keep your current edits or overwrite with the AI draft.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {conflicts.map((c) => (
                <div key={c.key} className="bg-white border border-amber-300 rounded p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#081D2E]">{c.label}</span>
                    <button
                      type="button"
                      onClick={() => toggleField(c.key)}
                      className="text-[11px] font-semibold text-[#0D2C49] underline hover:text-[#081D2E]"
                    >
                      Keep Current Editor Version (Skip)
                    </button>
                  </div>
                  <p className="text-[11px] text-[#64717C] line-clamp-2">
                    Current editor value: {c.currentValue || "(empty)"}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => executeApply(Array.from(selectedKeys), true)}
                className="px-3 py-1.5 bg-[#081D2E] text-white rounded text-xs font-semibold hover:bg-[#0D2C49]"
              >
                Overwrite With Selected AI Draft
              </button>
              <button
                type="button"
                onClick={() => setConflicts([])}
                className="px-3 py-1.5 bg-white border border-[#D9DEE2] rounded text-xs font-medium text-[#081D2E] hover:bg-[#F7F7F7]"
              >
                Dismiss Warning
              </button>
            </div>
          </div>
        )}

        <div className="space-y-4">
          {fields.map((field) => {
            const isChecked = selectedKeys.has(field.key);
            const editedVal = editedValues[field.key] ?? "";
            const hasConflict = conflicts.some((c) => c.key === field.key);

            return (
              <div
                key={field.key}
                className={`bg-white border rounded-lg overflow-hidden ${
                  hasConflict ? "border-amber-500" : "border-[#D9DEE2]"
                }`}
              >
                <div className="px-3.5 py-2.5 bg-[#F7F7F7] border-b border-[#D9DEE2] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleField(field.key)}
                    aria-pressed={isChecked}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-[#081D2E] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] rounded-xs"
                  >
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 text-[#0D2C49]" />
                    ) : (
                      <Square className="w-4 h-4 text-[#64717C]" />
                    )}
                    <span>{field.label}</span>
                  </button>
                  <span className="text-[11px] font-mono text-[#64717C]">
                    {isChecked ? "Will apply" : "Skipped"}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#D9DEE2]">
                  <div className="p-3 space-y-1.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#64717C]">
                      Original Editor Content
                    </span>
                    {field.isHtmlPreview ? (
                      <div
                        className="text-xs text-[#243748] max-h-48 overflow-y-auto prose prose-sm max-w-none"
                        dangerouslySetInnerHTML={{
                          __html: sanitizeHtmlContent(field.originalValue || "<p>(Empty)</p>")
                        }}
                      />
                    ) : (
                      <div className="text-xs text-[#243748] whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
                        {field.originalValue || "(Empty)"}
                      </div>
                    )}
                  </div>

                  <div className="p-3 space-y-2 bg-white">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#0D2C49]">
                      Generated Suggestion (Editable Before Acceptance)
                    </span>
                    {field.multiline || field.isHtmlPreview ? (
                      <textarea
                        value={editedVal}
                        onChange={(e) => handleFieldEdit(field.key, e.target.value)}
                        rows={field.isHtmlPreview ? 6 : 3}
                        aria-label={`Edit proposed ${field.label}`}
                        className="w-full px-2.5 py-2 text-xs font-sans text-[#081D2E] border border-[#D9DEE2] rounded focus:outline-hidden focus:border-[#B09C4B]"
                      />
                    ) : (
                      <input
                        type="text"
                        value={editedVal}
                        onChange={(e) => handleFieldEdit(field.key, e.target.value)}
                        aria-label={`Edit proposed ${field.label}`}
                        className="w-full px-2.5 py-1.5 text-xs font-sans text-[#081D2E] border border-[#D9DEE2] rounded focus:outline-hidden focus:border-[#B09C4B]"
                      />
                    )}

                    {field.isHtmlPreview && (
                      <div className="pt-1 border-t border-[#F7F7F7]">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64717C] mb-1">
                          Rendered TipTap Preview
                        </span>
                        <div
                          className="p-2.5 rounded border border-[#D9DEE2] bg-[#F7F7F7] text-xs text-[#081D2E] max-h-48 overflow-y-auto prose prose-sm max-w-none"
                          dangerouslySetInnerHTML={{
                            __html: sanitizeHtmlContent(editedVal)
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#D9DEE2]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAcceptAll}
              disabled={isRegenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0D2C49] text-white text-xs font-semibold rounded-lg hover:bg-[#081D2E] disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Accept All</span>
            </button>
            <button
              type="button"
              onClick={handleApplySelected}
              disabled={isRegenerating || selectedKeys.size === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#0D2C49] text-[#0D2C49] text-xs font-semibold rounded-lg hover:bg-[#0D2C49] hover:text-white disabled:opacity-50"
            >
              <span>Apply Selected ({selectedKeys.size})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRegenerate}
              disabled={isRegenerating}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#D9DEE2] text-[#081D2E] text-xs font-medium rounded-lg hover:bg-[#F7F7F7] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? "animate-spin motion-reduce:animate-none" : ""}`} />
              <span>Regenerate</span>
            </button>
            <button
              type="button"
              onClick={onReject}
              disabled={isRegenerating}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-rose-200 text-rose-700 text-xs font-medium rounded-lg hover:bg-rose-50 disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reject</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

