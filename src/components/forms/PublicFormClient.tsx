"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
} from "lucide-react";
import { FormFieldType, FormPurpose } from "@prisma/client";
import { buttonStyles } from "@/components/ui/Button";

export interface PublicFormFieldData {
  id: string;
  key: string;
  label: string;
  fieldType: FormFieldType;
  placeholder?: string | null;
  helpText?: string | null;
  required: boolean;
  optionsJson?: unknown;
}

export interface PublicFormProps {
  form: {
    id: string;
    title: string;
    slug: string;
    description?: string | null;
    purpose: FormPurpose;
    submitButtonLabel: string;
    fields: PublicFormFieldData[];
  };
  linkedEvent?: {
    id: string;
    title: string;
    slug: string;
    formattedDate: string;
    formattedTimeRange: string;
    timezone: string;
    capacity?: number | null;
  } | null;
  availability: {
    isOpen: boolean;
    closedReason: string | null;
    remainingSpots: number | null;
  };
}

const PURPOSE_BADGE: Record<FormPurpose, string> = {
  EVENT_REGISTRATION: "Convening Registration",
  PROGRAM_ADMISSION: "Program & Fellowship Intake",
  SURVEY: "Institutional Survey",
  DATA_COLLECTION: "Data Collection",
  RESEARCH_CALL: "Research Submission",
  GENERAL: "Institutional Form",
};

