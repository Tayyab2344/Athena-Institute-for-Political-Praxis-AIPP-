import { z } from "zod";

export const EDITORIAL_MAX_TEXT_LENGTH = 12000;
export const EDITORIAL_MAX_SUMMARY_SOURCES = 6;

export const editorialToneSchema = z.enum([
  "INSTITUTIONAL_FORMAL",
  "POLICY_ANALYTICAL",
  "DIPLOMATIC_RESTRAINED",
  "ACADEMIC_ACCESSIBLE"
]);

export const perspectiveCategorySchema = z.enum([
  "COMMENTARY",
  "POLICY_BRIEF",
  "EXPERT_PERSPECTIVE",
  "INSTITUTIONAL_STATEMENT",
  "BLOG_POST"
]);

export const draftArticleRequestSchema = z.object({
  topic: z.string().trim().min(5, "Topic must be at least 5 characters.").max(500),
  perspectiveType: perspectiveCategorySchema.default("COMMENTARY"),
  keyPoints: z.array(z.string().trim().min(2).max(400)).min(1).max(10),
  targetAudience: z.string().trim().max(300).optional(),
  tone: editorialToneSchema.default("INSTITUTIONAL_FORMAL"),
  targetLengthWords: z.coerce.number().int().min(150).max(2000).default(600),
  sourceNotes: z.string().trim().max(4000).optional()
});

export const structuredArticleSectionSchema = z.object({
  heading: z.string().trim().max(180).optional(),
  paragraphs: z.array(z.string().trim().min(1).max(3000)).min(1).max(12),
  bulletPoints: z.array(z.string().trim().min(1).max(600)).max(10).optional()
});

export const draftArticleModelOutputSchema = z.object({
  title: z.string().trim().min(5).max(200),
  excerpt: z.string().trim().min(10).max(500),
  sections: z.array(structuredArticleSectionSchema).min(1).max(12),
  suggestedTags: z.array(z.string().trim().min(1).max(50)).max(8).default([]),
  missingEvidence: z.array(z.string().trim().min(1).max(400)).max(10).default([])
});

export const rewriteModeSchema = z.enum([
  "REWRITE_IMPROVE",
  "GRAMMAR_CLARITY_TONE"
]);

export const rewriteArticleRequestSchema = z
  .object({
    mode: rewriteModeSchema.default("REWRITE_IMPROVE"),
    title: z.string().trim().max(200).optional(),
    text: z.string().trim().max(EDITORIAL_MAX_TEXT_LENGTH).optional(),
    contentHtml: z.string().trim().max(EDITORIAL_MAX_TEXT_LENGTH * 2).optional(),
    contentJson: z.record(z.string(), z.unknown()).optional(),
    instructions: z.string().trim().max(600).optional(),
    tone: editorialToneSchema.default("INSTITUTIONAL_FORMAL")
  })
  .refine(
    (d) => Boolean(d.text && d.text.length >= 10) || Boolean(d.contentHtml && d.contentHtml.length >= 10) || Boolean(d.contentJson),
    { message: "Provide article text, contentHtml, or ProseMirror contentJson to process." }
  );

export const rewriteModelOutputSchema = z.object({
  revisedTitle: z.string().trim().max(200).optional(),
  sections: z.array(structuredArticleSectionSchema).min(1).max(15),
  editorialChanges: z.array(z.string().trim().min(1).max(400)).max(12).default([]),
  missingEvidence: z.array(z.string().trim().min(1).max(400)).max(10).default([])
});

export const seoEntityTypeSchema = z.enum([
  "PERSPECTIVE",
  "PROGRAM",
  "PROGRAM_EVENT",
  "PUBLICATION",
  "SITE_CONTENT"
]);

export const generateSeoRequestSchema = z.object({
  entityType: seoEntityTypeSchema.default("PERSPECTIVE"),
  title: z.string().trim().min(3, "Title is required for SEO generation.").max(250),
  summaryOrExcerpt: z.string().trim().min(10, "Provide a summary or excerpt.").max(4000),
  bodyText: z.string().trim().max(6000).optional(),
  focusKeywords: z.array(z.string().trim().min(1).max(60)).max(8).optional()
});

