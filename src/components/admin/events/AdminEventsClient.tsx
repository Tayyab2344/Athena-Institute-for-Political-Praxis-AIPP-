"use client";

import { useEffect, useState, useTransition, useCallback } from "react";
import Link from "next/link";
import {
  Calendar,
  Plus,
  Search,
  X,
  Edit,
  Trash2,
  ExternalLink,
  CheckCircle2,
  Clock,
  Archive,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Filter,
  MapPin,
  Video,
  Globe2,
  AlertTriangle,
  Layers,
  Users
} from "lucide-react";
import { EventFormat, EventStatus, ContentStatus } from "@prisma/client";

interface ProgramRef {
  id: string;
  title: string;
  slug: string;
  status: ContentStatus;
}

interface EventItem {
  id: string;
  programId?: string | null;
  program?: ProgramRef | null;
  title: string;
  slug: string;
  summary: string;
  format: EventFormat;
  locationName?: string | null;
  locationAddress?: string | null;
  virtualMeetingUrl?: string | null;
  isVirtualUrlPrivate: boolean;
  registrationUrl?: string | null;
  registrationDeadline?: string | null;
  startDateTime: string;
  endDateTime: string;
  timezone: string;
  capacity?: number | null;
  isCancelled: boolean;
  eventStatus: EventStatus;
  status: ContentStatus;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  formattedDate?: string;
  formattedTime?: string;
  formattedDateTime?: string;
  formattedTimeRange?: string;
}

interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface ProgramOption {
  id: string;
  title: string;
}

const FORMAT_CONFIG: Record<EventFormat, { label: string; bg: string; text: string; icon: React.ElementType }> = {
  IN_PERSON: { label: "In-Person", bg: "bg-indigo-50", text: "text-indigo-800 border-indigo-200", icon: MapPin },
  VIRTUAL: { label: "Virtual", bg: "bg-blue-50", text: "text-blue-800 border-blue-200", icon: Video },
  HYBRID: { label: "Hybrid", bg: "bg-purple-50", text: "text-purple-800 border-purple-200", icon: Globe2 }
};

const OPERATIONAL_STATUS_CONFIG: Record<EventStatus, { label: string; bg: string; text: string }> = {
  SCHEDULED: { label: "Scheduled", bg: "bg-blue-50", text: "text-blue-800 border-blue-200" },
  IN_PROGRESS: { label: "In Progress", bg: "bg-emerald-50", text: "text-emerald-800 border-emerald-200" },
  COMPLETED: { label: "Completed", bg: "bg-slate-100", text: "text-slate-700 border-slate-200" },
  CANCELLED: { label: "Cancelled", bg: "bg-rose-50", text: "text-rose-800 border-rose-200" }
};

