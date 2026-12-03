"use client";

import { useEffect, useState, useTransition, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  PenSquare,
  Plus,
  Search,
  X,
  Edit,
  Trash2,
  ExternalLink,
  Sparkles,
  CheckCircle2,
  Clock,
  Archive,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Filter,
  FileText,
  User,
  Tag as TagIcon
} from "lucide-react";
import { PerspectiveType, ContentStatus } from "@prisma/client";

interface PerspectiveItem {
  id: string;
  title: string;
  slug: string;
  type: PerspectiveType;
  excerpt: string;
  readingTimeMinutes: number;
  featured: boolean;
  status: ContentStatus;
  publishedAt: string | null;
  scheduledAt: string | null;
  createdAt: string;
  updatedAt: string;
  institutionalByline: string | null;
  author?: {
    id: string;
    name: string;
    position?: string | null;
    affiliation?: string | null;
  } | null;
  coverImageAsset?: {
    id: string;
    secureUrl: string;
    originalFilename: string;
  } | null;
  tags?: {
    tag: {
      id: string;
      name: string;
      slug: string;
    };
  }[];
}

interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface AuthorOption {
  id: string;
  name: string;
}

const TYPE_LABELS: Record<PerspectiveType, string> = {
  COMMENTARY: "Commentary",
  POLICY_BRIEF: "Policy Brief",
  EXPERT_PERSPECTIVE: "Expert Perspective",
  INSTITUTIONAL_STATEMENT: "Statement",
  BLOG_POST: "Blog Post"
};

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  } catch {
    return iso;
  }
}

