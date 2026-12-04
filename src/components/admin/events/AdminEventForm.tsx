"use client";

import { useState, useEffect, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  Save,
  Send,
  Archive,
  ChevronLeft,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Clock,
  Globe,
  MapPin,
  Video,
  Layers,
  Lock,
  Search,
  AlertTriangle,
  RefreshCw,
  ExternalLink
} from "lucide-react";
import { EventFormat, EventStatus, ContentStatus } from "@prisma/client";
import { normalizeSlug } from "@/lib/media/slug";
import AdminRichTextEditor from "@/components/admin/shared/AdminRichTextEditor";
import EditorialProgramEventAssistant from "@/components/admin/ai/EditorialProgramEventAssistant";
import {
  isValidIanaTimeZone,
  parseEventDateTime,
  formatEventDate,
  formatEventTime,
  formatEventDateTime,
  formatEventTimeRange
} from "@/lib/events/timezone";

interface ProgramOption {
  id: string;
  title: string;
  slug: string;
  coverImageUrl?: string | null;
  coverImageAsset?: {
    secureUrl: string;
  } | null;
}

interface FormPickerOption {
  id: string;
  title: string;
  slug: string;
  purpose: string;
}

interface EventFormData {
  id?: string;
  programId?: string | null;
  title: string;
  slug: string;
  summary: string;
  descriptionHtml?: string | null;
  descriptionJson?: Record<string, unknown> | null;
  format: EventFormat;
  locationName?: string | null;
  locationAddress?: string | null;
  virtualMeetingUrl?: string | null;
  isVirtualUrlPrivate: boolean;
  internalNotes?: string | null;
  registrationFormId?: string | null;
  registrationUrl?: string | null;
  registrationDeadline?: string | null;
  startDateTime: string;
  endDateTime: string;
  timezone: string;
  capacity?: number | null;
  isCancelled: boolean;
  eventStatus: EventStatus;
  status: ContentStatus;
  program?: {
    id: string;
    title: string;
    slug: string;
    coverImageUrl?: string | null;
    coverImageAsset?: {
      secureUrl: string;
    } | null;
  } | null;
}

interface AdminEventFormProps {
  initialData?: EventFormData;
  mode: "create" | "edit";
}

const COMMON_TIMEZONES = [
  "Asia/Karachi",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Asia/Kolkata",
  "Asia/Dhaka",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Brussels",
  "Europe/Geneva",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "UTC",
  "Australia/Sydney"
];

function formatLocalDateTimeForInput(isoOrDate: string | Date | undefined, timeZone: string): string {
  if (!isoOrDate) return "";
  try {
    const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
    if (isNaN(d.getTime())) return "";

    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    });
    const parts = formatter.formatToParts(d);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== "literal") {
        map[p.type] = p.value;
      }
    }
    return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
  } catch {
    return "";
  }
}

