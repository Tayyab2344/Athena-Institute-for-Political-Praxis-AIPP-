"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  Download,
  Edit,
  ExternalLink,
  Search,
  Copy,
  Check,
  Trash2,
} from "lucide-react";
import { ContentStatus, FormFieldType, FormSubmissionStatus } from "@prisma/client";
import { useRouter } from "next/navigation";

interface FormDetail {
  id: string;
  title: string;
  slug: string;
  status: ContentStatus;
  purpose: string;
  fields: Array<{ key: string; label: string; fieldType: FormFieldType }>;
  events: Array<{ id: string; title: string; slug: string }>;
  _count: { submissions: number };
}

interface SubmissionItem {
  id: string;
  referenceNumber: string;
  submitterName: string | null;
  submitterEmail: string | null;
  answersJson: Record<string, unknown>;
  status: FormSubmissionStatus;
  createdAt: string;
  event?: { id: string; title: string; slug: string } | null;
}

interface AdminFormDetailClientProps {
  form: FormDetail;
  canManageForms: boolean;
  canManageSubmissions: boolean;
  canExport: boolean;
}

export default function AdminFormDetailClient({
  form,
  canManageForms,
  canManageSubmissions,
  canExport,
}: AdminFormDetailClientProps) {
  const router = useRouter();
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [total, setTotal] = useState(form._count.submissions);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<FormSubmissionStatus | "ALL">("ALL");
  const [copied, setCopied] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadSubmissions = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);

      const res = await fetch(`/api/admin/forms/${form.id}/submissions?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setSubmissions(data.items || []);
        setTotal(data.pagination?.total ?? 0);
      }
    } finally {
      setIsLoading(false);
    }
  }, [form.id, search, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => loadSubmissions(), 200);
    return () => clearTimeout(t);
  }, [loadSubmissions]);

  const handleStatusChange = async (submissionId: string, status: FormSubmissionStatus) => {
    const res = await fetch(`/api/admin/forms/${form.id}/submissions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ submissionId, status }),
    });
    if (res.ok) {
      setSubmissions((prev) => prev.map((s) => (s.id === submissionId ? { ...s, status } : s)));
    }
  };

  const handleDeleteForm = async () => {
    setDeleteError(null);
    const res = await fetch(`/api/admin/forms/${form.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setDeleteError(data.error || "Unable to delete form.");
      return;
    }
    router.push("/admin/forms");
    router.refresh();
  };

  const copyLink = () => {
    const url = `${window.location.origin}/forms/${form.slug}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#D9DEE2]">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/forms"
            className="p-2 border border-[#D9DEE2] rounded-lg text-[#081D2E] hover:bg-[#FAF8F5] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#081D2E]">
              {form.title}
            </h1>
            <p className="text-xs font-mono text-[#64717C] mt-0.5">
              /forms/{form.slug} • {form.status} • {total} responses
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D9DEE2] bg-white text-xs font-medium text-[#081D2E] hover:border-[#081D2E] cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? "Copied URL" : "Copy Link"}</span>
          </button>

          {form.status === "PUBLISHED" && (
            <Link
              href={`/forms/${form.slug}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D9DEE2] bg-white text-xs font-medium text-[#081D2E] hover:border-[#081D2E] cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Live Page</span>
            </Link>
          )}

          {canExport && (
            <a
              href={`/api/admin/forms/${form.id}/submissions/export?status=${statusFilter}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#081D2E] text-white text-xs font-medium hover:bg-[#0D2C49] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#B09C4B]" />
              <span>Export CSV</span>
            </a>
          )}

          {canManageForms && (
            <Link
              href={`/admin/forms/${form.id}/edit`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D9DEE2] bg-white text-xs font-medium text-[#081D2E] hover:border-[#081D2E] cursor-pointer"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>Edit Builder</span>
            </Link>
          )}

          {canManageForms && form.status !== "PUBLISHED" && (
            <button
              type="button"
              onClick={handleDeleteForm}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 bg-rose-50/40 text-xs font-medium hover:bg-rose-100 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          )}
        </div>
      </div>

      {deleteError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {deleteError}
        </div>
      )}

      {form.events.length > 0 && (
        <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#D9DEE2] text-xs flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#081D2E]">Linked Events:</span>
          {form.events.map((ev) => (
            <Link
              key={ev.id}
              href={`/admin/events/${ev.id}/edit`}
              className="px-2.5 py-1 rounded-full bg-white border border-[#D9DEE2] text-[#0D2C49] hover:border-[#B09C4B]"
            >
              {ev.title}
            </Link>
          ))}
        </div>
      )}

      <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 shadow-xs">
        <div className="sm:col-span-8 relative">
          <Search className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by reference, name, or email..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
          />
        </div>
        <div className="sm:col-span-4">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as FormSubmissionStatus | "ALL")}
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#D9DEE2] bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="NEW">New</option>
            <option value="REVIEWED">Reviewed</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="WAITLISTED">Waitlisted</option>
            <option value="ARCHIVED">Archived</option>
            <option value="SPAM">Spam</option>
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-xs text-[#64717C] bg-white border border-[#D9DEE2] rounded-xl">
          Loading responses...
        </div>
      ) : submissions.length === 0 ? (
        <div className="p-10 text-center text-xs sm:text-sm text-[#64717C] bg-white border border-[#D9DEE2] rounded-xl">
          No submissions match the selected filters yet.
        </div>
      ) : (
        <div className="space-y-4">
          {submissions.map((sub) => (
            <div key={sub.id} className="bg-white border border-[#D9DEE2] rounded-xl p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9DEE2]/70 pb-3">
                <div>
                  <span className="font-mono text-xs font-bold text-[#0D2C49]">{sub.referenceNumber}</span>
                  <span className="mx-2 text-slate-300">•</span>
                  <span className="text-xs text-[#64717C]">
                    {new Date(sub.createdAt).toLocaleString("en-US")}
                  </span>
                  {sub.event && (
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-[#B09C4B]/15 text-[#081D2E] text-[11px] font-medium">
                      Event: {sub.event.title}
                    </span>
                  )}
                </div>

                {canManageSubmissions ? (
                  <select
                    value={sub.status}
                    onChange={(e) => handleStatusChange(sub.id, e.target.value as FormSubmissionStatus)}
                    className="px-2.5 py-1 text-xs font-medium rounded-lg border border-[#D9DEE2] bg-[#FAF8F5] cursor-pointer"
                  >
                    <option value="NEW">NEW</option>
                    <option value="REVIEWED">REVIEWED</option>
                    <option value="CONFIRMED">CONFIRMED</option>
                    <option value="WAITLISTED">WAITLISTED</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                    <option value="SPAM">SPAM</option>
                  </select>
                ) : (
                  <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                    {sub.status}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {form.fields.map((field) => {
                  const val = sub.answersJson?.[field.key];
                  const formatted = Array.isArray(val)
                    ? val.join(", ")
                    : typeof val === "boolean"
                    ? val ? "Yes" : "No"
                    : val
                    ? String(val)
                    : "—";
                  return (
                    <div key={field.key} className="bg-[#FAF8F5] rounded-lg p-3 border border-[#D9DEE2]/60">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64717C] mb-1">
                        {field.label}
                      </span>
                      <span className="text-[#081D2E] break-words whitespace-pre-wrap">{formatted}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

