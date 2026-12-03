import { z } from "zod";

export const siteContentKeySchema = z
  .string()
  .trim()
  .min(3, "Key must be at least 3 characters")
  .max(64, "Key cannot exceed 64 characters")
  .regex(/^[a-z0-9_.-]+$/, "Key can only contain lowercase alphanumeric characters, dots, underscores, and dashes");

export const siteContentCreateSchema = z.object({
  key: siteContentKeySchema,
  group: z.string().trim().min(2, "Group must be at least 2 characters").max(50, "Group cannot exceed 50 characters"),
  description: z.string().trim().max(300, "Description cannot exceed 300 characters").optional().nullable(),
  draftJson: z.record(z.string(), z.any())
});

export const siteContentUpdateDraftSchema = z.object({
  description: z.string().trim().max(300, "Description cannot exceed 300 characters").optional().nullable(),
  draftJson: z.record(z.string(), z.any()),
  expectedLockVersion: z.number().int().min(1, "Expected lock version must be at least 1")
});

export const siteContentPublishSchema = z.object({
  changeSummary: z.string().trim().max(500, "Change summary cannot exceed 500 characters").optional().nullable(),
  expectedLockVersion: z.number().int().min(1, "Expected lock version must be at least 1")
});

export const siteContentRestoreSchema = z.object({
  targetVersion: z.number().int().min(1, "Target version must be at least 1"),
  changeSummary: z.string().trim().max(500, "Change summary cannot exceed 500 characters").optional().nullable(),
  expectedLockVersion: z.number().int().min(1, "Expected lock version must be at least 1")
});

export const siteContentAdminQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  group: z.string().trim().optional(),
  status: z.enum(["ALL", "PUBLISHED", "DRAFT"]).default("ALL"),
  search: z.string().trim().optional()
});

export type SiteContentCreateInput = z.infer<typeof siteContentCreateSchema>;
export type SiteContentUpdateDraftInput = z.infer<typeof siteContentUpdateDraftSchema>;
export type SiteContentPublishInput = z.infer<typeof siteContentPublishSchema>;
export type SiteContentRestoreInput = z.infer<typeof siteContentRestoreSchema>;
export type SiteContentAdminQuery = z.infer<typeof siteContentAdminQuerySchema>;

