"use client";

import { useEffect, useState, useTransition, useCallback } from "react";
import Link from "next/link";
import {
  FileText,
  Plus,
  Search,
  X,
  Edit,
  Trash2,
  ExternalLink,
  CheckCircle2,
  Clock,
  History,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Filter,
  AlertTriangle
} from "lucide-react";

interface AdminClientUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface ContentItem {
  id: string;
  key: string;
  group: string;
  description?: string | null;
  publishedVersion: number;
  publishedAt?: string | null;
  publishedBy?: { id: string; name: string; email: string } | null;
  draftVersion: number;
  draftUpdatedAt: string;
  draftUpdatedBy?: { id: string; name: string; email: string } | null;
  lockVersion: number;
  isPublished: boolean;
  hasUnpublishedChanges: boolean;
  revisionCount: number;
}

interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  } catch {
    return "—";
  }
}

export default function AdminContentClient({ user }: { user: AdminClientUser }) {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState("ALL");
  const [selectedStatus, setSelectedStatus] = useState("ALL");
  const [page, setPage] = useState(1);

  const [deleteModalItem, setDeleteModalItem] = useState<ContentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [, startTransition] = useTransition();

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "20");
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      if (selectedGroup !== "ALL") params.set("group", selectedGroup);
      if (selectedStatus !== "ALL") params.set("status", selectedStatus);

      const res = await fetch(`/api/admin/content?${params.toString()}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      setItems(data.items || []);
      setPagination(data.pagination || { total: 0, page: 1, limit: 20, totalPages: 1 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load site content");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, selectedGroup, selectedStatus]);

  useEffect(() => {
    startTransition(() => {
      fetchItems();
    });
  }, [fetchItems]);

  const handleDelete = async () => {
    if (!deleteModalItem) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/admin/content/${deleteModalItem.id}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete content section");
      }
      setDeleteModalItem(null);
      fetchItems();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Deletion failed");
    } finally {
      setDeleting(false);
    }
  };

  const availableGroups = ["ALL", "about", "home", "contact", "governance", "general"];

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#D9DEE2] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-serif text-2xl sm:text-[26px] font-medium text-[#081D2E] tracking-tight">
              Website Content Sections
            </h1>
            <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-md bg-white border border-[#D9DEE2] text-[#243748]">
              {pagination.total} sections
            </span>
          </div>
          <p className="font-sans text-xs sm:text-sm text-[#64717C] mt-1">
            Manage mission statements, executive overviews, founder leadership profiles, and institutional page sections.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => fetchItems()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans font-medium text-[#243748] bg-white border border-[#D9DEE2] hover:border-[#0D2C49]/40 transition-colors cursor-pointer"
            title="Refresh listing"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#64717C] ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <Link
            href="/admin/content/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-sans font-medium text-white bg-[#0D2C49] hover:bg-[#081D2E] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#B09C4B]" />
            <span>New Section</span>
          </Link>
        </div>
      </div>

      <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by key, description, or group..."
              className="w-full pl-9 pr-8 py-2 text-xs font-sans bg-slate-50 border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:bg-white focus:border-[#B09C4B] transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-sans">
            <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-[#D9DEE2]">
              <span className="text-[11px] text-[#64717C] px-2 font-medium">Group:</span>
              <select
                value={selectedGroup}
                onChange={(e) => {
                  setSelectedGroup(e.target.value);
                  setPage(1);
                }}
                className="bg-white border border-[#D9DEE2] text-xs text-[#081D2E] rounded px-2 py-1 focus:outline-hidden cursor-pointer"
              >
                {availableGroups.map((g) => (
                  <option key={g} value={g}>
                    {g === "ALL" ? "All Groups" : g}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-[#D9DEE2]">
              <span className="text-[11px] text-[#64717C] px-2 font-medium">Status:</span>
              <select
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value);
                  setPage(1);
                }}
                className="bg-white border border-[#D9DEE2] text-xs text-[#081D2E] rounded px-2 py-1 focus:outline-hidden cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="PUBLISHED">Published Only</option>
                <option value="DRAFT">Draft Only</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-sans flex items-center justify-between">
          <span>Error loading content: {error}</span>
          <button
            type="button"
            onClick={() => fetchItems()}
            className="underline font-semibold ml-4 hover:text-rose-950 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="bg-white border border-[#D9DEE2] rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-sans">
            <thead className="bg-[#0D2C49] text-white uppercase text-[10px] tracking-wider border-b border-[#D9DEE2]">
              <tr>
                <th className="py-3.5 px-4 font-semibold">Content Key &amp; Group</th>
                <th className="py-3.5 px-4 font-semibold">Section Description</th>
                <th className="py-3.5 px-4 font-semibold">Publication State</th>
                <th className="py-3.5 px-4 font-semibold">Revisions</th>
                <th className="py-3.5 px-4 font-semibold">Last Modified</th>
                <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9DEE2]">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto text-[#B09C4B] mb-2" />
                    <span>Loading website content sections...</span>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 space-y-2">
                    <FileText className="w-8 h-8 mx-auto text-slate-400" />
                    <p className="font-serif text-base text-[#081D2E]">No content sections found</p>
                    <p className="text-xs text-[#64717C] max-w-sm mx-auto">
                      No sections matched your query. Click &quot;New Section&quot; to initialize a new editable institutional copy block.
                    </p>
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col">
                          <Link
                            href={`/admin/content/${item.id}/edit`}
                            className="font-mono text-xs font-semibold text-[#0D2C49] hover:text-[#B09C4B] transition-colors"
                          >
                            {item.key}
                          </Link>
                          <span className="text-[10px] uppercase tracking-wider text-[#64717C] font-semibold mt-0.5">
                            Group: <span className="text-[#081D2E]">{item.group}</span>
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-xs truncate text-slate-700">
                        {item.description || <span className="text-slate-400 italic">No description</span>}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          {item.isPublished ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Published (v{item.publishedVersion})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">
                              <Clock className="w-3 h-3 text-amber-600" />
                              Draft Only
                            </span>
                          )}

                          {item.hasUnpublishedChanges && item.isPublished && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold uppercase tracking-wider bg-blue-50 text-blue-800 border border-blue-200">
                              Unpublished Draft (v{item.draftVersion})
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono text-slate-600 bg-slate-100 border border-slate-200">
                          <History className="w-3 h-3 text-slate-400" />
                          {item.revisionCount} {item.revisionCount === 1 ? "rev" : "revs"}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-slate-600">
                        <div className="flex flex-col text-[11px]">
                          <span>{formatDate(item.draftUpdatedAt)}</span>
                          <span className="text-[10px] text-slate-400 truncate max-w-[120px]">
                            {item.draftUpdatedBy?.name || "System"}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            href={`/admin/content/${item.id}/edit`}
                            className="p-1.5 rounded-md text-slate-600 hover:text-[#0D2C49] hover:bg-slate-100 transition-colors"
                            title="Edit section"
                          >
                            <Edit className="w-4 h-4" />
                          </Link>

                          {item.publishedVersion === 0 && item.revisionCount === 0 && (
                            <button
                              type="button"
                              onClick={() => setDeleteModalItem(item)}
                              className="p-1.5 rounded-md text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Delete unpublished section"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {pagination.totalPages > 1 && (
          <div className="py-3.5 px-4 border-t border-[#D9DEE2] flex items-center justify-between text-xs font-sans">
            <span className="text-slate-600">
              Showing Page <span className="font-semibold text-[#081D2E]">{pagination.page}</span> of{" "}
              <span className="font-semibold text-[#081D2E]">{pagination.totalPages}</span> ({pagination.total} total items)
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1.5 rounded-md border border-[#D9DEE2] text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                disabled={page >= pagination.totalPages}
                className="p-1.5 rounded-md border border-[#D9DEE2] text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {deleteModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#D9DEE2] space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="font-serif text-lg font-semibold text-[#081D2E]">
                Delete Content Section
              </h2>
            </div>

            <p className="font-sans text-xs sm:text-sm text-[#243748] leading-relaxed">
              Are you sure you want to permanently delete the content section{" "}
              <strong className="font-mono text-[#0D2C49]">{deleteModalItem.key}</strong>? This action cannot be undone.
            </p>

            {deleteError && (
              <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-lg border border-rose-200">
                {deleteError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalItem(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg text-xs font-sans font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-lg text-xs font-sans font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