export default function AdminPerspectivesClient() {
  const [, startTransition] = useTransition();

  const [perspectives, setPerspectives] = useState<PerspectiveItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 0
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [authorFilter, setAuthorFilter] = useState("ALL");
  const [tagFilter, setTagFilter] = useState("");
  const [featuredFilter, setFeaturedFilter] = useState("ALL");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);

  const [authors, setAuthors] = useState<AuthorOption[]>([]);
  const [itemToDelete, setItemToDelete] = useState<PerspectiveItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    async function loadAuthors() {
      try {
        const res = await fetch("/api/authors?limit=100");
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.authors)) {
            setAuthors(data.authors);
          }
        }
      } catch {
      }
    }
    loadAuthors();
  }, []);

  const fetchPerspectives = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(limit));
      params.set("sort", sort);

      if (appliedSearch) params.set("search", appliedSearch);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (typeFilter !== "ALL") params.set("type", typeFilter);
      if (authorFilter !== "ALL") params.set("authorId", authorFilter);
      if (tagFilter) params.set("tag", tagFilter);
      if (featuredFilter !== "ALL") params.set("featured", featuredFilter);

      const res = await fetch(`/api/admin/perspectives?${params.toString()}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to load perspectives");
      }

      const data = await res.json();
      setPerspectives(data.items || []);
      setPagination(data.pagination || { total: 0, page: 1, limit, totalPages: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load perspectives");
    } finally {
      setLoading(false);
    }
  }, [page, limit, sort, appliedSearch, statusFilter, typeFilter, authorFilter, tagFilter, featuredFilter]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void fetchPerspectives();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchPerspectives]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setAppliedSearch("");
    setPage(1);
  };

  const handleClearAllFilters = () => {
    setSearchInput("");
    setAppliedSearch("");
    setStatusFilter("ALL");
    setTypeFilter("ALL");
    setAuthorFilter("ALL");
    setTagFilter("");
    setFeaturedFilter("ALL");
    setSort("newest");
    setPage(1);
  };

  const handleDeleteConfirm = async () => {
    if (!itemToDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/perspectives/${itemToDelete.id}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to delete perspective");
      }
      setItemToDelete(null);
      fetchPerspectives();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete perspective");
    } finally {
      setDeleting(false);
    }
  };

  const activeFilterCount =
    (appliedSearch ? 1 : 0) +
    (statusFilter !== "ALL" ? 1 : 0) +
    (typeFilter !== "ALL" ? 1 : 0) +
    (authorFilter !== "ALL" ? 1 : 0) +
    (tagFilter ? 1 : 0) +
    (featuredFilter !== "ALL" ? 1 : 0);

  return (
    <div className="space-y-6 pb-12">
      <div className="pb-5 border-b border-[#D9DEE2] flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-serif text-2xl sm:text-[26px] font-medium text-[#081D2E] tracking-tight">
              Perspectives & Analysis
            </h1>
            <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-md bg-white border border-[#D9DEE2] text-[#243748]">
              {pagination.total} articles
            </span>
          </div>
          <p className="text-xs sm:text-sm font-sans text-[#64717C] leading-relaxed">
            Manage policy briefs, expert perspectives, institutional statements, and analytical commentary.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => fetchPerspectives()}
            disabled={loading}
            className="p-2 text-[#243748] bg-white border border-[#D9DEE2] rounded-lg hover:border-[#0D2C49]/40 disabled:opacity-50 transition-colors cursor-pointer"
            title="Refresh listing"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <Link
            href="/admin/perspectives/new"
            className="px-3.5 py-2 bg-[#0D2C49] text-white text-xs sm:text-sm font-sans font-medium rounded-lg hover:bg-[#081D2E] transition-colors flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4 text-[#B09C4B]" /> New Perspective
          </Link>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#D9DEE2] shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <form onSubmit={handleSearchSubmit} className="flex-1 max-w-md relative">
            <Search className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by title, excerpt or slug..."
              className="w-full pl-9 pr-9 py-2 text-xs font-sans bg-white border border-[#D9DEE2] rounded-lg focus:outline-hidden focus:border-[#B09C4B]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64717C] hover:text-[#081D2E]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          <div className="flex items-center gap-2 text-xs font-sans text-[#64717C]">
            <span>Sort:</span>
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 bg-white border border-[#D9DEE2] rounded-lg text-xs font-sans text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              <option value="newest">Recently Created</option>
              <option value="published">Recently Published</option>
              <option value="title">Title (A-Z)</option>
              <option value="oldest">Oldest</option>
            </select>
          </div>
        </div>

        <div className="pt-3 border-t border-[#D9DEE2] flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-sans font-medium text-[#081D2E]">
            <Filter className="w-3.5 h-3.5 text-[#B09C4B]" /> Filters:
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1 text-xs font-sans bg-white border border-[#D9DEE2] rounded-md focus:outline-hidden focus:border-[#B09C4B]"
          >
            <option value="ALL">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="ARCHIVED">Archived</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1 text-xs font-sans bg-white border border-[#D9DEE2] rounded-md focus:outline-hidden focus:border-[#B09C4B]"
          >
            <option value="ALL">All Types</option>
            <option value="COMMENTARY">Commentary</option>
            <option value="POLICY_BRIEF">Policy Brief</option>
            <option value="EXPERT_PERSPECTIVE">Expert Perspective</option>
            <option value="INSTITUTIONAL_STATEMENT">Institutional Statement</option>
            <option value="BLOG_POST">Blog Post</option>
          </select>

          <select
            value={authorFilter}
            onChange={(e) => {
              setAuthorFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1 text-xs font-sans bg-white border border-[#D9DEE2] rounded-md focus:outline-hidden focus:border-[#B09C4B]"
          >
            <option value="ALL">All Authors</option>
            {authors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            value={featuredFilter}
            onChange={(e) => {
              setFeaturedFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1 text-xs font-sans bg-white border border-[#D9DEE2] rounded-md focus:outline-hidden focus:border-[#B09C4B]"
          >
            <option value="ALL">Featured (Any)</option>
            <option value="true">Featured Only</option>
            <option value="false">Standard Only</option>
          </select>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleClearAllFilters}
              className="px-2.5 py-1 text-xs font-sans text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-md transition-colors"
            >
              Reset Filters ({activeFilterCount})
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="text-sm font-sans">{error}</div>
          <button
            onClick={() => fetchPerspectives()}
            className="px-3 py-1 bg-rose-600 text-white text-xs font-sans rounded-md hover:bg-rose-700 transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-[#D9DEE2] shadow-xs overflow-hidden">
        {loading ? (
          <div className="divide-y divide-[#D9DEE2]">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="p-4 sm:p-5 flex items-center justify-between gap-4 animate-pulse">
                <div className="flex items-center gap-4 flex-1">
                  <div className="w-16 h-12 bg-gray-200 rounded-md shrink-0" />
                  <div className="space-y-2 flex-1">
                    <div className="h-4 bg-gray-200 rounded w-2/3" />
                    <div className="h-3 bg-gray-200 rounded w-1/3" />
                  </div>
                </div>
                <div className="h-6 bg-gray-200 rounded-full w-20" />
              </div>
            ))}
          </div>
        ) : perspectives.length === 0 ? (
          <div className="p-12 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#F7F7F7] border border-[#D9DEE2] flex items-center justify-center mx-auto text-[#64717C]">
              <PenSquare className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-serif text-lg font-medium text-[#081D2E]">
                No perspectives found
              </h3>
              <p className="text-xs font-sans text-[#64717C] max-w-sm mx-auto">
                {activeFilterCount > 0
                  ? "Try adjusting your search criteria or resetting active filters."
                  : "No perspectives published or drafted yet. Create your first article."}
              </p>
            </div>
            {activeFilterCount > 0 ? (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="px-4 py-2 text-xs font-sans font-medium text-[#0D2C49] bg-white border border-[#D9DEE2] rounded-lg hover:bg-[#F7F7F7]"
              >
                Clear all filters
              </button>
            ) : (
              <Link
                href="/admin/perspectives/new"
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0D2C49] text-white text-xs font-sans font-medium rounded-lg hover:bg-[#081D2E]"
              >
                <Plus className="w-4 h-4 text-[#B09C4B]" /> Create First Perspective
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F7F7] border-b border-[#D9DEE2] text-[10px] font-sans font-semibold uppercase tracking-wider text-[#64717C]">
                  <th className="py-3 px-4 sm:px-6">Article</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Author / Byline</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4 sm:px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9DEE2] text-xs font-sans">
                {perspectives.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F7F7F7]/60 transition-colors">
                    <td className="py-3.5 px-4 sm:px-6 max-w-xs md:max-w-md">
                      <div className="flex items-start gap-3">
                        <div className="w-14 h-11 rounded-md bg-[#F0F2F4] border border-[#D9DEE2] overflow-hidden shrink-0 flex items-center justify-center relative">
                          {item.coverImageAsset?.secureUrl ? (
                            <Image
                              src={item.coverImageAsset.secureUrl}
                              alt={item.title}
                              fill
                              sizes="56px"
                              className="object-cover"
                            />
                          ) : (
                            <FileText className="w-5 h-5 text-[#64717C]" />
                          )}
                        </div>

                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5">
                            {item.featured && (
                              <span title="Featured">
                                <Sparkles className="w-3.5 h-3.5 text-[#B09C4B] shrink-0" />
                              </span>
                            )}
                            <Link
                              href={`/admin/perspectives/${item.id}/edit`}
                              className="font-serif text-sm font-medium text-[#081D2E] hover:text-[#0D2C49] hover:underline truncate block"
                            >
                              {item.title}
                            </Link>
                          </div>
                          <p className="text-[11px] font-sans text-[#64717C] truncate">
                            {item.excerpt}
                          </p>
                          <div className="flex items-center gap-2 text-[10px] font-mono text-[#64717C] pt-0.5">
                            <span>/{item.slug}</span>
                            <span>·</span>
                            <span>{item.readingTimeMinutes}m read</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 bg-[#0D2C49]/5 border border-[#0D2C49]/10 text-[#0D2C49] rounded-md text-[10px] font-sans font-medium">
                        {TYPE_LABELS[item.type] || item.type}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-sans font-semibold uppercase tracking-wider ${
                          item.status === "PUBLISHED"
                            ? "bg-emerald-100 text-emerald-800"
                            : item.status === "ARCHIVED"
                            ? "bg-gray-100 text-gray-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {item.status === "PUBLISHED" ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {item.status}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 max-w-[180px] truncate">
                      {item.author ? (
                        <div className="flex items-center gap-1.5 text-xs text-[#081D2E]">
                          <User className="w-3 h-3 text-[#64717C] shrink-0" />
                          <span className="truncate">{item.author.name}</span>
                        </div>
                      ) : item.institutionalByline ? (
                        <span className="text-xs text-[#64717C] italic truncate block">
                          {item.institutionalByline}
                        </span>
                      ) : (
                        <span className="text-xs text-[#64717C]">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-[11px] font-sans text-[#64717C] space-y-0.5">
                      <div>Pub: {formatDate(item.publishedAt)}</div>
                      <div className="text-[10px]">Upd: {formatDate(item.updatedAt)}</div>
                    </td>

                    <td className="py-3.5 px-4 sm:px-6 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <a
                          href={`/api/perspectives/${item.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 text-[#64717C] hover:text-[#0D2C49] hover:bg-gray-100 rounded-md transition-colors"
                          title="Preview article"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <Link
                          href={`/admin/perspectives/${item.id}/edit`}
                          className="p-1.5 text-[#64717C] hover:text-[#0D2C49] hover:bg-gray-100 rounded-md transition-colors"
                          title="Edit article"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setItemToDelete(item)}
                          className="p-1.5 text-[#64717C] hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                          title="Delete article"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="p-4 sm:px-6 bg-[#F7F7F7] border-t border-[#D9DEE2] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-sans text-[#64717C]">
            <div>
              Showing{" "}
              <span className="font-semibold text-[#081D2E]">
                {(pagination.page - 1) * pagination.limit + 1}
              </span>{" "}
              to{" "}
              <span className="font-semibold text-[#081D2E]">
                {Math.min(pagination.page * pagination.limit, pagination.total)}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-[#081D2E]">
                {pagination.total}
              </span>{" "}
              perspectives
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage(page - 1)}
                disabled={page <= 1}
                className="px-2.5 py-1 bg-white border border-[#D9DEE2] rounded-md text-xs font-medium text-[#081D2E] hover:bg-gray-50 disabled:opacity-40 transition-colors flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>

              <span className="px-2 font-mono text-[11px]">
                {pagination.page} / {pagination.totalPages}
              </span>

              <button
                type="button"
                onClick={() => setPage(page + 1)}
                disabled={page >= pagination.totalPages}
                className="px-2.5 py-1 bg-white border border-[#D9DEE2] rounded-md text-xs font-medium text-[#081D2E] hover:bg-gray-50 disabled:opacity-40 transition-colors flex items-center gap-1"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {itemToDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-rose-200 max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <Trash2 className="w-5 h-5" />
              <h3 className="font-serif text-lg font-medium text-[#081D2E]">
                Delete Perspective?
              </h3>
            </div>
            <p className="text-xs font-sans text-[#64717C] leading-relaxed">
              Are you sure you want to permanently delete &ldquo;{itemToDelete.title}&rdquo;?
              This action cannot be undone. Any linked media assets will remain safely in the catalog.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                disabled={deleting}
                className="px-4 py-2 text-xs font-sans font-medium text-[#081D2E] bg-white border border-[#D9DEE2] rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={deleting}
                className="px-4 py-2 text-xs font-sans font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
