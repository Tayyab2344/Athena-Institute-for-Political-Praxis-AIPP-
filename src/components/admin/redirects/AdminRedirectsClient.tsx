"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ArrowRightLeft,
  Plus,
  Search,
  ArrowRight,
  ExternalLink,
  Trash2,
  Edit3,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  X,
  Layers,
  ChevronLeft,
  ChevronRight
} from "lucide-react";

interface RedirectRuleItem {
  id: string;
  sourcePath: string;
  destination: string;
  statusCode: number;
  isActive: boolean;
  hitCount: number;
  lastHitAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
}

export default function AdminRedirectsClient() {
  const [rules, setRules] = useState<RedirectRuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RedirectRuleItem | null>(null);
  const [formSource, setFormSource] = useState("");
  const [formDest, setFormDest] = useState("");
  const [formStatus, setFormStatus] = useState<number>(301);
  const [formActive, setFormActive] = useState(true);
  const [formError, setFormError] = useState("");
  const [formSubmitting, setFormSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<RedirectRuleItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const fetchRules = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      params.set("page", String(page));
      params.set("limit", "15");

      const res = await fetch(`/api/admin/redirects?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setRules(data.items || []);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalCount(data.pagination?.total || 0);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void fetchRules();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchRules]);

  const openCreateModal = () => {
    setEditingRule(null);
    setFormSource("");
    setFormDest("");
    setFormStatus(301);
    setFormActive(true);
    setFormError("");
    setModalOpen(true);
  };

  const openEditModal = (rule: RedirectRuleItem) => {
    setEditingRule(rule);
    setFormSource(rule.sourcePath);
    setFormDest(rule.destination);
    setFormStatus(rule.statusCode);
    setFormActive(rule.isActive);
    setFormError("");
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setFormSubmitting(true);

    try {
      const payload = {
        sourcePath: formSource.trim(),
        destination: formDest.trim(),
        statusCode: formStatus,
        isActive: formActive
      };

      let res: Response;
      if (editingRule) {
        res = await fetch(`/api/admin/redirects/${editingRule.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
      } else {
        res = await fetch("/api/admin/redirects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
      }

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Failed to save redirect rule");
        setFormSubmitting(false);
        return;
      }

      setModalOpen(false);
      fetchRules();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Network error occurred");
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleToggleActive = async (rule: RedirectRuleItem) => {
    try {
      const res = await fetch(`/api/admin/redirects/${rule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !rule.isActive })
      });
      if (res.ok) {
        fetchRules();
      }
    } catch { }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/admin/redirects/${deleteTarget.id}`, {
        method: "DELETE"
      });
      if (res.ok) {
        setDeleteTarget(null);
        fetchRules();
      }
    } catch {
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[#D9DEE2]">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-serif text-2xl sm:text-[26px] font-medium text-[#081D2E] tracking-tight">
              URL Redirect Management
            </h1>
            <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-md bg-white border border-[#D9DEE2] text-[#243748]">
              {totalCount} rules
            </span>
          </div>
          <p className="font-sans text-xs sm:text-sm text-[#64717C] mt-1">
            Maintain link equity, resolve legacy URLs, and prevent 404 indexing penalties with guaranteed cycle protection.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-sans font-medium bg-[#0D2C49] text-white hover:bg-[#081D2E] transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#B09C4B]" />
          <span>New Redirect Rule</span>
        </button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-[#D9DEE2]">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by source path or destination..."
            className="w-full pl-9 pr-4 py-2 bg-[#F7F7F7]/60 rounded-lg border border-[#D9DEE2] text-xs font-sans text-[#081D2E] focus:outline-hidden focus:bg-white focus:border-[#0D2C49] focus:ring-1 focus:ring-[#0D2C49]"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-[#F7F7F7] border border-[#D9DEE2] p-0.5 text-xs font-sans">
            {(["ALL", "ACTIVE", "INACTIVE"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setStatusFilter(mode);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer ${statusFilter === mode
                  ? "bg-white text-[#081D2E] shadow-2xs"
                  : "text-[#64717C] hover:text-[#081D2E]"
                  }`}
              >
                {mode === "ALL" ? "All Rules" : mode === "ACTIVE" ? "Active" : "Inactive"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={fetchRules}
            title="Refresh rules"
            className="p-2 rounded-lg bg-white border border-[#D9DEE2] text-[#243748] hover:border-[#0D2C49]/40 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#D9DEE2] shadow-xs overflow-hidden">
        {loading && rules.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-3">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#0D2C49]" />
            <p className="font-sans text-xs">Loading redirect rules...</p>
          </div>
        ) : rules.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <ArrowRightLeft className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="font-serif text-lg font-semibold text-[#081D2E]">
              No Redirect Rules Found
            </h3>
            <p className="font-sans text-xs text-[#64717C] max-w-sm mx-auto">
              {search || statusFilter !== "ALL"
                ? "No redirect rules match your search or filter criteria. Clear filters or create a new rule."
                : "No redirect rules have been configured yet. Create your first 301/308 redirect to manage link traffic."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-sans">
              <thead className="bg-[#F7F7F7] border-b border-[#D9DEE2] text-[#64717C] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Source Path</th>
                  <th className="py-3 px-4">Destination</th>
                  <th className="py-3 px-3 text-center">Status Code</th>
                  <th className="py-3 px-3 text-center">Hits</th>
                  <th className="py-3 px-3 text-center">Active</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9DEE2]/60">
                {rules.map((rule) => {
                  const isExternal =
                    rule.destination.startsWith("http://") ||
                    rule.destination.startsWith("https://");
                  return (
                    <tr
                      key={rule.id}
                      className="hover:bg-[#F7F7F7]/60 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono text-xs text-[#081D2E] font-medium">
                        <span className="inline-block bg-[#0D2C49]/5 text-[#0D2C49] px-2 py-0.5 rounded border border-[#0D2C49]/10">
                          {rule.sourcePath}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-sans text-xs text-[#081D2E]">
                        <div className="flex items-center gap-1.5 font-mono text-xs">
                          <ArrowRight className="w-3 h-3 text-[#B09C4B] shrink-0" />
                          <span className="truncate max-w-xs">{rule.destination}</span>
                          {isExternal && (
                            <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider ${rule.statusCode === 301 || rule.statusCode === 308
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                            }`}
                        >
                          {rule.statusCode}
                        </span>
                      </td>

                      <td className="py-3.5 px-3 text-center font-mono text-xs text-[#64717C]">
                        <div>{rule.hitCount}</div>
                        {rule.lastHitAt && (
                          <span className="text-[10px] text-slate-400 block font-sans">
                            {new Date(rule.lastHitAt).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric"
                            })}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(rule)}
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${rule.isActive ? "bg-emerald-600" : "bg-slate-300"
                            }`}
                          title={rule.isActive ? "Deactivate redirect" : "Activate redirect"}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${rule.isActive ? "translate-x-4" : "translate-x-0"
                              }`}
                          />
                        </button>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(rule)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#0D2C49] hover:bg-[#0D2C49]/5 transition-colors cursor-pointer"
                            title="Edit rule"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(rule)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Delete rule"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="p-4 border-t border-[#D9DEE2] flex items-center justify-between text-xs font-sans text-[#64717C]">
            <div>
              Showing page <span className="font-semibold text-[#081D2E]">{page}</span> of{" "}
              <span className="font-semibold text-[#081D2E]">{totalPages}</span> ({totalCount} total)
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1.5 rounded-lg border border-[#D9DEE2] text-slate-600 hover:bg-[#F7F7F7] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="p-1.5 rounded-lg border border-[#D9DEE2] text-slate-600 hover:bg-[#F7F7F7] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-[#D9DEE2] shadow-2xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-[#D9DEE2] flex items-center justify-between bg-[#F7F7F7]">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-[#0D2C49]" />
                <h3 className="font-serif text-lg font-semibold text-[#081D2E]">
                  {editingRule ? "Edit Redirect Rule" : "Create Redirect Rule"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-[#081D2E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                  Source Path (Incoming URL)
                </label>
                <input
                  type="text"
                  value={formSource}
                  onChange={(e) => setFormSource(e.target.value)}
                  placeholder="/old-perspective-slug"
                  required
                  className="w-full px-3.5 py-2 font-mono text-xs rounded-xl border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#0D2C49] focus:ring-1 focus:ring-[#0D2C49]"
                />
                <span className="text-[11px] font-sans text-slate-500 block">
                  Must start with a slash (e.g. <code>/legacy-route</code>). Cannot point from system paths.
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                  Destination Target
                </label>
                <input
                  type="text"
                  value={formDest}
                  onChange={(e) => setFormDest(e.target.value)}
                  placeholder="/perspectives/new-slug or https://aipp.org.pk/new-slug"
                  required
                  className="w-full px-3.5 py-2 font-mono text-xs rounded-xl border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#0D2C49] focus:ring-1 focus:ring-[#0D2C49]"
                />
                <span className="text-[11px] font-sans text-slate-500 block">
                  Relative path (<code>/research</code>) or strict canonical domain (<code>https://aipp.org.pk/...</code>). External open redirects are strictly blocked.
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-sans font-semibold text-[#081D2E] block">
                    HTTP Status Code
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(parseInt(e.target.value, 10))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#0D2C49]"
                  >
                    <option value={301}>301 — Moved Permanently (SEO standard)</option>
                    <option value={308}>308 — Permanent Redirect (Preserve method)</option>
                    <option value={302}>302 — Found (Temporary)</option>
                    <option value={307}>307 — Temporary Redirect</option>
                  </select>
                </div>

                <div className="space-y-1.5 flex flex-col justify-end">
                  <label className="text-xs font-sans font-semibold text-[#081D2E] block mb-1">
                    Status
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer py-1">
                    <input
                      type="checkbox"
                      checked={formActive}
                      onChange={(e) => setFormActive(e.target.checked)}
                      className="w-4 h-4 rounded border-[#D9DEE2] text-[#0D2C49] focus:ring-[#0D2C49]"
                    />
                    <span className="text-xs font-sans text-[#081D2E]">Active (Live in engine)</span>
                  </label>
                </div>
              </div>

              <div className="pt-4 border-t border-[#D9DEE2] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-sans font-medium text-slate-600 hover:bg-[#F7F7F7] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-[#0D2C49] text-white hover:bg-[#B09C4B] hover:text-[#081D2E] disabled:opacity-50 transition-all duration-300 shadow-xs cursor-pointer"
                >
                  {formSubmitting ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>{editingRule ? "Save Changes" : "Create Rule"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-[#D9DEE2] shadow-2xl max-w-md w-full p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <h3 className="font-serif text-lg font-bold text-[#081D2E]">
                Delete Redirect Rule?
              </h3>
            </div>

            <p className="font-sans text-xs text-[#64717C] leading-relaxed">
              Are you sure you want to permanently delete the redirect from{" "}
              <code className="text-[#081D2E] font-bold">{deleteTarget.sourcePath}</code> to{" "}
              <code className="text-[#081D2E] font-bold">{deleteTarget.destination}</code>?
              This action cannot be undone and inbound traffic to this path will result in a 404 response.
            </p>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-full text-xs font-sans font-medium text-slate-600 hover:bg-[#F7F7F7] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleteLoading}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-sans font-semibold uppercase tracking-wider bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 transition-all duration-300 shadow-xs cursor-pointer"
              >
                {deleteLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

