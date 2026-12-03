"use client";

import { useEffect, useState, useTransition, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Layers,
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
  Calendar,
  AlertTriangle
} from "lucide-react";
import { ContentStatus } from "@prisma/client";

interface ProgramItem {
  id: string;
  title: string;
  slug: string;
  subtitle?: string | null;
  description: string;
  category: string;
  featured: boolean;
  orderIndex: number;
  status: ContentStatus;
  createdAt: string;
  updatedAt: string;
  coverImageAsset?: {
    id: string;
    secureUrl: string;
    originalFilename: string;
  } | null;
  _count?: {
    events: number;
  };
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
    return iso;
  }
}

export default function AdminProgramsClient() {
  const [, startTransition] = useTransition();

  const [programs, setPrograms] = useState<ProgramItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [selectedStatus, setSelectedStatus] = useState<ContentStatus | "ALL">("ALL");
  const [selectedFeatured, setSelectedFeatured] = useState<"ALL" | "true" | "false">("ALL");
  const [selectedSort, setSelectedSort] = useState<"newest" | "oldest" | "title" | "order">("order");
  const [currentPage, setCurrentPage] = useState(1);

  const [categories, setCategories] = useState<string[]>([]);
  const [deleteModalProgram, setDeleteModalProgram] = useState<ProgramItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  const fetchPrograms = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const params = new URLSearchParams();
    params.set("page", String(currentPage));
    params.set("limit", String(pagination.limit));
    params.set("sort", selectedSort);

    if (debouncedSearch.trim()) {
      params.set("search", debouncedSearch.trim());
    }
    if (selectedCategory !== "ALL") {
      params.set("category", selectedCategory);
    }
    if (selectedStatus !== "ALL") {
      params.set("status", selectedStatus);
    }
    if (selectedFeatured !== "ALL") {
      params.set("featured", selectedFeatured);
    }

    try {
      const res = await fetch(`/api/admin/programs?${params.toString()}`, {
        cache: "no-store"
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP Error ${res.status}`);
      }

      const data = await res.json();
      setPrograms(data.items || []);
      setPagination(data.pagination || { total: 0, page: 1, limit: 20, totalPages: 1 });

      const distinctCategories = Array.from(
        new Set<string>(
          (data.items || [])
            .map((p: ProgramItem) => p.category)
            .filter((c: string) => Boolean(c && c.trim()))
        )
      );
      if (distinctCategories.length > 0) {
        setCategories(prev => Array.from(new Set([...prev, ...distinctCategories])));
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load programs");
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, pagination.limit, selectedSort, debouncedSearch, selectedCategory, selectedStatus, selectedFeatured]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void fetchPrograms();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchPrograms]);

  const handleStatusChange = async (program: ProgramItem, newStatus: ContentStatus) => {
    try {
      const res = await fetch(`/api/admin/programs/${program.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update program status");
      }

      startTransition(() => {
        fetchPrograms();
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  const handleDelete = async () => {
    if (!deleteModalProgram) return;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      const res = await fetch(`/api/admin/programs/${deleteModalProgram.id}`, {
        method: "DELETE"
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete program");
      }

      setDeleteModalProgram(null);
      startTransition(() => {
        fetchPrograms();
      });
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete program");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[#D9DEE2]">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-serif text-2xl sm:text-[26px] font-medium text-[#081D2E] tracking-tight">
              Programs & Initiatives
            </h1>
            <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-md bg-white border border-[#D9DEE2] text-[#243748]">
              {pagination.total} total
            </span>
          </div>
          <p className="text-xs sm:text-sm font-sans text-[#64717C] mt-1">
            Manage flagship programs, institutional initiatives, categories, and cover media.
          </p>
        </div>

        <Link
          href="/admin/programs/new"
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#0D2C49] text-white text-xs sm:text-sm font-sans font-medium rounded-lg hover:bg-[#081D2E] transition-colors shrink-0"
        >
          <Plus className="w-4 h-4 text-[#B09C4B]" />
          <span>New Program</span>
        </Link>
      </div>

      <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search programs by title, subtitle, or slug..."
              className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white focus:outline-hidden focus:border-[#B09C4B] transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[#64717C] hover:text-[#081D2E]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              <option value="ALL">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={selectedStatus}
              onChange={(e) => {
                setSelectedStatus(e.target.value as ContentStatus | "ALL");
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PUBLISHED">Published</option>
              <option value="ARCHIVED">Archived</option>
            </select>

            <select
              value={selectedFeatured}
              onChange={(e) => {
                setSelectedFeatured(e.target.value as "ALL" | "true" | "false");
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              <option value="ALL">All Programs</option>
              <option value="true">Featured Only</option>
              <option value="false">Non-Featured</option>
            </select>

            <select
              value={selectedSort}
              onChange={(e) => {
                setSelectedSort(e.target.value as "newest" | "oldest" | "title" | "order");
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              <option value="order">Order Index</option>
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="title">Title A–Z</option>
            </select>

            {(debouncedSearch || selectedCategory !== "ALL" || selectedStatus !== "ALL" || selectedFeatured !== "ALL" || selectedSort !== "order") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setDebouncedSearch("");
                  setSelectedCategory("ALL");
                  setSelectedStatus("ALL");
                  setSelectedFeatured("ALL");
                  setSelectedSort("order");
                  setCurrentPage(1);
                }}
                className="px-2.5 py-2 text-xs font-sans text-[#64717C] hover:text-[#081D2E] transition-colors flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {errorMessage && (
        <div className="bg-[#FAF8F5] border border-[#B09C4B]/40 rounded-xl p-4 flex items-center justify-between text-xs sm:text-sm text-[#081D2E]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#B09C4B] shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={fetchPrograms}
            className="px-3 py-1 bg-white border border-[#D9DEE2] rounded-md hover:bg-[#F7F7F7] text-xs font-medium"
          >
            Retry
          </button>
        </div>
      )}

      <div className="bg-white border border-[#D9DEE2] rounded-xl shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-sm font-sans text-[#64717C] flex flex-col items-center justify-center gap-3">
            <RefreshCw className="w-5 h-5 animate-spin text-[#B09C4B]" />
            <span>Loading programs...</span>
          </div>
        ) : programs.length === 0 ? (
          <div className="p-12 text-center text-sm font-sans text-[#64717C] space-y-3">
            <Layers className="w-8 h-8 text-[#64717C]/50 mx-auto" />
            <p className="font-medium text-[#081D2E]">No programs found</p>
            <p className="text-xs text-[#64717C] max-w-sm mx-auto">
              {debouncedSearch || selectedCategory !== "ALL" || selectedStatus !== "ALL"
                ? "Try clearing or adjusting your search filters to find what you need."
                : "Get started by creating your first program initiative."}
            </p>
            <Link
              href="/admin/programs/new"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#081D2E] text-white text-xs font-medium rounded-lg hover:bg-[#0D2C49] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Program</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D9DEE2] bg-[#F7F7F7] text-[11px] font-sans font-semibold uppercase tracking-wider text-[#64717C]">
                  <th className="py-3 px-4 w-14">Cover</th>
                  <th className="py-3 px-4">Program Details</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-center">Events</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Updated</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9DEE2] text-xs sm:text-sm font-sans">
                {programs.map((program) => {
                  const eventCount = program._count?.events || 0;
                  return (
                    <tr
                      key={program.id}
                      className="hover:bg-[#FAF8F5]/60 transition-colors group"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="w-12 h-12 rounded-lg bg-[#E5E9EC] border border-[#D9DEE2] overflow-hidden relative shrink-0 flex items-center justify-center">
                          {program.coverImageAsset?.secureUrl ? (
                            <Image
                              src={program.coverImageAsset.secureUrl}
                              alt={program.title}
                              fill
                              sizes="48px"
                              className="object-cover"
                            />
                          ) : (
                            <Layers className="w-5 h-5 text-[#64717C]/60" />
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top max-w-xs sm:max-w-md">
                        <div className="flex items-start gap-1.5">
                          <Link
                            href={`/admin/programs/${program.id}/edit`}
                            className="font-serif font-medium text-sm sm:text-base text-[#081D2E] hover:text-[#B09C4B] transition-colors leading-snug line-clamp-2"
                          >
                            {program.title}
                          </Link>
                          {program.featured && (
                            <span
                              title="Featured Program"
                              className="shrink-0 inline-flex items-center p-0.5 text-[#B09C4B] mt-0.5"
                            >
                              <Sparkles className="w-3.5 h-3.5 fill-[#B09C4B]" />
                            </span>
                          )}
                        </div>
                        {program.subtitle && (
                          <p className="text-xs text-[#64717C] line-clamp-1 mt-0.5">
                            {program.subtitle}
                          </p>
                        )}
                        <p className="text-[11px] font-mono text-[#64717C] mt-1">
                          /{program.slug}
                        </p>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <span className="inline-block px-2.5 py-1 rounded-md text-xs font-sans font-medium bg-[#E5E9EC] text-[#081D2E]">
                          {program.category}
                        </span>
                        {program.orderIndex > 0 && (
                          <span className="block text-[10px] font-mono text-[#64717C] mt-1">
                            Order: #{program.orderIndex}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-center">
                        <Link
                          href={`/admin/events?programId=${program.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono font-medium bg-[#F7F7F7] border border-[#D9DEE2] hover:border-[#081D2E] text-[#081D2E] transition-colors"
                          title="View associated events"
                        >
                          <Calendar className="w-3 h-3 text-[#64717C]" />
                          <span>{eventCount}</span>
                        </Link>
                      </td>

                      <td className="py-3 px-4 align-top">
                        {program.status === "PUBLISHED" ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Published</span>
                          </span>
                        ) : program.status === "DRAFT" ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                            <Clock className="w-3 h-3" />
                            <span>Draft</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                            <Archive className="w-3 h-3" />
                            <span>Archived</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-xs font-sans text-[#64717C] whitespace-nowrap">
                        {formatDate(program.updatedAt)}
                      </td>

                      <td className="py-3 px-4 align-top text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/programs/${program.slug}`}
                            target="_blank"
                            className="p-1.5 text-[#64717C] hover:text-[#081D2E] rounded-md hover:bg-[#E5E9EC] transition-colors"
                            title="View Public / Preview"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </Link>

                          <Link
                            href={`/admin/programs/${program.id}/edit`}
                            className="p-1.5 text-[#64717C] hover:text-[#081D2E] rounded-md hover:bg-[#E5E9EC] transition-colors"
                            title="Edit Program"
                          >
                            <Edit className="w-4 h-4" />
                          </Link>

                          {program.status === "PUBLISHED" ? (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(program, ContentStatus.ARCHIVED)}
                              className="p-1.5 text-[#64717C] hover:text-amber-800 rounded-md hover:bg-amber-50 transition-colors"
                              title="Archive Program"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                          ) : program.status === "ARCHIVED" ? (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(program, ContentStatus.PUBLISHED)}
                              className="p-1.5 text-[#64717C] hover:text-emerald-800 rounded-md hover:bg-emerald-50 transition-colors"
                              title="Publish Program"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => {
                              setDeleteModalProgram(program);
                              setDeleteError(null);
                            }}
                            className="p-1.5 text-[#64717C] hover:text-rose-700 rounded-md hover:bg-rose-50 transition-colors"
                            title="Delete Program"
                          >
                            <Trash2 className="w-4 h-4" />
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

        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between p-4 border-t border-[#D9DEE2] bg-[#F7F7F7] text-xs font-sans text-[#64717C]">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} programs)
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1 || isLoading}
                className="p-1.5 rounded-md border border-[#D9DEE2] bg-white text-[#081D2E] hover:bg-[#E5E9EC] disabled:opacity-40 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))}
                disabled={currentPage >= pagination.totalPages || isLoading}
                className="p-1.5 rounded-md border border-[#D9DEE2] bg-white text-[#081D2E] hover:bg-[#E5E9EC] disabled:opacity-40 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {deleteModalProgram && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#081D2E]/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#D9DEE2] shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-serif text-lg font-medium text-[#081D2E]">
                  Delete Program
                </h3>
                <p className="text-xs font-sans text-[#64717C]">
                  Are you sure you want to permanently delete{" "}
                  <span className="font-semibold text-[#081D2E]">
                    &ldquo;{deleteModalProgram.title}&rdquo;
                  </span>
                  ? This action cannot be undone.
                </p>
              </div>
            </div>

            {(deleteModalProgram._count?.events || 0) > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs font-sans text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Program Contains Associated Events</span>
                </div>
                <p className="text-[11px] text-amber-800">
                  This program currently has {deleteModalProgram._count?.events} associated event(s).
                  Database constraints prohibit deleting programs with events. You must delete or reassign events first.
                </p>
              </div>
            )}

            {deleteError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-sans text-rose-800">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalProgram(null)}
                disabled={isDeleting}
                className="px-4 py-2 border border-[#D9DEE2] rounded-lg text-xs font-medium text-[#081D2E] hover:bg-[#F7F7F7] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
                className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5"
              >
                {isDeleting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