export default function PublicFormClient({
  form,
  linkedEvent,
  availability,
}: PublicFormProps) {
  const [answers, setAnswers] = useState<Record<string, unknown>>(() => {
    const init: Record<string, unknown> = {};
    for (const f of form.fields) {
      if (f.fieldType === "CHECKBOX") {
        init[f.key] = Array.isArray(f.optionsJson) && f.optionsJson.length > 0 ? [] : false;
      } else {
        init[f.key] = "";
      }
    }
    return init;
  });

  const [hpWebsite, setHpWebsite] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const setAnswer = (key: string, value: unknown) => {
    setAnswers((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const toggleMultiCheckbox = (key: string, option: string) => {
    const curr = Array.isArray(answers[key]) ? (answers[key] as string[]) : [];
    const exists = curr.includes(option);
    const next = exists ? curr.filter((x) => x !== option) : [...curr, option];
    setAnswer(key, next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!availability.isOpen || isSubmitting) return;

    setErrorMessage(null);
    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const res = await fetch(`/api/forms/${form.slug}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers,
          eventSlug: linkedEvent?.slug,
          hp_website: hpWebsite,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.fieldErrors && typeof data.fieldErrors === "object") {
          setFieldErrors(data.fieldErrors);
        }
        throw new Error(data.error || "Please review your answers and try again.");
      }

      setSubmittedRef(data.referenceNumber || null);
      setSuccessMsg(data.message || "Your submission has been recorded.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to submit form.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        {linkedEvent ? (
          <Link
            href={`/events/${linkedEvent.slug}`}
            className="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[#0D2C49] hover:text-[#B09C4B] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to {linkedEvent.title}</span>
          </Link>
        ) : (
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[#0D2C49] hover:text-[#B09C4B] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>AIPP Home</span>
          </Link>
        )}
      </div>

      <div className="bg-white border border-[#D9DEE2] rounded-3xl shadow-sm overflow-hidden">
        <div className="bg-[#081D2E] text-white p-7 sm:p-10 border-b-[3px] border-[#B09C4B] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-[#B09C4B]/20 text-[#B09C4B] border border-[#B09C4B]/40">
              {PURPOSE_BADGE[form.purpose]}
            </span>

            {availability.remainingSpots !== null && availability.isOpen && (
              <span className="text-xs font-mono text-white/80 bg-white/10 px-3 py-1 rounded-full">
                {availability.remainingSpots} {availability.remainingSpots === 1 ? "spot" : "spots"} remaining
              </span>
            )}
          </div>

          <h1 className="font-serif text-3xl sm:text-4xl font-normal leading-tight text-white">
            {form.title}
          </h1>

          {form.description && (
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed font-sans">
              {form.description}
            </p>
          )}

          {linkedEvent && (
            <div className="mt-4 pt-4 border-t border-white/15 flex flex-wrap items-center gap-4 text-xs text-slate-200">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Calendar className="w-3.5 h-3.5 text-[#B09C4B]" />
                {linkedEvent.formattedDate}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#B09C4B]" />
                {linkedEvent.formattedTimeRange} ({linkedEvent.timezone})
              </span>
            </div>
          )}
        </div>

        <div className="p-6 sm:p-10">
          {submittedRef ? (
            <div className="py-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-2 max-w-lg mx-auto">
                <h2 className="font-serif text-2xl sm:text-3xl font-normal text-[#0D2C49]">
                  Response Recorded
                </h2>
                <p className="inline-block font-mono text-xs font-bold bg-[#FAF8F5] text-[#0D2C49] px-3.5 py-1.5 rounded-full border border-[#D9DEE2]">
                  Reference: {submittedRef}
                </p>
                <p className="text-sm text-[#243748] leading-relaxed pt-1">{successMsg}</p>
              </div>

              <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
                {linkedEvent ? (
                  <Link href={`/events/${linkedEvent.slug}`} className={buttonStyles({ variant: "primary", size: "md" })}>
                    <span>Return to Convening</span>
                    <ArrowUpRight className="w-4 h-4 text-[#B09C4B]" />
                  </Link>
                ) : (
                  <Link href="/" className={buttonStyles({ variant: "primary", size: "md" })}>
                    <span>Return to AIPP Home</span>
                  </Link>
                )}
              </div>
            </div>
          ) : !availability.isOpen ? (
            <div className="py-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="font-serif text-2xl text-[#081D2E]">Submissions Closed</h2>
              <p className="text-sm text-[#64717C] max-w-md mx-auto">
                {availability.closedReason || "This form is currently not accepting new responses."}
              </p>
              <div className="pt-2">
                <Link href="/contact" className={buttonStyles({ variant: "outline", size: "md" })}>
                  <span>Contact Secretariat</span>
                  <ArrowUpRight className="w-4 h-4 text-[#B09C4B]" />
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6" noValidate>
              {errorMessage && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-xs sm:text-sm text-rose-900"
                >
                  <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                  <p>{errorMessage}</p>
                </div>
              )}

              {/* Honeypot */}
              <div className="hidden" aria-hidden="true">
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={hpWebsite}
                  onChange={(e) => setHpWebsite(e.target.value)}
                />
              </div>

              {form.fields.map((field) => {
                const options = Array.isArray(field.optionsJson)
                  ? field.optionsJson.map((o) => String(o))
                  : [];
                const errMsg = fieldErrors[field.key]?.[0];
                const inputBorder = errMsg
                  ? "border-rose-400 bg-rose-50/30 focus:border-rose-500"
                  : "border-[#D9DEE2] focus:border-[#0D2C49]";

                return (
                  <div key={field.id} className="space-y-1.5">
                    {!(field.fieldType === "CHECKBOX" && options.length === 0) && (
                      <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#0D2C49]">
                        {field.label}
                        {field.required && <span className="text-rose-600 ml-1">*</span>}
                      </label>
                    )}

                    {field.fieldType === "TEXTAREA" ? (
                      <textarea
                        rows={4}
                        required={field.required}
                        placeholder={field.placeholder || ""}
                        value={String(answers[field.key] ?? "")}
                        onChange={(e) => setAnswer(field.key, e.target.value)}
                        className={`w-full px-4 py-3 rounded-xl bg-[#FAF8F5] border text-sm text-[#081D2E] focus:outline-hidden focus:bg-white transition-colors ${inputBorder}`}
                      />
                    ) : field.fieldType === "SELECT" ? (
                      <select
                        required={field.required}
                        value={String(answers[field.key] ?? "")}
                        onChange={(e) => setAnswer(field.key, e.target.value)}
                        className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#FAF8F5] border text-sm text-[#081D2E] focus:outline-hidden focus:bg-white transition-colors ${inputBorder}`}
                      >
                        <option value="">Select an option...</option>
                        {options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : field.fieldType === "RADIO" ? (
                      <div className="space-y-2 pt-1">
                        {options.map((opt) => (
                          <label
                            key={opt}
                            className="flex items-center gap-2.5 p-3 rounded-xl border border-[#D9DEE2] bg-[#FAF8F5] hover:border-[#0D2C49] cursor-pointer text-sm text-[#081D2E]"
                          >
                            <input
                              type="radio"
                              name={`field-${field.key}`}
                              checked={answers[field.key] === opt}
                              onChange={() => setAnswer(field.key, opt)}
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                    ) : field.fieldType === "CHECKBOX" ? (
                      options.length > 0 ? (
                        <div className="space-y-2 pt-1">
                          {options.map((opt) => {
                            const selected =
                              Array.isArray(answers[field.key]) &&
                              (answers[field.key] as string[]).includes(opt);
                            return (
                              <label
                                key={opt}
                                className="flex items-center gap-2.5 p-3 rounded-xl border border-[#D9DEE2] bg-[#FAF8F5] hover:border-[#0D2C49] cursor-pointer text-sm text-[#081D2E]"
                              >
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() => toggleMultiCheckbox(field.key, opt)}
                                />
                                <span>{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[#D9DEE2] bg-[#FAF8F5] cursor-pointer text-sm text-[#081D2E]">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={Boolean(answers[field.key])}
                            onChange={(e) => setAnswer(field.key, e.target.checked)}
                          />
                          <span>
                            {field.label}
                            {field.required && <span className="text-rose-600 ml-1">*</span>}
                          </span>
                        </label>
                      )
                    ) : (
                      <input
                        type={
                          field.fieldType === "EMAIL"
                            ? "email"
                            : field.fieldType === "PHONE"
                            ? "tel"
                            : field.fieldType === "NUMBER"
                            ? "number"
                            : field.fieldType === "DATE"
                            ? "date"
                            : field.fieldType === "URL"
                            ? "url"
                            : "text"
                        }
                        required={field.required}
                        placeholder={field.placeholder || ""}
                        value={String(answers[field.key] ?? "")}
                        onChange={(e) => setAnswer(field.key, e.target.value)}
                        className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#FAF8F5] border text-sm text-[#081D2E] focus:outline-hidden focus:bg-white transition-colors ${inputBorder}`}
                      />
                    )}

                    {field.helpText && <p className="text-xs text-[#64717C]">{field.helpText}</p>}
                    {errMsg && <p className="text-xs font-medium text-rose-600">{errMsg}</p>}
                  </div>
                );
              })}

              <div className="pt-4 border-t border-[#D9DEE2]">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={buttonStyles({ variant: "primary", size: "lg", className: "w-full sm:w-auto" })}
                >
                  {isSubmitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                  <span>{isSubmitting ? "Submitting..." : form.submitButtonLabel}</span>
                  {!isSubmitting && <ArrowUpRight className="w-4 h-4 text-[#B09C4B]" />}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

