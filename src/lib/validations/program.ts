import { z } from "zod";
import { isValidIanaTimeZone, parseEventDateTime } from "@/lib/events/timezone";

export const ContentStatusEnum = z.enum([
  "DRAFT",
  "PUBLISHED",
  "ARCHIVED"
]);

export const EventFormatEnum = z.enum([
  "IN_PERSON",
  "VIRTUAL",
  "HYBRID"
]);

export const EventStatusEnum = z.enum([
  "SCHEDULED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED"
]);

export const programCreateSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(200, "Title cannot exceed 200 characters"),
  slug: z.string().trim().min(2, "Slug must be at least 2 characters").max(200, "Slug cannot exceed 200 characters").optional().or(z.literal("")),
  subtitle: z.string().trim().max(300, "Subtitle cannot exceed 300 characters").optional().nullable().or(z.literal("")),
  description: z.string().trim().min(10, "Description must be at least 10 characters"),
  category: z.string().trim().min(2, "Category must be at least 2 characters").max(100, "Category cannot exceed 100 characters"),
  featured: z.boolean().optional().default(false),
  orderIndex: z.number().int().optional().default(0),
  status: ContentStatusEnum.optional().default("DRAFT"),
  coverImageAssetId: z.string().trim().optional().nullable().or(z.literal(""))
});

export const programUpdateSchema = programCreateSchema.partial();

export const programAdminQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  category: z.string().trim().optional(),
  status: z.union([ContentStatusEnum, z.literal("ALL")]).optional(),
  featured: z.union([z.literal("true"), z.literal("false")]).optional(),
  sort: z.enum(["newest", "oldest", "title", "order"]).default("newest")
});

export const programPublicQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  search: z.string().trim().optional(),
  category: z.string().trim().optional(),
  featured: z.union([z.literal("true"), z.literal("false")]).optional()
});

export const eventCreateSchema = z
  .object({
    programId: z.string().trim().optional().nullable().or(z.literal("")),
    title: z.string().trim().min(3, "Title must be at least 3 characters").max(200, "Title cannot exceed 200 characters"),
    slug: z.string().trim().min(2, "Slug must be at least 2 characters").max(200, "Slug cannot exceed 200 characters").optional().or(z.literal("")),
    summary: z.string().trim().min(5, "Summary must be at least 5 characters").max(500, "Summary cannot exceed 500 characters"),
    descriptionJson: z.union([
      z.record(z.string(), z.unknown()),
      z.array(z.unknown())
    ]).optional().nullable(),
    descriptionHtml: z.string().optional().nullable(),
    format: EventFormatEnum.optional().default("HYBRID"),
    locationName: z.string().trim().max(200, "Location name cannot exceed 200 characters").optional().nullable().or(z.literal("")),
    locationAddress: z.string().trim().max(500, "Location address cannot exceed 500 characters").optional().nullable().or(z.literal("")),
    virtualMeetingUrl: z
      .string()
      .trim()
      .url("Virtual meeting URL must be a valid URL")
      .refine(val => !val || val.startsWith("https://") || val.startsWith("http://"), {
        message: "Virtual meeting URL must use http or https protocol"
      })
      .optional()
      .nullable()
      .or(z.literal("")),
    isVirtualUrlPrivate: z.boolean().optional().default(true),
    internalNotes: z.string().trim().max(2000, "Internal notes cannot exceed 2000 characters").optional().nullable().or(z.literal("")),
    registrationFormId: z.string().trim().optional().nullable().or(z.literal("")),
    registrationUrl: z
      .string()
      .trim()
      .url("Registration URL must be a valid URL")
      .refine(val => !val || val.startsWith("https://") || val.startsWith("http://"), {
        message: "Registration URL must use http or https protocol"
      })
      .optional()
      .nullable()
      .or(z.literal("")),
    registrationDeadline: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date(), z.string().trim()]).optional().nullable().or(z.literal("")),
    startDateTime: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date(), z.string().trim()]),
    endDateTime: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date(), z.string().trim()]),
    timezone: z.string().trim().min(1, "Timezone is required").refine(isValidIanaTimeZone, {
      message: "Timezone must be a valid IANA timezone identifier"
    }),
    capacity: z.number().int().min(1, "Capacity must be at least 1").optional().nullable(),
    isCancelled: z.boolean().optional().default(false),
    eventStatus: EventStatusEnum.optional().default("SCHEDULED"),
    status: ContentStatusEnum.optional().default("DRAFT"),
    publishedAt: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date()]).optional().nullable()
  })
  .superRefine((data, ctx) => {
    try {
      const startsAtUtc = parseEventDateTime(data.startDateTime, data.timezone);
      const endsAtUtc = parseEventDateTime(data.endDateTime, data.timezone);

      if (endsAtUtc.getTime() < startsAtUtc.getTime()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "End date/time must be greater than or equal to start date/time",
          path: ["endDateTime"]
        });
      }

      if (data.registrationDeadline && typeof data.registrationDeadline === "string" && data.registrationDeadline.trim()) {
        const regDeadlineUtc = parseEventDateTime(data.registrationDeadline, data.timezone);
        if (regDeadlineUtc.getTime() > startsAtUtc.getTime()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Registration deadline must be on or before the event start date/time",
            path: ["registrationDeadline"]
          });
        }
      }
    } catch (err: unknown) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err instanceof Error ? err.message : "Invalid date/time for the specified timezone",
        path: ["startDateTime"]
      });
    }
  });