export default function AdminEventForm({
  initialData,
  mode
}: AdminEventFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [programList, setProgramList] = useState<ProgramOption[]>([]);
  const [programId, setProgramId] = useState<string>(initialData?.programId || "");

  const [title, setTitle] = useState(initialData?.title || "");
  const [slug, setSlug] = useState(initialData?.slug || "");
  const [isSlugManual, setIsSlugManual] = useState(Boolean(initialData?.slug));
  const [summary, setSummary] = useState(initialData?.summary || "");
  const [descriptionHtml, setDescriptionHtml] = useState(initialData?.descriptionHtml || "");
  const [descriptionJson, setDescriptionJson] = useState<Record<string, unknown> | null>(
    (initialData?.descriptionJson as Record<string, unknown>) || null
  );

  const [format, setFormat] = useState<EventFormat>(initialData?.format || "HYBRID");
  const [locationName, setLocationName] = useState(initialData?.locationName || "");
  const [locationAddress, setLocationAddress] = useState(initialData?.locationAddress || "");
  const [virtualMeetingUrl, setVirtualMeetingUrl] = useState(initialData?.virtualMeetingUrl || "");
  const [isVirtualUrlPrivate, setIsVirtualUrlPrivate] = useState(initialData?.isVirtualUrlPrivate ?? true);
  const [internalNotes, setInternalNotes] = useState(initialData?.internalNotes || "");
  const [formList, setFormList] = useState<FormPickerOption[]>([]);
  const [registrationFormId, setRegistrationFormId] = useState<string>(initialData?.registrationFormId || "");
  const [registrationUrl, setRegistrationUrl] = useState(initialData?.registrationUrl || "");
  const [capacity, setCapacity] = useState<string>(initialData?.capacity ? String(initialData.capacity) : "");

  const [timezone, setTimezone] = useState<string>(initialData?.timezone || "Asia/Karachi");
  const [tzSearch, setTzSearch] = useState("");
  const [showTzPicker, setShowTzPicker] = useState(false);

  const [startInput, setStartInput] = useState<string>(
    initialData?.startDateTime
      ? formatLocalDateTimeForInput(initialData.startDateTime, initialData.timezone || "Asia/Karachi")
      : ""
  );
  const [endInput, setEndInput] = useState<string>(
    initialData?.endDateTime
      ? formatLocalDateTimeForInput(initialData.endDateTime, initialData.timezone || "Asia/Karachi")
      : ""
  );
  const [regDeadlineInput, setRegDeadlineInput] = useState<string>(
    initialData?.registrationDeadline
      ? formatLocalDateTimeForInput(initialData.registrationDeadline, initialData.timezone || "Asia/Karachi")
      : ""
  );

  const [dstOffsetOverride, setDstOffsetOverride] = useState<string>("");
  const [eventStatus, setEventStatus] = useState<EventStatus>(initialData?.eventStatus || "SCHEDULED");
  const [editorialStatus, setEditorialStatus] = useState<ContentStatus>(initialData?.status || "DRAFT");

  const [formError, setFormError] = useState<string | null>(null);
  const [errorIssues, setErrorIssues] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const getFieldError = (field: string): string | null => fieldErrors[field]?.[0] || null;

  useEffect(() => {
    async function loadPrograms() {
      try {
        const res = await fetch("/api/admin/programs?limit=100", { cache: "no-store" });
        if (res.ok) {
          const data: {
            items?: Array<{
              id: string;
              title: string;
              slug: string;
              coverImageAsset?: { secureUrl?: string } | null;
            }>;
          } = await res.json();
          setProgramList(
            (data.items || []).map((p) => ({
              id: p.id,
              title: p.title,
              slug: p.slug,
              coverImageUrl: p.coverImageAsset?.secureUrl
            }))
          );
        }
      } catch { }
    }
    async function loadForms() {
      try {
        const res = await fetch("/api/admin/forms?picker=true", { cache: "no-store" });
        if (res.ok) {
          const data: { items?: FormPickerOption[] } = await res.json();
          setFormList(data.items || []);
        }
      } catch { }
    }
    loadPrograms();
    loadForms();
  }, []);

  const allAvailableTimezones = useMemo(() => {
    try {
      const intlWithSupportedValues = Intl as typeof Intl & {
        supportedValuesOf?: (key: string) => string[];
      };
      if (typeof intlWithSupportedValues.supportedValuesOf === "function") {
        return intlWithSupportedValues.supportedValuesOf("timeZone");
      }
    } catch { }
    return COMMON_TIMEZONES;
  }, []);

  const filteredTimezones = useMemo(() => {
    if (!tzSearch.trim()) {
      const distinctCommon = COMMON_TIMEZONES.filter((tz) => allAvailableTimezones.includes(tz));
      return distinctCommon;
    }
    const q = tzSearch.toLowerCase();
    return allAvailableTimezones.filter((tz) => tz.toLowerCase().includes(q));
  }, [tzSearch, allAvailableTimezones]);

  const selectedProgramObj = useMemo(() => {
    if (!programId) return null;
    return programList.find((p) => p.id === programId) || initialData?.program || null;
  }, [programId, programList, initialData]);

  const liveTimezonePreview = useMemo(() => {
    if (!startInput) return null;
    try {
      const startCandidate = dstOffsetOverride ? `${startInput}:00${dstOffsetOverride}` : `${startInput}:00`;
      const startUtc = parseEventDateTime(startCandidate, timezone);

      if (!endInput) {
        return {
          valid: true,
          formatted: formatEventDateTime(startUtc, timezone),
          utcString: startUtc.toISOString(),
          error: null,
          ambiguous: false
        };
      }

      const endCandidate = dstOffsetOverride ? `${endInput}:00${dstOffsetOverride}` : `${endInput}:00`;
      const endUtc = parseEventDateTime(endCandidate, timezone);

      if (endUtc.getTime() < startUtc.getTime()) {
        return {
          valid: false,
          formatted: null,
          utcString: null,
          error: "End date/time must be after or equal to start date/time",
          ambiguous: false
        };
      }

      return {
        valid: true,
        formatted: formatEventTimeRange(startUtc, endUtc, timezone),
        utcString: `${startUtc.toISOString()} to ${endUtc.toISOString()}`,
        error: null,
        ambiguous: false
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      const isAmbiguous = msg.includes("occurs twice");
      return {
        valid: false,
        formatted: null,
        utcString: null,
        error: msg,
        ambiguous: isAmbiguous
      };
    }
  }, [startInput, endInput, timezone, dstOffsetOverride]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    clearFieldError("title");
    if (!isSlugManual) {
      setSlug(normalizeSlug(val));
      clearFieldError("slug");
    }
  };

  const handleTimezoneSelect = (tz: string) => {
    setTimezone(tz);
    clearFieldError("timezone");
    setShowTzPicker(false);
    setTzSearch("");
    setDstOffsetOverride("");
  };

  const isValidHttpUrl = (raw: string): boolean => {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  };

  const submitForm = async (targetEditorialStatus: ContentStatus) => {
    setFormError(null);
    setErrorIssues([]);
    setFieldErrors({});

    const nextFieldErrors: Record<string, string[]> = {};
    const nextIssues: string[] = [];
    const addClientError = (field: string, label: string, msg: string) => {
      if (!nextFieldErrors[field]) nextFieldErrors[field] = [];
      nextFieldErrors[field].push(msg);
      nextIssues.push(`${label}: ${msg}`);
    };

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) {
      addClientError("title", "Event Title", "Must be at least 3 characters.");
    }

    const trimmedSlug = (slug || normalizeSlug(trimmedTitle)).trim();
    if (trimmedSlug.length < 2) {
      addClientError("slug", "URL Slug", "Must be at least 2 characters.");
    }

    const trimmedSummary = summary.trim();
    if (trimmedSummary.length < 5) {
      addClientError("summary", "Summary / Brief Excerpt", "Must be at least 5 characters.");
    }

    if (!startInput) {
      addClientError("startDateTime", "Start Date & Time", "Start date and time are required.");
    }

    if (!endInput) {
      addClientError("endDateTime", "End Date & Time", "End date and time are required.");
    }

    if (!isValidIanaTimeZone(timezone)) {
      addClientError("timezone", "Timezone", "Please select a valid IANA timezone identifier.");
    }

    if (liveTimezonePreview?.error) {
      addClientError("endDateTime", "Schedule", liveTimezonePreview.error);
    }

    if (regDeadlineInput && startInput && isValidIanaTimeZone(timezone)) {
      try {
        const regCandidate = dstOffsetOverride ? `${regDeadlineInput}:00${dstOffsetOverride}` : `${regDeadlineInput}:00`;
        const startCandidate = dstOffsetOverride ? `${startInput}:00${dstOffsetOverride}` : `${startInput}:00`;
        const regUtc = parseEventDateTime(regCandidate, timezone);
        const startUtc = parseEventDateTime(startCandidate, timezone);
        if (regUtc.getTime() > startUtc.getTime()) {
          addClientError(
            "registrationDeadline",
            "Registration Deadline",
            "Registration deadline must be on or before the event start date/time."
          );
        }
      } catch {
        // Caught by server validation if malformed
      }
    }

    const trimmedVirtualUrl = virtualMeetingUrl.trim();
    if (trimmedVirtualUrl && !isValidHttpUrl(trimmedVirtualUrl)) {
      addClientError(
        "virtualMeetingUrl",
        "Virtual Meeting URL",
        "Enter a complete URL starting with https:// or http:// (or leave blank)."
      );
    }

    const trimmedRegUrl = registrationUrl.trim();
    if (trimmedRegUrl && !isValidHttpUrl(trimmedRegUrl)) {
      addClientError(
        "registrationUrl",
        "Registration URL",
        "Enter a complete URL starting with https:// or http:// (or leave blank)."
      );
    }

    let parsedCapacity: number | null = null;
    if (capacity.trim()) {
      const capNum = Number(capacity.trim());
      if (!Number.isInteger(capNum) || capNum < 1) {
        addClientError("capacity", "Capacity", "Capacity must be a whole number of 1 or higher.");
      } else {
        parsedCapacity = capNum;
      }
    }

    if (nextIssues.length > 0) {
      setFieldErrors(nextFieldErrors);
      setErrorIssues(nextIssues);
      setFormError("Please resolve the highlighted fields below before saving.");
      setConfirmPublishOpen(false);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    let startPayload = `${startInput}:00`;
    let endPayload = `${endInput}:00`;
    if (dstOffsetOverride) {
      startPayload += dstOffsetOverride;
      endPayload += dstOffsetOverride;
    }

    let regDeadlinePayload: string | null = null;
    if (regDeadlineInput) {
      regDeadlinePayload = dstOffsetOverride ? `${regDeadlineInput}:00${dstOffsetOverride}` : `${regDeadlineInput}:00`;
    }

    const payload = {
      programId: programId.trim() || null,
      title: trimmedTitle,
      slug: trimmedSlug,
      summary: trimmedSummary,
      descriptionHtml: descriptionHtml.trim() || null,
      descriptionJson: descriptionJson || null,
      format,
      locationName: locationName.trim() || null,
      locationAddress: locationAddress.trim() || null,
      virtualMeetingUrl: trimmedVirtualUrl || null,
      isVirtualUrlPrivate,
      internalNotes: internalNotes.trim() || null,
      registrationFormId: registrationFormId.trim() || null,
      registrationUrl: trimmedRegUrl || null,
      registrationDeadline: regDeadlinePayload,
      startDateTime: startPayload,
      endDateTime: endPayload,
      timezone,
      capacity: parsedCapacity,
      isCancelled: eventStatus === "CANCELLED",
      eventStatus,
      status: targetEditorialStatus
    };

    try {
      const url = mode === "create" ? "/api/admin/events" : `/api/admin/events/${initialData?.id}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          issues?: string[];
          fieldErrors?: Record<string, string[]>;
        };
        if (data.fieldErrors && typeof data.fieldErrors === "object") {
          setFieldErrors(data.fieldErrors);
        }
        if (Array.isArray(data.issues) && data.issues.length > 0) {
          setErrorIssues(data.issues);
        }
        throw new Error(data.error || `Failed to ${mode} event`);
      }

      startTransition(() => {
        router.push("/admin/events");
        router.refresh();
      });
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "An unexpected error occurred while saving."
      );
      setConfirmPublishOpen(false);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-[#D9DEE2]">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/events"
            className="p-2 border border-[#D9DEE2] rounded-lg text-[#081D2E] hover:bg-[#FAF8F5] hover:border-[#0D2C49] hover:shadow-xs transition-all duration-150 cursor-pointer"
            title="Back to Events"
          >
            <ChevronLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#081D2E]">
              {mode === "create" ? "Schedule New Event" : "Edit Event"}
            </h1>
            <p className="text-xs sm:text-sm font-sans text-[#64717C] mt-0.5">
              {mode === "create"
                ? "Configure dates, formats, timezones, and registration for roundtables or symposia."
                : `Editing: ${initialData?.title || "Event"}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {editorialStatus === "PUBLISHED" ? (
            <button
              type="button"
              onClick={() => submitForm(ContentStatus.ARCHIVED)}
              disabled={isPending}
              className="px-3.5 py-2 border border-[#D9DEE2] text-slate-700 text-xs sm:text-sm font-medium rounded-lg hover:bg-slate-100 hover:border-slate-400 hover:shadow-xs active:translate-y-0 hover:-translate-y-px transition-all duration-150 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Archive className="w-4 h-4" />
              <span>Archive</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => submitForm(ContentStatus.DRAFT)}
            disabled={isPending}
            className="px-4 py-2 border border-[#D9DEE2] bg-white text-[#081D2E] text-xs sm:text-sm font-medium rounded-lg hover:bg-[#FAF8F5] hover:border-[#0D2C49] hover:shadow-sm hover:-translate-y-px active:translate-y-0 transition-all duration-150 flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4 text-[#64717C]" />
            <span>{isPending ? "Saving..." : "Save Draft"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (editorialStatus === "PUBLISHED") {
                submitForm(ContentStatus.PUBLISHED);
              } else {
                setConfirmPublishOpen(true);
              }
            }}
            disabled={isPending}
            className="px-4 py-2 bg-[#081D2E] text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-[#0D2C49] hover:shadow-md hover:-translate-y-px active:translate-y-0 transition-all duration-150 flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4 text-[#B09C4B]" />
            <span>{editorialStatus === "PUBLISHED" ? "Update Published" : "Publish Event"}</span>
          </button>
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="bg-rose-50/70 border border-rose-300 rounded-xl p-4 flex items-start gap-3 text-xs sm:text-sm text-rose-900 animate-in fade-in shadow-2xs"
        >
          <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <p className="font-semibold text-rose-950">Validation Error</p>
            {errorIssues.length > 0 ? (
              <ul className="list-disc pl-4 space-y-0.5 text-xs sm:text-[13px] text-rose-900">
                {errorIssues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            ) : (
              <p>{formError}</p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-4 shadow-xs">
            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Affiliation (Parent Program or Standalone)
              </label>
              <select
                value={programId}
                onChange={(e) => setProgramId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
              >
                <option value="">Standalone Institutional Event (No parent program)</option>
                {programList.map((prog) => (
                  <option key={prog.id} value={prog.id}>
                    Part of: {prog.title}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#64717C] mt-1.5">
                {programId
                  ? "Nested events inherit parent program public visibility. If the parent program is unpublished or draft, this event will not appear on public indexes."
                  : "Standalone events are independent institutional events published directly on the events calendar."}
              </p>
            </div>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Event Title <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g. High-Level Roundtable on Strategic Multilateralism"
                className={`w-full px-3.5 py-2.5 text-base sm:text-lg font-serif font-medium text-[#081D2E] rounded-lg border focus:outline-hidden transition-colors ${
                  getFieldError("title") ? "border-rose-400 bg-rose-50/30 focus:border-rose-500" : "border-[#D9DEE2] focus:border-[#B09C4B]"
                }`}
                required
              />
              {getFieldError("title") && (
                <p className="mt-1 text-xs text-rose-600 font-medium">{getFieldError("title")}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
                  URL Slug <span className="text-rose-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsSlugManual(!isSlugManual)}
                  className="text-[11px] font-sans font-medium text-[#B09C4B] hover:text-[#081D2E] hover:underline transition-colors cursor-pointer"
                >
                  {isSlugManual ? "Auto-generate from title" : "Manual override"}
                </button>
              </div>
              <div className="relative flex items-center">
                <span className="pl-3.5 pr-1 text-xs font-mono text-[#64717C] select-none bg-[#F7F7F7] border border-r-0 border-[#D9DEE2] rounded-l-lg py-2">
                  /events/
                </span>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setIsSlugManual(true);
                    setSlug(normalizeSlug(e.target.value));
                    clearFieldError("slug");
                  }}
                  placeholder="event-slug"
                  className={`flex-1 px-3 py-2 text-xs sm:text-sm font-mono text-[#081D2E] rounded-r-lg border focus:outline-hidden transition-colors ${
                    getFieldError("slug") ? "border-rose-400 bg-rose-50/30 focus:border-rose-500" : "border-[#D9DEE2] focus:border-[#B09C4B]"
                  }`}
                  required
                />
              </div>
              {getFieldError("slug") && (
                <p className="mt-1 text-xs text-rose-600 font-medium">{getFieldError("slug")}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Summary / Brief Excerpt <span className="text-rose-600">*</span>
              </label>
              <textarea
                value={summary}
                onChange={(e) => {
                  setSummary(e.target.value);
                  clearFieldError("summary");
                }}
                rows={2}
                maxLength={500}
                placeholder="A concise description of the event agenda and intended audience (max 500 characters)."
                className={`w-full px-3.5 py-2 text-xs sm:text-sm font-sans text-[#081D2E] rounded-lg border focus:outline-hidden transition-colors ${
                  getFieldError("summary") ? "border-rose-400 bg-rose-50/30 focus:border-rose-500" : "border-[#D9DEE2] focus:border-[#B09C4B]"
                }`}
                required
              />
              <div className="flex items-center justify-between mt-0.5">
                {getFieldError("summary") ? (
                  <p className="text-xs text-rose-600 font-medium">{getFieldError("summary")}</p>
                ) : (
                  <span />
                )}
                <span className="text-[10px] font-mono text-[#64717C]">
                  {summary.length}/500
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[#D9DEE2]">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#B09C4B]" />
                <h3 className="font-serif text-base font-medium text-[#081D2E]">
                  Schedule & Timezone Engine
                </h3>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#FAF8F5] text-[#B09C4B] border border-[#B09C4B]/30">
                TIMESTAMPTZ(3) UTC
              </span>
            </div>

            <div className="relative">
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Configured Event Timezone <span className="text-rose-600">*</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowTzPicker(!showTzPicker)}
                  className="flex-1 flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-[#D9DEE2] bg-white text-xs sm:text-sm font-mono text-[#081D2E] hover:border-[#081D2E] hover:bg-[#FAF8F5] transition-all duration-150 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[#64717C]" />
                    <span>{timezone}</span>
                  </span>
                  <span className="text-[11px] font-sans text-[#B09C4B]">Change timezone</span>
                </button>
              </div>

              {showTzPicker && (
                <div className="absolute z-30 left-0 right-0 mt-2 bg-white rounded-xl border border-[#D9DEE2] shadow-xl p-3 space-y-2 animate-in fade-in">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#64717C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={tzSearch}
                      onChange={(e) => setTzSearch(e.target.value)}
                      placeholder="Search 400+ IANA timezones (e.g. Karachi, New_York, London)..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs font-sans rounded-md border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
                      autoFocus
                    />
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#F7F7F7] text-xs font-mono">
                    {filteredTimezones.map((tz) => (
                      <button
                        key={tz}
                        type="button"
                        onClick={() => handleTimezoneSelect(tz)}
                        className={`w-full text-left px-2.5 py-2 rounded-md hover:bg-[#FAF8F5] transition-colors flex items-center justify-between cursor-pointer ${timezone === tz ? "bg-[#FAF8F5] font-semibold text-[#081D2E]" : "text-[#64717C]"
                          }`}
                      >
                        <span>{tz}</span>
                        {timezone === tz && <CheckCircle2 className="w-3.5 h-3.5 text-[#B09C4B]" />}
                      </button>
                    ))}
                    {filteredTimezones.length === 0 && (
                      <p className="text-center py-3 text-xs text-[#64717C]">No matching timezone found.</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                  Start Date & Time ({timezone}) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="datetime-local"
                  value={startInput}
                  onChange={(e) => {
                    setStartInput(e.target.value);
                    clearFieldError("startDateTime");
                  }}
                  className={`w-full px-3 py-2 text-xs sm:text-sm font-mono text-[#081D2E] rounded-lg border bg-white focus:outline-hidden ${
                    getFieldError("startDateTime") ? "border-rose-400 bg-rose-50/30 focus:border-rose-500" : "border-[#D9DEE2] focus:border-[#B09C4B]"
                  }`}
                  required
                />
                {getFieldError("startDateTime") && (
                  <p className="mt-1 text-xs text-rose-600 font-medium">{getFieldError("startDateTime")}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                  End Date & Time ({timezone}) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="datetime-local"
                  value={endInput}
                  onChange={(e) => {
                    setEndInput(e.target.value);
                    clearFieldError("endDateTime");
                  }}
                  className={`w-full px-3 py-2 text-xs sm:text-sm font-mono text-[#081D2E] rounded-lg border bg-white focus:outline-hidden ${
                    getFieldError("endDateTime") ? "border-rose-400 bg-rose-50/30 focus:border-rose-500" : "border-[#D9DEE2] focus:border-[#B09C4B]"
                  }`}
                  required
                />
                {getFieldError("endDateTime") && (
                  <p className="mt-1 text-xs text-rose-600 font-medium">{getFieldError("endDateTime")}</p>
                )}
              </div>
            </div>

            {liveTimezonePreview?.ambiguous && (
              <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl space-y-2 text-xs font-sans text-amber-900 animate-in fade-in">
                <div className="flex items-center gap-1.5 font-semibold text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Ambiguous Daylight Saving Time Detected</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  This wall-clock time occurs twice in <span className="font-mono font-medium">{timezone}</span> due to the annual &ldquo;fall back&rdquo; clock change. Please select which UTC offset resolves this event:
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDstOffsetOverride("-04:00")}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-medium transition-colors ${dstOffsetOverride === "-04:00"
                        ? "bg-[#081D2E] text-white border-[#081D2E]"
                        : "bg-white border-amber-300 text-amber-900 hover:bg-amber-100"
                      }`}
                  >
                    -04:00 (Daylight Time)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDstOffsetOverride("-05:00")}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-medium transition-colors ${dstOffsetOverride === "-05:00"
                        ? "bg-[#081D2E] text-white border-[#081D2E]"
                        : "bg-white border-amber-300 text-amber-900 hover:bg-amber-100"
                      }`}
                  >
                    -05:00 (Standard Time)
                  </button>
                </div>
              </div>
            )}

            {liveTimezonePreview?.error && !liveTimezonePreview.ambiguous && (
              <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs font-sans text-rose-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-rose-950">Timezone Engine Warning</p>
                  <p>{liveTimezonePreview.error}</p>
                </div>
              </div>
            )}

            {liveTimezonePreview?.valid && liveTimezonePreview.formatted && (
              <div className="p-3 bg-[#FAF8F5] border border-[#B09C4B]/30 rounded-xl space-y-1">
                <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-[#B09C4B]">
                  Live Display Preview in {timezone}
                </span>
                <p className="font-serif font-medium text-sm text-[#081D2E]">
                  {liveTimezonePreview.formatted}
                </p>
                <p className="text-[10px] font-mono text-[#64717C]">
                  Stored as UTC: {liveTimezonePreview.utcString}
                </p>
              </div>
            )}
          </div>

          <EditorialProgramEventAssistant
            entityType="PROGRAM_EVENT"
            currentTitle={title}
            currentSlug={slug}
            currentShortSummary={summary}
            currentDescriptionHtml={descriptionHtml}
            categoryOrFormat={format}
            onApply={(updates) => {
              if (updates.title) handleTitleChange(updates.title);
              if (updates.slug) {
                setIsSlugManual(true);
                setSlug(normalizeSlug(updates.slug));
              }
              if (updates.shortSummary !== undefined) setSummary(updates.shortSummary);
              if (updates.descriptionHtml !== undefined) setDescriptionHtml(updates.descriptionHtml);
              if (updates.descriptionJson) setDescriptionJson(updates.descriptionJson);
            }}
          />

          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
                Agenda & Comprehensive Description
              </label>
              <span className="text-[11px] font-sans text-[#64717C]">
                TipTap Rich Text
              </span>
            </div>
            <AdminRichTextEditor
              value={descriptionHtml}
              onChange={(html, json) => {
                setDescriptionHtml(html);
                setDescriptionJson(json);
              }}
              placeholder="Detail session schedules, speakers, moderators, and discussion themes..."
            />
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-4 shadow-xs">
            <h3 className="font-serif text-base font-medium text-[#081D2E] pb-2 border-b border-[#D9DEE2]">
              Format & Venue
            </h3>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-2">
                Event Format
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["HYBRID", "IN_PERSON", "VIRTUAL"] as EventFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={`py-2 px-1 text-center text-xs font-sans font-medium rounded-lg border transition-all duration-150 cursor-pointer active:scale-[0.98] ${format === fmt
                        ? "bg-[#081D2E] text-white border-[#081D2E] shadow-xs"
                        : "bg-white border-[#D9DEE2] text-[#64717C] hover:border-[#081D2E] hover:bg-[#FAF8F5] hover:text-[#081D2E]"
                      }`}
                  >
                    {fmt === "IN_PERSON" ? "In-Person" : fmt === "VIRTUAL" ? "Virtual" : "Hybrid"}
                  </button>
                ))}
              </div>
            </div>

            {(format === "IN_PERSON" || format === "HYBRID") && (
              <>
                <div>
                  <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                    Location / Venue Name
                  </label>
                  <input
                    type="text"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    placeholder="e.g. Islamabad Marriott Hotel or AIPP Hall"
                    className="w-full px-3 py-2 text-xs sm:text-sm font-sans text-[#081D2E] rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                    Venue Address
                  </label>
                  <input
                    type="text"
                    value={locationAddress}
                    onChange={(e) => setLocationAddress(e.target.value)}
                    placeholder="Street address, city, country"
                    className="w-full px-3 py-2 text-xs sm:text-sm font-sans text-[#081D2E] rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
                  />
                </div>
              </>
            )}

            {(format === "VIRTUAL" || format === "HYBRID") && (
              <div className="space-y-3 pt-2 border-t border-[#D9DEE2]">
                <div>
                  <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                    Virtual Meeting URL (Zoom, Teams, Webex)
                  </label>
                  <input
                    type="url"
                    value={virtualMeetingUrl}
                    onChange={(e) => {
                      setVirtualMeetingUrl(e.target.value);
                      clearFieldError("virtualMeetingUrl");
                    }}
                    placeholder="https://zoom.us/j/..."
                    className={`w-full px-3 py-2 text-xs sm:text-sm font-mono text-[#081D2E] rounded-lg border focus:outline-hidden ${
                      getFieldError("virtualMeetingUrl") ? "border-rose-400 bg-rose-50/30 focus:border-rose-500" : "border-[#D9DEE2] focus:border-[#B09C4B]"
                    }`}
                  />
                  {getFieldError("virtualMeetingUrl") && (
                    <p className="mt-1 text-xs text-rose-600 font-medium">{getFieldError("virtualMeetingUrl")}</p>
                  )}
                </div>

                <label className="flex items-start gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isVirtualUrlPrivate}
                    onChange={(e) => setIsVirtualUrlPrivate(e.target.checked)}
                    className="rounded border-[#D9DEE2] text-[#B09C4B] focus:ring-[#B09C4B] w-4 h-4 mt-0.5"
                  />
                  <div className="space-y-0.5">
                    <span className="text-xs font-sans font-medium text-[#081D2E] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#B09C4B]" />
                      <span>Keep URL private for registered attendees only</span>
                    </span>
                    <p className="text-[10px] text-[#64717C]">
                      Private meeting URLs are never included in public API responses or search indexes.
                    </p>
                  </div>
                </label>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-4 shadow-xs">
            <h3 className="font-serif text-base font-medium text-[#081D2E] pb-2 border-b border-[#D9DEE2]">
              Registration & Operations
            </h3>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
                  CMS Registration Form
                </label>
                <a
                  href="/admin/forms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-sans font-medium text-[#0D2C49] hover:text-[#B09C4B] underline underline-offset-2"
                >
                  Manage Forms ↗
                </a>
              </div>
              <select
                value={registrationFormId}
                onChange={(e) => {
                  setRegistrationFormId(e.target.value);
                  clearFieldError("registrationFormId");
                }}
                className="w-full px-3 py-2 text-xs sm:text-sm font-sans text-[#081D2E] rounded-lg border border-[#D9DEE2] bg-white focus:outline-hidden focus:border-[#B09C4B] cursor-pointer"
              >
                <option value="">None (Use External Registration URL below)</option>
                {formList.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title} ({f.purpose.replace(/_/g, " ")})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-[#64717C]">
                Link a published dynamic CMS form so clicking Register opens your custom on-site registration workflow and enforces capacity/deadlines automatically.
              </p>
            </div>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                External Registration URL {registrationFormId ? "(Fallback Only)" : ""}
              </label>
              <input
                type="url"
                value={registrationUrl}
                onChange={(e) => {
                  setRegistrationUrl(e.target.value);
                  clearFieldError("registrationUrl");
                }}
                placeholder="https://aipp.org.pk/register/..."
                className={`w-full px-3 py-2 text-xs sm:text-sm font-mono text-[#081D2E] rounded-lg border focus:outline-hidden ${
                  getFieldError("registrationUrl") ? "border-rose-400 bg-rose-50/30 focus:border-rose-500" : "border-[#D9DEE2] focus:border-[#B09C4B]"
                }`}
              />
              {getFieldError("registrationUrl") && (
                <p className="mt-1 text-xs text-rose-600 font-medium">{getFieldError("registrationUrl")}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Registration Deadline ({timezone})
              </label>
              <input
                type="datetime-local"
                value={regDeadlineInput}
                onChange={(e) => {
                  setRegDeadlineInput(e.target.value);
                  clearFieldError("registrationDeadline");
                }}
                className={`w-full px-3 py-2 text-xs sm:text-sm font-mono text-[#081D2E] rounded-lg border bg-white focus:outline-hidden ${
                  getFieldError("registrationDeadline") ? "border-rose-400 bg-rose-50/30 focus:border-rose-500" : "border-[#D9DEE2] focus:border-[#B09C4B]"
                }`}
              />
              {getFieldError("registrationDeadline") ? (
                <p className="mt-1 text-xs text-rose-600 font-medium">{getFieldError("registrationDeadline")}</p>
              ) : (
                <p className="mt-1 text-[10px] text-[#64717C]">
                  Optional. Must be on or before the event start date/time.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                  Capacity
                </label>
                <input
                  type="number"
                  value={capacity}
                  onChange={(e) => {
                    setCapacity(e.target.value);
                    clearFieldError("capacity");
                  }}
                  placeholder="e.g. 150"
                  min={1}
                  className={`w-full px-3 py-2 text-xs sm:text-sm font-mono text-[#081D2E] rounded-lg border focus:outline-hidden ${
                    getFieldError("capacity") ? "border-rose-400 bg-rose-50/30 focus:border-rose-500" : "border-[#D9DEE2] focus:border-[#B09C4B]"
                  }`}
                />
                {getFieldError("capacity") && (
                  <p className="mt-1 text-xs text-rose-600 font-medium">{getFieldError("capacity")}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                  Operational Status
                </label>
                <select
                  value={eventStatus}
                  onChange={(e) => setEventStatus(e.target.value as EventStatus)}
                  className="w-full px-3 py-2 text-xs sm:text-sm font-sans rounded-lg border border-[#D9DEE2] bg-white text-[#081D2E] focus:outline-hidden focus:border-[#B09C4B]"
                >
                  <option value="SCHEDULED">Scheduled</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E] mb-1.5">
                Editorial Publication Status
              </label>
              <div className="px-3 py-2 text-xs font-mono font-medium rounded-lg border border-[#D9DEE2] bg-[#F7F7F7] text-[#081D2E]">
                {editorialStatus}
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-3 shadow-xs">
            <h3 className="font-serif text-base font-medium text-[#081D2E] pb-2 border-b border-[#D9DEE2]">
              Visual Identity & Cover
            </h3>

            {selectedProgramObj ? (() => {
              const coverUrl = selectedProgramObj.coverImageUrl || selectedProgramObj.coverImageAsset?.secureUrl;

              return (
                <div className="space-y-2">
                  <span className="text-[11px] font-sans font-medium text-[#64717C]">
                    Visual branding inherited from:
                  </span>
                  <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[#FAF8F5] border border-[#D9DEE2]">
                    <div className="w-12 h-12 rounded bg-[#E5E9EC] relative overflow-hidden shrink-0 flex items-center justify-center">
                      {coverUrl ? (
                        <Image
                          src={coverUrl}
                          alt={selectedProgramObj.title}
                          fill
                          sizes="48px"
                          className="object-cover"
                        />
                      ) : (
                        <Layers className="w-5 h-5 text-[#64717C]" />
                      )}
                    </div>
                    <div className="text-xs font-sans">
                      <p className="font-medium text-[#081D2E] line-clamp-1">{selectedProgramObj.title}</p>
                      <p className="text-[10px] text-[#64717C] mt-0.5">Inherited Program Cover</p>
                    </div>
                  </div>
                </div>
              );
            })() : (
              <div className="p-3 bg-[#F7F7F7] rounded-lg border border-[#D9DEE2] space-y-1">
                <p className="text-xs font-medium text-[#081D2E]">Standalone Event Emblem</p>
                <p className="text-[11px] text-[#64717C] leading-relaxed">
                  Standalone events use the official AIPP institutional seal fallback. (Dedicated cover image migration proposed for Phase 8.3.2 approval).
                </p>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#D9DEE2] rounded-xl p-4 sm:p-6 space-y-2 shadow-xs">
            <div className="flex items-center justify-between pb-1">
              <label className="block text-xs font-sans font-semibold uppercase tracking-wider text-[#081D2E]">
                Internal Administrative Notes
              </label>
              <span className="text-[10px] font-mono text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                Confidential
              </span>
            </div>
            <textarea
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              rows={3}
              placeholder="Private notes, moderator briefing links, or internal checklist. Never exposed to public."
              className="w-full px-3 py-2 text-xs sm:text-sm font-sans text-[#081D2E] rounded-lg border border-[#D9DEE2] focus:outline-hidden focus:border-[#B09C4B]"
            />
          </div>
        </div>
      </div>

      {confirmPublishOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#081D2E]/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#D9DEE2] shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-serif text-lg font-medium text-[#081D2E]">
                  Publish Event Immediately?
                </h3>
                <p className="text-xs font-sans text-[#64717C]">
                  {programId
                    ? "This event will be published. If its parent program is also published, it will be visible on the public events calendar."
                    : "This standalone event will become immediately visible to the public at /events/" + slug + "."}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPublishOpen(false)}
                disabled={isPending}
                className="px-4 py-2 border border-[#D9DEE2] rounded-lg text-xs font-medium text-[#081D2E] hover:bg-[#FAF8F5] hover:border-[#0D2C49] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => submitForm(ContentStatus.PUBLISHED)}
                disabled={isPending}
                className="px-4 py-2 bg-[#081D2E] text-white rounded-lg text-xs font-medium hover:bg-[#0D2C49] hover:shadow-md hover:-translate-y-px active:translate-y-0 transition-all duration-150 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isPending && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm & Publish</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
