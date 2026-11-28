import { z } from "zod";

export const PerspectiveTypeEnum = z.enum([
  "COMMENTARY",
  "POLICY_BRIEF",
  "EXPERT_PERSPECTIVE",
  "INSTITUTIONAL_STATEMENT",
  "BLOG_POST"
]);

export const ContentStatusEnum = z.enum([
  "DRAFT",
  "PUBLISHED",
  "ARCHIVED"
]);

export const perspectiveCreateSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(200, "Title cannot exceed 200 characters"),
  slug: z.string().trim().min(2, "Slug must be at least 2 characters").max(200, "Slug cannot exceed 200 characters").optional().or(z.literal("")),
  type: PerspectiveTypeEnum.optional(),
  excerpt: z.string().trim().min(5, "Excerpt must be at least 5 characters").max(500, "Excerpt cannot exceed 500 characters"),
  contentJson: z.union([
    z.record(z.string(), z.unknown()),
    z.array(z.unknown())
  ]),
  contentHtml: z.string().optional().nullable(),
  readingTimeMinutes: z.number().int().min(1, "Reading time must be at least 1 minute").optional().nullable(),
  featured: z.boolean().optional(),
  status: ContentStatusEnum.optional(),
  publishedAt: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date()]).optional().nullable(),
  scheduledAt: z.union([z.string().datetime({ offset: true }), z.string().datetime(), z.date()]).optional().nullable(),
  seoTitle: z.string().trim().max(200, "SEO Title cannot exceed 200 characters").optional().nullable().or(z.literal("")),
  seoDescription: z.string().trim().max(500, "SEO Description cannot exceed 500 characters").optional().nullable().or(z.literal("")),
  canonicalUrl: z
    .string()
    .trim()
    .url("Canonical URL must be a valid URL")
    .refine((val) => !val || val.startsWith("https://") || val.startsWith("http://"), {
      message: "Canonical URL must use http or https protocol"
    })
    .optional()
    .nullable()
    .or(z.literal("")),
  authorId: z.string().trim().optional().nullable().or(z.literal("")),
  institutionalByline: z.string().trim().max(200, "Institutional byline cannot exceed 200 characters").optional().nullable().or(z.literal("")),
  coverImageAssetId: z.string().trim().optional().nullable().or(z.literal("")),
  ogImageAssetId: z.string().trim().optional().nullable().or(z.literal("")),
  tagNames: z.array(z.string().trim().min(1)).optional(),
  tagIds: z.array(z.string().trim().min(1)).optional()
});

export const perspectiveUpdateSchema = perspectiveCreateSchema.partial();

export const perspectiveAdminQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  type: z.union([PerspectiveTypeEnum, z.literal("ALL")]).optional(),
  status: z.union([ContentStatusEnum, z.literal("ALL")]).optional(),
  authorId: z.string().trim().optional(),
  tag: z.string().trim().optional(),
  featured: z.union([z.literal("true"), z.literal("false")]).optional(),
  sort: z.enum(["newest", "oldest", "title", "published"]).default("newest")
});

export const perspectivePublicQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  search: z.string().trim().optional(),
  type: z.union([PerspectiveTypeEnum, z.literal("ALL")]).optional(),
  tag: z.string().trim().optional(),
  featured: z.union([z.literal("true"), z.literal("false")]).optional()
});

export type PerspectiveCreateInput = z.infer<typeof perspectiveCreateSchema>;
export type PerspectiveUpdateInput = z.infer<typeof perspectiveUpdateSchema>;
export type PerspectiveAdminQuery = z.infer<typeof perspectiveAdminQuerySchema>;
export type PerspectivePublicQuery = z.infer<typeof perspectivePublicQuerySchema>;
