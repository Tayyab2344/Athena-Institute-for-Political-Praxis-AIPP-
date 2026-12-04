"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ClipboardList,
  Plus,
  Search,
  ExternalLink,
  Copy,
  Check,
  Inbox,
  Edit,
  Layers,
  Calendar,
} from "lucide-react";
import { ContentStatus, FormPurpose } from "@prisma/client";

interface FormListItem {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  purpose: FormPurpose;
  status: ContentStatus;
  maxSubmissions?: number | null;
  closesAt?: string | null;
  updatedAt: string;
  _count: {
    fields: number;
    submissions: number;
    events: number;
  };
}

interface AdminFormsListClientProps {
  canManageForms: boolean;
  canViewSubmissions: boolean;
}

const PURPOSE_LABELS: Record<FormPurpose, string> = {
  EVENT_REGISTRATION: "Event Registration",
  PROGRAM_ADMISSION: "Program Admission",
  SURVEY: "Survey",
  DATA_COLLECTION: "Data Collection",
  RESEARCH_CALL: "Research Call",
  GENERAL: "General",
};

export default function AdminFormsListClient({
  canManageForms,
  canViewSubmissions,
}: AdminFormsListClientProps) {
  const [forms, setForms] = useState<FormListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [purposeFilter, setPurposeFilter] = useState<FormPurpose | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<ContentStatus | "ALL">("ALL");
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const loadForms = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (purposeFilter !== "ALL") params.set("purpose", purposeFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);

      const res = await fetch(`/api/admin/forms?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to load forms");
      }
      const data = await res.json();
      setForms(data.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load forms");
    } finally {
      setIsLoading(false);
    }
  }, [search, purposeFilter, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadForms();
    }, 200);
    return () => clearTimeout(t);
  }, [loadForms]);

  const handleCopyUrl = (slug: string) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/forms/${slug}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug(null), 1800);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#D9DEE2]">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#081D2E]">
            CMS Forms &amp; Surveys
          </h1>
          <p className="text-xs sm:text-sm font-sans text-[#64717C] mt-0.5">
            Build reusable registration forms, surveys, research calls, and structured data intake pages.
          </p>
        </div>

        {canManageForms && (
          <Link
            href="/admin/forms/new"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#081D2E] text-white text-xs sm:text-sm font-medium hover:bg-[#0D2C49] hover:shadow-md hover:-translate-y-px transition-all duration-150 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 text-[#B09C4B]" />
            <span>Create New Form</span>
          </Link>
        )}
      </div>

      <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 shadow-xs">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, slug, or description..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={purposeFilter}
            onChange={(e) => setPurposeFilter(e.target.value as FormPurpose | "ALL")}
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#D9DEE2] bg-white focus:outline-hidden focus:border-[#B09C4B]"
          >
            <option value="ALL">All Purposes</option>
            {Object.entries(PURPOSE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ContentStatus | "ALL")}
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#D9DEE2] bg-white focus:outline-hidden focus:border-[#B09C4B]"
          >
            <option value="ALL">All Statuses</option>
            <option value="PUBLISHED">Published</option>
            <option value="DRAFT">Draft</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="p-12 text-center text-xs sm:text-sm text-[#64717C] bg-white border border-[#D9DEE2] rounded-xl">
          Loading CMS forms...
        </div>
      ) : forms.length === 0 ? (
        <div className="p-12 text-center bg-white border border-[#D9DEE2] rounded-xl space-y-3">
          <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
          <h2 className="font-serif text-xl font-medium text-[#081D2E]">
            No Forms Created Yet
          </h2>
          <p className="text-xs sm:text-sm text-[#64717C] max-w-md mx-auto">
            Create your first dynamic form for event registration, participant surveys, or fellowship data collection.
          </p>
          {canManageForms && (
            <div className="pt-2">
              <Link
                href="/admin/forms/new"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#081D2E] text-white text-xs font-medium hover:bg-[#0D2C49] transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#B09C4B]" />
                <span>Create First Form</span>
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {forms.map((form) => (
            <div
              key={form.id}
              className="bg-white border border-[#D9DEE2] rounded-xl p-5 flex flex-col justify-between space-y-4 shadow-xs hover:border-[#0D2C49]/40 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-[#0D2C49]/10 text-[#0D2C49]">
                    {PURPOSE_LABELS[form.purpose]}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
                      form.status === "PUBLISHED"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : form.status === "DRAFT"
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : "bg-slate-100 text-slate-600 border border-slate-200"
                    }`}
                  >
                    {form.status}
                  </span>
                </div>

                <h2 className="font-serif text-xl font-semibold text-[#081D2E] leading-snug">
                  {form.title}
                </h2>
                <p className="font-mono text-xs text-[#64717C]">/forms/{form.slug}</p>
                {form.description && (
                  <p className="text-xs text-[#64717C] line-clamp-2">{form.description}</p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[#64717C]">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-[#B09C4B]" />
                    {form._count.fields} fields
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Inbox className="w-3.5 h-3.5 text-[#B09C4B]" />
                    {form._count.submissions} submissions
                  </span>
                  {form._count.events > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#B09C4B]" />
                      {form._count.events} linked events
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-[#D9DEE2]/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {canViewSubmissions && (
                    <Link
                      href={`/admin/forms/${form.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F7F7F7] border border-[#D9DEE2] text-xs font-medium text-[#081D2E] hover:bg-[#081D2E] hover:text-white transition-colors cursor-pointer"
                    >
                      <Inbox className="w-3.5 h-3.5" />
                      <span>Responses ({form._count.submissions})</span>
                    </Link>
                  )}

                  {canManageForms && (
                    <Link
                      href={`/admin/forms/${form.id}/edit`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D9DEE2] text-xs font-medium text-[#081D2E] hover:border-[#0D2C49] hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      <span>Edit Builder</span>
                    </Link>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(form.slug)}
                    className="p-1.5 rounded-lg border border-[#D9DEE2] text-[#64717C] hover:text-[#081D2E] hover:border-[#081D2E] transition-colors cursor-pointer"
                    title="Copy Public Form URL"
                  >
                    {copiedSlug === form.slug ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {form.status === "PUBLISHED" && (
                    <Link
                      href={`/forms/${form.slug}`}
                      target="_blank"
                      className="p-1.5 rounded-lg border border-[#D9DEE2] text-[#64717C] hover:text-[#081D2E] hover:border-[#081D2E] transition-colors cursor-pointer"
                      title="Open Live Form"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