export default function AdminEventsClient() {
  const [, startTransition] = useTransition();

  const [events, setEvents] = useState<EventItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [programsList, setProgramsList] = useState<ProgramOption[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedProgramId, setSelectedProgramId] = useState("ALL");
  const [selectedFormat, setSelectedFormat] = useState<EventFormat | "ALL">("ALL");
  const [selectedEventStatus, setSelectedEventStatus] = useState<EventStatus | "ALL">("ALL");
  const [selectedEditorialStatus, setSelectedEditorialStatus] = useState<ContentStatus | "ALL">("ALL");
  const [selectedTimeline, setSelectedTimeline] = useState<"ALL" | "upcoming" | "past">("ALL");
  const [currentPage, setCurrentPage] = useState(1);

  const [deleteModalEvent, setDeleteModalEvent] = useState<EventItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchProgramOptions() {
      try {
        const res = await fetch("/api/admin/programs?limit=100", { cache: "no-store" });
        if (res.ok) {
          const data: { items?: Array<{ id: string; title: string }> } = await res.json();
          setProgramsList((data.items || []).map((p) => ({ id: p.id, title: p.title })));
        }
      } catch {}
    }
    fetchProgramOptions();
  }, []);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  const fetchEvents = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const params = new URLSearchParams();
    params.set("page", String(currentPage));
    params.set("limit", String(pagination.limit));

    if (selectedTimeline === "upcoming") {
      params.set("sort", "upcoming");
      params.set("from", new Date().toISOString());
    } else if (selectedTimeline === "past") {
      params.set("sort", "past");
      params.set("to", new Date().toISOString());
    } else {
      params.set("sort", "newest");
    }

    if (debouncedSearch.trim()) {
      params.set("search", debouncedSearch.trim());
    }
    if (selectedProgramId !== "ALL") {
      params.set("programId", selectedProgramId);
    }
    if (selectedFormat !== "ALL") {
      params.set("format", selectedFormat);
    }
    if (selectedEventStatus !== "ALL") {
      params.set("eventStatus", selectedEventStatus);
    }
    if (selectedEditorialStatus !== "ALL") {
      params.set("status", selectedEditorialStatus);
    }

    try {
      const res = await fetch(`/api/admin/events?${params.toString()}`, {
        cache: "no-store"
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP Error ${res.status}`);
      }

      const data = await res.json();
      setEvents(data.items || []);
      setPagination(data.pagination || { total: 0, page: 1, limit: 20, totalPages: 1 });
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load events");
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, pagination.limit, selectedTimeline, debouncedSearch, selectedProgramId, selectedFormat, selectedEventStatus, selectedEditorialStatus]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void fetchEvents();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchEvents]);

  const handleStatusChange = async (event: EventItem, newStatus: ContentStatus) => {
    try {
      const res = await fetch(`/api/admin/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update event status");
      }

      startTransition(() => {
        fetchEvents();
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  const handleDelete = async () => {
    if (!deleteModalEvent) return;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      const res = await fetch(`/api/admin/events/${deleteModalEvent.id}`, {
        method: "DELETE"
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete event");
      }

      setDeleteModalEvent(null);
      startTransition(() => {
        fetchEvents();
      });
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete event");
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
              Events & Symposia
            </h1>
            <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-md bg-white border border-[#D9DEE2] text-[#243748]">
              {pagination.total} total
            </span>
          </div>
          <p className="text-xs sm:text-sm font-sans text-[#64717C] mt-1">
            Manage institutional events, policy roundtables, webinars, and symposium sessions.
          </p>
        </div>

        <Link
          href="/admin/events/new"
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#0D2C49] text-white text-xs sm:text-sm font-sans font-medium rounded-lg hover:bg-[#081D2E] transition-colors shrink-0"
        >
          <Plus className="w-4 h-4 text-[#B09C4B]" />
          <span>New Event</span>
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
              placeholder="Search events by title, summary, or venue..."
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
              value={selectedProgramId}
              onChange={(e) => {
                setSelectedProgramId(e.target.value);
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B] max-w-[180px] truncate"
            >
              <option value="ALL">All Affiliations</option>
              <option value="standalone">Standalone Events</option>
              {programsList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>

            <select
              value={selectedFormat}
              onChange={(e) => {
                setSelectedFormat(e.target.value as EventFormat | "ALL");
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              <option value="ALL">All Formats</option>
              <option value="IN_PERSON">In-Person</option>
              <option value="VIRTUAL">Virtual</option>
              <option value="HYBRID">Hybrid</option>
            </select>

            <select
              value={selectedEventStatus}
              onChange={(e) => {
                setSelectedEventStatus(e.target.value as EventStatus | "ALL");
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              <option value="ALL">All Operational</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>

            <select
              value={selectedEditorialStatus}
              onChange={(e) => {
                setSelectedEditorialStatus(e.target.value as ContentStatus | "ALL");
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              <option value="ALL">All Editorial</option>
              <option value="DRAFT">Draft</option>
              <option value="PUBLISHED">Published</option>
              <option value="ARCHIVED">Archived</option>
            </select>

            <select
              value={selectedTimeline}
              onChange={(e) => {
                setSelectedTimeline(e.target.value as "ALL" | "upcoming" | "past");
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
            >
              <option value="ALL">All Dates</option>
              <option value="upcoming">Upcoming</option>
              <option value="past">Past</option>
            </select>

            {(debouncedSearch || selectedProgramId !== "ALL" || selectedFormat !== "ALL" || selectedEventStatus !== "ALL" || selectedEditorialStatus !== "ALL" || selectedTimeline !== "ALL") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setDebouncedSearch("");
                  setSelectedProgramId("ALL");
                  setSelectedFormat("ALL");
                  setSelectedEventStatus("ALL");
                  setSelectedEditorialStatus("ALL");
                  setSelectedTimeline("ALL");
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
            onClick={fetchEvents}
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
            <span>Loading events...</span>
          </div>
        ) : events.length === 0 ? (
          <div className="p-12 text-center text-sm font-sans text-[#64717C] space-y-3">
            <Calendar className="w-8 h-8 text-[#64717C]/50 mx-auto" />
            <p className="font-medium text-[#081D2E]">No events found</p>
            <p className="text-xs text-[#64717C] max-w-sm mx-auto">
              {debouncedSearch || selectedProgramId !== "ALL" || selectedFormat !== "ALL" || selectedEventStatus !== "ALL" || selectedEditorialStatus !== "ALL"
                ? "Try adjusting your search filters to find the events you need."
                : "Schedule your first program roundtable or institutional symposium."}
            </p>
            <Link
              href="/admin/events/new"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#081D2E] text-white text-xs font-medium rounded-lg hover:bg-[#0D2C49] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Event</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D9DEE2] bg-[#F7F7F7] text-[11px] font-sans font-semibold uppercase tracking-wider text-[#64717C]">
                  <th className="py-3 px-4">Event Details</th>
                  <th className="py-3 px-4">Affiliation</th>
                  <th className="py-3 px-4">Format</th>
                  <th className="py-3 px-4">Schedule & Timezone</th>
                  <th className="py-3 px-4">Operational</th>
                  <th className="py-3 px-4">Editorial</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9DEE2] text-xs sm:text-sm font-sans">
                {events.map((event) => {
                  const formatInfo = FORMAT_CONFIG[event.format];
                  const operationalInfo = OPERATIONAL_STATUS_CONFIG[event.eventStatus];
                  const FormatIcon = formatInfo.icon;

                  return (
                    <tr
                      key={event.id}
                      className="hover:bg-[#FAF8F5]/60 transition-colors group"
                    >
                      <td className="py-3 px-4 align-top max-w-xs sm:max-w-md">
                        <Link
                          href={`/admin/events/${event.id}/edit`}
                          className="font-serif font-medium text-sm sm:text-base text-[#081D2E] hover:text-[#B09C4B] transition-colors leading-snug line-clamp-2"
                        >
                          {event.title}
                        </Link>
                        {event.summary && (
                          <p className="text-xs text-[#64717C] line-clamp-1 mt-0.5">
                            {event.summary}
                          </p>
                        )}
                        <p className="text-[11px] font-mono text-[#64717C] mt-1">
                          /{event.slug}
                        </p>
                      </td>

                      <td className="py-3 px-4 align-top">
                        {event.program ? (
                          <div>
                            <Link
                              href={`/admin/programs/${event.program.id}/edit`}
                              className="inline-flex items-center gap-1 font-medium text-xs text-[#081D2E] hover:text-[#B09C4B] transition-colors"
                            >
                              <Layers className="w-3 h-3 text-[#B09C4B]" />
                              <span className="line-clamp-1">{event.program.title}</span>
                            </Link>
                            {event.program.status !== "PUBLISHED" && (
                              <span className="block text-[10px] font-mono text-amber-700 mt-0.5">
                                Parent: {event.program.status} (Hidden Publicly)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-block px-2 py-0.5 rounded text-[11px] font-sans font-medium bg-[#E5E9EC] text-[#081D2E]">
                            Standalone Event
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border ${formatInfo.bg} ${formatInfo.text}`}
                        >
                          <FormatIcon className="w-3 h-3" />
                          <span>{formatInfo.label}</span>
                        </span>
                        {event.locationName && (
                          <p className="text-[11px] text-[#64717C] line-clamp-1 mt-1 max-w-[140px]">
                            {event.locationName}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top max-w-[200px]">
                        <p className="text-xs font-medium text-[#081D2E] leading-snug">
                          {event.formattedTimeRange || event.formattedDateTime || "—"}
                        </p>
                        <span className="inline-block text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-[#F7F7F7] border border-[#D9DEE2] text-[#64717C] mt-1">
                          {event.timezone}
                        </span>
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border ${operationalInfo.bg} ${operationalInfo.text}`}
                        >
                          <span>{operationalInfo.label}</span>
                        </span>
                        {event.capacity && (
                          <p className="text-[10px] font-mono text-[#64717C] mt-1">
                            Cap: {event.capacity}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        {event.status === "PUBLISHED" ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Published</span>
                          </span>
                        ) : event.status === "DRAFT" ? (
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

                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/events/${event.slug}`}
                            target="_blank"
                            className="p-1.5 text-[#64717C] hover:text-[#081D2E] rounded-md hover:bg-[#E5E9EC] transition-colors"
                            title="View Public / Preview"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </Link>

                          <Link
                            href={`/admin/events/${event.id}/edit`}
                            className="p-1.5 text-[#64717C] hover:text-[#081D2E] rounded-md hover:bg-[#E5E9EC] transition-colors"
                            title="Edit Event"
                          >
                            <Edit className="w-4 h-4" />
                          </Link>

                          {event.status === "PUBLISHED" ? (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(event, ContentStatus.ARCHIVED)}
                              className="p-1.5 text-[#64717C] hover:text-amber-800 rounded-md hover:bg-amber-50 transition-colors"
                              title="Archive Event"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                          ) : event.status === "ARCHIVED" ? (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(event, ContentStatus.PUBLISHED)}
                              className="p-1.5 text-[#64717C] hover:text-emerald-800 rounded-md hover:bg-emerald-50 transition-colors"
                              title="Publish Event"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => {
                              setDeleteModalEvent(event);
                              setDeleteError(null);
                            }}
                            className="p-1.5 text-[#64717C] hover:text-rose-700 rounded-md hover:bg-rose-50 transition-colors"
                            title="Delete Event"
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
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} events)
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

      {deleteModalEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#081D2E]/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#D9DEE2] shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-serif text-lg font-medium text-[#081D2E]">
                  Delete Event
                </h3>
                <p className="text-xs font-sans text-[#64717C]">
                  Are you sure you want to permanently delete{" "}
                  <span className="font-semibold text-[#081D2E]">
                    &ldquo;{deleteModalEvent.title}&rdquo;
                  </span>
                  ? This action cannot be undone.
                </p>
              </div>
            </div>

            {deleteModalEvent.status === "PUBLISHED" && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs font-sans text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Published Event Deletion Blocked</span>
                </div>
                <p className="text-[11px] text-amber-800">
                  Published events cannot be deleted directly to prevent broken links and records.
                  You must unpublish or archive this event before deletion.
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
                onClick={() => setDeleteModalEvent(null)}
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

