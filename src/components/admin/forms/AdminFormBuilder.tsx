"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ChevronLeft,
  Save,
  Send,
  Archive,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import { ContentStatus, FormFieldType, FormPurpose } from "@prisma/client";
import { normalizeSlug } from "@/lib/media/slug";

export interface BuilderField {
  key: string;
  label: string;
  fieldType: FormFieldType;
  placeholder: string;
  helpText: string;
  required: boolean;
  optionsText: string;
}

export interface FormBuilderInitialData {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  purpose: FormPurpose;
  status: ContentStatus;
  submitButtonLabel: string;
  successMessage?: string | null;
  maxSubmissions?: number | null;
  closesAt?: string | null;
  sendConfirmationEmail: boolean;
  sendAdminNotification: boolean;
  fields: Array<{
    key: string;
    label: string;
    fieldType: FormFieldType;
    placeholder?: string | null;
    helpText?: string | null;
    required: boolean;
    optionsJson?: unknown;
  }>;
}

interface AdminFormBuilderProps {
  mode: "create" | "edit";
  initialData?: FormBuilderInitialData;
}

const FIELD_TYPES: Array<{ value: FormFieldType; label: string }> = [
  { value: "TEXT", label: "Short Text" },
  { value: "TEXTAREA", label: "Long Paragraph" },
  { value: "EMAIL", label: "Email Address" },
  { value: "PHONE", label: "Phone Number" },
  { value: "NUMBER", label: "Number" },
  { value: "SELECT", label: "Dropdown Select" },
  { value: "RADIO", label: "Single Choice (Radio)" },
  { value: "CHECKBOX", label: "Checkboxes / Consent" },
  { value: "DATE", label: "Date" },
  { value: "URL", label: "Website / Profile URL" },
];

const PRESETS: Record<string, { title: string; purpose: FormPurpose; fields: BuilderField[] }> = {
  EVENT: {
    title: "Convening Delegate Registration",
    purpose: "EVENT_REGISTRATION",
    fields: [
      { key: "full_name", label: "Full Name", fieldType: "TEXT", placeholder: "Ambassador / Dr. / Ms.", helpText: "", required: true, optionsText: "" },
      { key: "email", label: "Email Address", fieldType: "EMAIL", placeholder: "name@institution.org", helpText: "Confirmation details will be sent here.", required: true, optionsText: "" },
      { key: "organization", label: "Institution / Affiliation", fieldType: "TEXT", placeholder: "Ministry, University, or Think Tank", helpText: "", required: true, optionsText: "" },
      { key: "attendance_mode", label: "Attendance Mode", fieldType: "RADIO", placeholder: "", helpText: "", required: true, optionsText: "In-Person\nVirtual" },
      { key: "notes", label: "Dietary or Protocol Notes", fieldType: "TEXTAREA", placeholder: "Optional accreditation or accessibility requirements", helpText: "", required: false, optionsText: "" },
    ],
  },
  SURVEY: {
    title: "Policy Consultation & Stakeholder Survey",
    purpose: "SURVEY",
    fields: [
      { key: "respondent_role", label: "Primary Domain", fieldType: "SELECT", placeholder: "", helpText: "", required: true, optionsText: "Diplomat / Foreign Service\nPolicy Researcher\nCivil Society / Advocacy\nAcademia" },
      { key: "priority_topics", label: "Priority Focus Areas", fieldType: "CHECKBOX", placeholder: "", helpText: "Select all that apply.", required: true, optionsText: "Multilateral Peacebuilding\nAI & Emerging Tech Governance\nCrisis Simulation Labs\nRegional Security" },
      { key: "feedback", label: "Key Policy Recommendations", fieldType: "TEXTAREA", placeholder: "Share your perspective...", helpText: "", required: true, optionsText: "" },
      { key: "email", label: "Email (Optional Follow-up)", fieldType: "EMAIL", placeholder: "name@institution.org", helpText: "", required: false, optionsText: "" },
    ],
  },
  DATA: {
    title: "Fellowship & Cohort Admission Intake",
    purpose: "PROGRAM_ADMISSION",
    fields: [
      { key: "full_name", label: "Applicant Full Name", fieldType: "TEXT", placeholder: "Full legal name", helpText: "", required: true, optionsText: "" },
      { key: "email", label: "Email Address", fieldType: "EMAIL", placeholder: "name@institution.org", helpText: "", required: true, optionsText: "" },
      { key: "phone", label: "Telephone / WhatsApp", fieldType: "PHONE", placeholder: "+92 ...", helpText: "", required: false, optionsText: "" },
      { key: "cv_url", label: "LinkedIn or CV Link", fieldType: "URL", placeholder: "https://...", helpText: "", required: false, optionsText: "" },
      { key: "statement", label: "Statement of Interest", fieldType: "TEXTAREA", placeholder: "Describe your policy focus and leadership goals...", helpText: "", required: true, optionsText: "" },
      { key: "consent", label: "I consent to AIPP reviewing my application details.", fieldType: "CHECKBOX", placeholder: "", helpText: "", required: true, optionsText: "" },
    ],
  },
};

function toSnakeKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "field";
}

export default function AdminFormBuilder({ mode, initialData }: AdminFormBuilderProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle] = useState(initialData?.title || "");
  const [slug, setSlug] = useState(initialData?.slug || "");
  const [isSlugManual, setIsSlugManual] = useState(Boolean(initialData?.slug));
  const [description, setDescription] = useState(initialData?.description || "");
  const [purpose, setPurpose] = useState<FormPurpose>(initialData?.purpose || "GENERAL");
  const [submitButtonLabel, setSubmitButtonLabel] = useState(initialData?.submitButtonLabel || "Submit Response");
  const [successMessage, setSuccessMessage] = useState(initialData?.successMessage || "");
  const [maxSubmissions, setMaxSubmissions] = useState(initialData?.maxSubmissions ? String(initialData.maxSubmissions) : "");
  const [closesAt, setClosesAt] = useState(() => {
    if (!initialData?.closesAt) return "";
    const d = new Date(initialData.closesAt);
    if (isNaN(d.getTime())) return "";
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [sendConfirmationEmail, setSendConfirmationEmail] = useState(initialData?.sendConfirmationEmail ?? true);
  const [sendAdminNotification, setSendAdminNotification] = useState(initialData?.sendAdminNotification ?? true);

  const [fields, setFields] = useState<BuilderField[]>(() => {
    if (initialData?.fields && initialData.fields.length > 0) {
      return initialData.fields.map((f) => ({
        key: f.key,
        label: f.label,
        fieldType: f.fieldType,
        placeholder: f.placeholder || "",
        helpText: f.helpText || "",
        required: f.required,
        optionsText: Array.isArray(f.optionsJson) ? f.optionsJson.join("\n") : "",
      }));
    }
    return PRESETS.EVENT.fields;
  });

  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorIssues, setErrorIssues] = useState<string[]>([]);

  const applyPreset = (key: keyof typeof PRESETS) => {
    const preset = PRESETS[key];
    if (!title.trim()) {
      setTitle(preset.title);
      if (!isSlugManual) setSlug(normalizeSlug(preset.title));
    }
    setPurpose(preset.purpose);
    setFields(preset.fields.map((f) => ({ ...f })));
  };

  const addField = () => {
    const idx = fields.length + 1;
    setFields((prev) => [
      ...prev,
      {
        key: `question_${idx}`,
        label: `Question ${idx}`,
        fieldType: "TEXT",
        placeholder: "",
        helpText: "",
        required: false,
        optionsText: "",
      },
    ]);
  };

  const updateField = (index: number, patch: Partial<BuilderField>) => {
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== index) return f;
        const next = { ...f, ...patch };
        if (patch.label !== undefined && mode === "create" && f.key.startsWith("question_")) {
          next.key = toSnakeKey(patch.label);
        }
        return next;
      })
    );
  };

  const moveField = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeField = (index: number) => {
    if (fields.length <= 1) return;
    setFields((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async (targetStatus: ContentStatus) => {
    if (isSaving || isPending) return;
    setFormError(null);
    setErrorIssues([]);
    setIsSaving(true);

    const payload = {
      title: title.trim(),
      slug: (slug || normalizeSlug(title)).trim(),
      description: description.trim() || null,
      purpose,
      status: targetStatus,
      submitButtonLabel: submitButtonLabel.trim() || "Submit Response",
      successMessage: successMessage.trim() || null,
      maxSubmissions: maxSubmissions.trim() ? Number(maxSubmissions.trim()) : null,
      closesAt: closesAt ? new Date(closesAt).toISOString() : null,
      sendConfirmationEmail,
      sendAdminNotification,
      fields: fields.map((f, idx) => ({
        key: toSnakeKey(f.key || f.label),
        label: f.label.trim(),
        fieldType: f.fieldType,
        placeholder: f.placeholder.trim() || null,
        helpText: f.helpText.trim() || null,
        required: f.required,
        options: f.optionsText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
        orderIndex: idx,
      })),
    };

    try {
      const url = mode === "create" ? "/api/admin/forms" : `/api/admin/forms/${initialData?.id}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string; issues?: string[] };
        if (Array.isArray(data.issues)) setErrorIssues(data.issues);
        throw new Error(data.error || "Failed to save form");
      }

      const saved = await res.json();
      startTransition(() => {
        router.push(`/admin/forms/${saved.id}`);
        router.refresh();
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Unable to save form");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#D9DEE2]">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/forms"
            className="p-2 border border-[#D9DEE2] rounded-lg text-[#081D2E] hover:bg-[#FAF8F5] hover:border-[#0D2C49] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#081D2E]">
              {mode === "create" ? "Create CMS Form" : `Edit Form: ${initialData?.title}`}
            </h1>
            <p className="text-xs sm:text-sm text-[#64717C] mt-0.5">
              Design reusable fields for event registration, surveys, admissions, or structured data capture.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === "edit" && initialData?.status === "PUBLISHED" && (
            <button
              type="button"
              onClick={() => handleSave(ContentStatus.ARCHIVED)}
              disabled={isPending || isSaving}
              className="px-3.5 py-2 border border-[#D9DEE2] rounded-lg text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-100 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <Archive className="w-4 h-4" />
              <span>Archive</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSave(ContentStatus.DRAFT)}
            disabled={isPending || isSaving}
            className="px-4 py-2 border border-[#D9DEE2] bg-white rounded-lg text-xs sm:text-sm font-medium text-[#081D2E] hover:bg-[#FAF8F5] hover:border-[#0D2C49] hover:shadow-xs transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            <Save className="w-4 h-4 text-[#64717C]" />
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave(ContentStatus.PUBLISHED)}
            disabled={isPending || isSaving}
            className="px-4 py-2 bg-[#081D2E] text-white rounded-lg text-xs sm:text-sm font-medium hover:bg-[#0D2C49] hover:shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            <Send className="w-4 h-4 text-[#B09C4B]" />
            <span>{initialData?.status === "PUBLISHED" ? "Update Published" : "Publish Form"}</span>
          </button>
        </div>
      </div>

      {formError && (
        <div role="alert" className="bg-rose-50/70 border border-rose-300 rounded-xl p-4 flex items-start gap-3 text-xs sm:text-sm text-rose-900">
          <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-rose-950">Unable to Save Form</p>
            {errorIssues.length > 0 ? (
              <ul className="list-disc pl-4 space-y-0.5">
                {errorIssues.map((iss, i) => (
                  <li key={i}>{iss}</li>
                ))}
              </ul>
            ) : (
              <p>{formError}</p>
            )}
          </div>
        </div>
      )}

      {mode === "create" && (
        <div className="bg-[#FAF8F5] border border-[#D9DEE2] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#081D2E]">
            <Sparkles className="w-4 h-4 text-[#B09C4B]" />
            <span>Quick Field Presets:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => applyPreset("EVENT")} className="px-3 py-1.5 rounded-lg bg-white border border-[#D9DEE2] text-xs font-medium hover:border-[#081D2E] transition-colors cursor-pointer">
              Event Registration
            </button>
            <button type="button" onClick={() => applyPreset("SURVEY")} className="px-3 py-1.5 rounded-lg bg-white border border-[#D9DEE2] text-xs font-medium hover:border-[#081D2E] transition-colors cursor-pointer">
              Policy Survey
            </button>
            <button type="button" onClick={() => applyPreset("DATA")} className="px-3 py-1.5 rounded-lg bg-white border border-[#D9DEE2] text-xs font-medium hover:border-[#081D2E] transition-colors cursor-pointer">
              Program / Fellowship Intake
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white border border-[#D9DEE2] rounded-xl p-5 space-y-4 shadow-xs">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Form Title <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!isSlugManual) setSlug(normalizeSlug(e.target.value));
                }}
                placeholder="e.g. Diplomatic Roundtable Delegate Registration"
                className="w-full px-3.5 py-2.5 text-base font-serif rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E]">
                  Public Form URL
                </label>
                <button
                  type="button"
                  onClick={() => setIsSlugManual(!isSlugManual)}
                  className="text-[11px] font-medium text-[#B09C4B] hover:text-[#081D2E] cursor-pointer"
                >
                  {isSlugManual ? "Auto-generate" : "Manual override"}
                </button>
              </div>
              <div className="flex items-center">
                <span className="px-3 py-2 text-xs font-mono text-[#64717C] bg-[#F7F7F7] border border-r-0 border-[#D9DEE2] rounded-l-lg">
                  /forms/
                </span>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setIsSlugManual(true);
                    setSlug(normalizeSlug(e.target.value));
                  }}
                  className="flex-1 px-3 py-2 text-xs sm:text-sm font-mono rounded-r-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Instructions / Context
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief guidance displayed above the form fields..."
                className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
              />
            </div>
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-xl p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-[#D9DEE2] pb-3">
              <div>
                <h2 className="font-serif text-lg font-medium text-[#081D2E]">Form Fields</h2>
                <p className="text-xs text-[#64717C]">Define questions, types, required flags, and dropdown/radio choices.</p>
              </div>
              <button
                type="button"
                onClick={addField}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#081D2E] text-white text-xs font-medium hover:bg-[#0D2C49] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#B09C4B]" />
                <span>Add Field</span>
              </button>
            </div>

            <div className="space-y-4">
              {fields.map((field, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-[#FAF8F5] border border-[#D9DEE2] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-[#0D2C49]">
                      Field #{idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => moveField(idx, -1)} disabled={idx === 0} className="p-1 rounded border border-[#D9DEE2] bg-white disabled:opacity-40 hover:border-[#081D2E] cursor-pointer">
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => moveField(idx, 1)} disabled={idx === fields.length - 1} className="p-1 rounded border border-[#D9DEE2] bg-white disabled:opacity-40 hover:border-[#081D2E] cursor-pointer">
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => removeField(idx)} disabled={fields.length <= 1} className="p-1 rounded border border-rose-200 bg-white text-rose-600 disabled:opacity-40 hover:bg-rose-50 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-semibold text-[#081D2E] mb-1">Label *</label>
                      <input
                        type="text"
                        value={field.label}
                        onChange={(e) => updateField(idx, { label: e.target.value })}
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-white border border-[#D9DEE2]"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-[#081D2E] mb-1">Field Type</label>
                      <select
                        value={field.fieldType}
                        onChange={(e) => updateField(idx, { fieldType: e.target.value as FormFieldType })}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white border border-[#D9DEE2]"
                      >
                        {FIELD_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-[#081D2E] mb-1">Column Key</label>
                      <input
                        type="text"
                        value={field.key}
                        onChange={(e) => updateField(idx, { key: toSnakeKey(e.target.value) })}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-white border border-[#D9DEE2]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={field.placeholder}
                      onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                      placeholder="Placeholder hint (optional)"
                      className="w-full px-3 py-1.5 text-xs rounded-lg bg-white border border-[#D9DEE2]"
                    />
                    <input
                      type="text"
                      value={field.helpText}
                      onChange={(e) => updateField(idx, { helpText: e.target.value })}
                      placeholder="Helper text below field (optional)"
                      className="w-full px-3 py-1.5 text-xs rounded-lg bg-white border border-[#D9DEE2]"
                    />
                  </div>

                  {(field.fieldType === "SELECT" || field.fieldType === "RADIO" || field.fieldType === "CHECKBOX") && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#081D2E] mb-1">
                        Options (one per line{field.fieldType === "CHECKBOX" ? " — leave blank for single consent checkbox" : " *"})
                      </label>
                      <textarea
                        rows={3}
                        value={field.optionsText}
                        onChange={(e) => updateField(idx, { optionsText: e.target.value })}
                        placeholder={"Option A\nOption B\nOption C"}
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-white border border-[#D9DEE2]"
                      />
                    </div>
                  )}

                  <label className="inline-flex items-center gap-2 text-xs text-[#081D2E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(e) => updateField(idx, { required: e.target.checked })}
                      className="rounded border-[#D9DEE2]"
                    />
                    <span>Required field</span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white border border-[#D9DEE2] rounded-xl p-5 space-y-4 shadow-xs">
            <h3 className="font-serif text-base font-medium text-[#081D2E] border-b border-[#D9DEE2] pb-2">
              Form Configuration
            </h3>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">Purpose</label>
              <select
                value={purpose}
                onChange={(e) => setPurpose(e.target.value as FormPurpose)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#D9DEE2] bg-white"
              >
                <option value="EVENT_REGISTRATION">Event Registration</option>
                <option value="PROGRAM_ADMISSION">Program / Fellowship Admission</option>
                <option value="SURVEY">Survey / Consultation</option>
                <option value="DATA_COLLECTION">Data Collection</option>
                <option value="RESEARCH_CALL">Research Call / Submission</option>
                <option value="GENERAL">General Form</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">Submit Button Label</label>
              <input
                type="text"
                value={submitButtonLabel}
                onChange={(e) => setSubmitButtonLabel(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#D9DEE2]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">Success Message</label>
              <textarea
                rows={2}
                value={successMessage}
                onChange={(e) => setSuccessMessage(e.target.value)}
                placeholder="Custom confirmation message shown after submitting..."
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#D9DEE2]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 pt-2 border-t border-[#D9DEE2]">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">Max Submissions Cap</label>
                <input
                  type="number"
                  min={1}
                  value={maxSubmissions}
                  onChange={(e) => setMaxSubmissions(e.target.value)}
                  placeholder="Unlimited"
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono rounded-lg border border-[#D9DEE2]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">Closing Date & Time</label>
                <input
                  type="datetime-local"
                  value={closesAt}
                  onChange={(e) => setClosesAt(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#D9DEE2]"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-[#D9DEE2] text-xs text-[#081D2E]">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendConfirmationEmail}
                  onChange={(e) => setSendConfirmationEmail(e.target.checked)}
                  className="mt-0.5 rounded border-[#D9DEE2]"
                />
                <span>Send confirmation email to respondent (when Email field is collected)</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendAdminNotification}
                  onChange={(e) => setSendAdminNotification(e.target.checked)}
                  className="mt-0.5 rounded border-[#D9DEE2]"
                />
                <span>Send admin alert email to Secretariat notification address</span>
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