export const generateSeoModelOutputSchema = z.object({
  seoTitle: z.string().trim().min(10).max(120),
  seoDescription: z.string().trim().min(30).max(320),
  slugSuggestion: z.string().trim().min(2).max(120),
  keywords: z.array(z.string().trim().min(1).max(60)).max(8).default([]),
  rationale: z.array(z.string().trim().min(1).max(300)).max(6).default([])
});

export const socialPlatformSchema = z.enum([
  "LINKEDIN",
  "X",
  "NEWSLETTER_TEASER"
]);

export const generateSocialRequestSchema = z.object({
  title: z.string().trim().min(3).max(250),
  summary: z.string().trim().min(10).max(4000),
  canonicalUrl: z.string().trim().max(500).optional(),
  platforms: z.array(socialPlatformSchema).min(1).max(3).default(["LINKEDIN", "X"]),
  tone: editorialToneSchema.default("INSTITUTIONAL_FORMAL")
});

export const generateSocialModelOutputSchema = z.object({
  captions: z
    .array(
      z.object({
        platform: socialPlatformSchema,
        caption: z.string().trim().min(10).max(1500),
        hashtags: z.array(z.string().trim().min(1).max(40)).max(6).default([])
      })
    )
    .min(1)
    .max(3),
  notes: z.array(z.string().trim().min(1).max(300)).max(6).default([])
});

export const programEventAssistRequestSchema = z.object({
  entityType: z.enum(["PROGRAM", "PROGRAM_EVENT"]),
  mode: z.enum(["DRAFT", "IMPROVE"]).default("DRAFT"),
  title: z.string().trim().min(3).max(250),
  categoryOrFormat: z.string().trim().max(120).optional(),
  outline: z.string().trim().min(10).max(4000),
  existingDescription: z.string().trim().max(4000).optional(),
  publicLocationOrDates: z.string().trim().max(400).optional()
});

export const programEventModelOutputSchema = z.object({
  suggestedTitle: z.string().trim().min(3).max(200),
  shortSummary: z.string().trim().min(10).max(450),
  sections: z.array(structuredArticleSectionSchema).min(1).max(8),
  missingDetails: z.array(z.string().trim().min(1).max(300)).max(8).default([])
});

export const publicResearchSourceRefSchema = z.object({
  entityType: z.enum(["PUBLICATION", "JOURNAL_ISSUE", "PERSPECTIVE", "PROGRAM", "PROGRAM_EVENT", "SITE_CONTENT"]),
  entityId: z.string().trim().min(1).max(128)
});

export const summarizeResearchRequestSchema = z
  .object({
    topicQuery: z.string().trim().max(500).optional(),
    sourceRefs: z.array(publicResearchSourceRefSchema).max(EDITORIAL_MAX_SUMMARY_SOURCES).optional(),
    targetAudience: z.string().trim().max(300).optional(),
    maxWords: z.coerce.number().int().min(80).max(800).default(250)
  })
  .refine(
    (d) => Boolean(d.topicQuery && d.topicQuery.trim().length >= 3) || Boolean(d.sourceRefs && d.sourceRefs.length > 0),
    { message: "Provide a topicQuery or at least one approved public source reference." }
  );

export const summarizeResearchModelOutputSchema = z.object({
  executiveSummary: z.string().trim().min(10).max(4000),
  keyFindings: z.array(z.string().trim().min(5).max(500)).max(10).default([]),
  insufficientEvidence: z.boolean(),
  missingInformation: z.array(z.string().trim().min(1).max(400)).max(8).default([])
});

export type DraftArticleInput = z.infer<typeof draftArticleRequestSchema>;
export type RewriteArticleInput = z.infer<typeof rewriteArticleRequestSchema>;
export type GenerateSeoInput = z.infer<typeof generateSeoRequestSchema>;
export type GenerateSocialInput = z.infer<typeof generateSocialRequestSchema>;
export type ProgramEventAssistInput = z.infer<typeof programEventAssistRequestSchema>;
export type SummarizeResearchInput = z.infer<typeof summarizeResearchRequestSchema>;