export const eventUpdateSchema = z
  .object({
    programId: z.string().trim().optional().nullable().or(z.literal("")),
    title: z.string().trim().min(3).max(200).optional(),
    slug: z.string().trim().min(2).max(200).optional().or(z.literal("")),
    summary: z.string().trim().min(5).max(500).optional(),
    descriptionJson: z.union([
      z.record(z.string(), z.unknown()),
      z.array(z.unknown())
    ]).optional().nullable(),
    descriptionHtml: z.string().optional().nullable(),
    format: EventFormatEnum.optional(),
    locationName: z.string().trim().max(200).optional().nullable().or(z.literal("")),
    locationAddress: z.string().trim().max(500).optional().nullable().or(z.literal("")),
    virtualMeetingUrl: z
      .string()
      .trim()
      .url("Virtual meeting URL must be a valid URL")
      .refine(val => !val || val.startsWith("https://") || val.startsWith("http://"), {
        message: "Virtual meeting URL must use http or https protocol"
      })
      .optional()
      .nullable()
      .or(z.literal("")),
    isVirtualUrlPrivate: z.boolean().optional(),
    internalNotes: z.string().trim().max(2000).optional().nullable().or(z.literal("")),
    registrationFormId: z.string().trim().optional().nullable().or(z.literal("")),
    registrationUrl: z
      .string()
      .trim()
      .url("Registration URL must be a valid URL")
      .refine(val => !val || val.startsWith("https://") || val.startsWith("http://"), {
        message: "Registration URL must use http or https protocol"
      })
      .optional()
      .nullable()
      .or(z.literal("")),
    registrationDeadline: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date(), z.string().trim()]).optional().nullable().or(z.literal("")),
    startDateTime: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date(), z.string().trim()]).optional(),
    endDateTime: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date(), z.string().trim()]).optional(),
    timezone: z.string().trim().min(1).refine(isValidIanaTimeZone, {
      message: "Timezone must be a valid IANA timezone identifier"
    }).optional(),
    capacity: z.number().int().min(1).optional().nullable(),
    isCancelled: z.boolean().optional(),
    eventStatus: EventStatusEnum.optional(),
    status: ContentStatusEnum.optional(),
    publishedAt: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date()]).optional().nullable()
  });

export const eventAdminQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  programId: z.string().trim().optional(),
  format: z.union([EventFormatEnum, z.literal("ALL")]).optional(),
  eventStatus: z.union([EventStatusEnum, z.literal("ALL")]).optional(),
  status: z.union([ContentStatusEnum, z.literal("ALL")]).optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  sort: z.enum(["upcoming", "past", "newest", "oldest", "title"]).default("upcoming")
});

export const eventPublicQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  search: z.string().trim().optional(),
  programSlug: z.string().trim().optional(),
  programId: z.string().trim().optional(),
  format: z.union([EventFormatEnum, z.literal("ALL")]).optional(),
  eventStatus: z.union([EventStatusEnum, z.literal("ALL")]).optional(),
  upcoming: z.union([z.literal("true"), z.literal("false")]).optional(),
  past: z.union([z.literal("true"), z.literal("false")]).optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional()
});

export type ProgramCreateInput = z.input<typeof programCreateSchema>;
export type ProgramUpdateInput = z.input<typeof programUpdateSchema>;
export type ProgramAdminQuery = z.infer<typeof programAdminQuerySchema>;
export type ProgramPublicQuery = z.infer<typeof programPublicQuerySchema>;

export type EventCreateInput = z.input<typeof eventCreateSchema>;
export type EventUpdateInput = z.input<typeof eventUpdateSchema>;
export type EventAdminQuery = z.infer<typeof eventAdminQuerySchema>;
export type EventPublicQuery = z.infer<typeof eventPublicQuerySchema>;

const FIELD_LABELS: Record<string, string> = {
  title: "Title",
  slug: "URL Slug",
  subtitle: "Subtitle",
  description: "Description",
  category: "Category",
  orderIndex: "Order Index",
  summary: "Summary",
  programId: "Affiliation",
  format: "Event Format",
  locationName: "Location / Venue Name",
  locationAddress: "Venue Address",
  virtualMeetingUrl: "Virtual Meeting URL",
  registrationFormId: "Registration Form",
  registrationUrl: "Registration URL",
  registrationDeadline: "Registration Deadline",
  startDateTime: "Start Date & Time",
  endDateTime: "End Date & Time",
  timezone: "Timezone",
  capacity: "Capacity",
};

export function formatZodValidationError(error: z.ZodError) {
  const fieldErrors: Record<string, string[]> = {};
  const issueMessages: string[] = [];

  for (const issue of error.issues) {
    const fieldKey = issue.path[0] ? String(issue.path[0]) : "_form";
    if (!fieldErrors[fieldKey]) {
      fieldErrors[fieldKey] = [];
    }
    if (!fieldErrors[fieldKey].includes(issue.message)) {
      fieldErrors[fieldKey].push(issue.message);
    }

    const label = FIELD_LABELS[fieldKey];
    const formattedMsg = label ? `${label}: ${issue.message}` : issue.message;
    if (!issueMessages.includes(formattedMsg)) {
      issueMessages.push(formattedMsg);
    }
  }

  return {
    error:
      issueMessages.length > 0
        ? issueMessages.join(" • ")
        : "Validation failed. Please review highlighted fields.",
    fieldErrors,
    issues: issueMessages,
    details: error.format(),
  };
}

