import { z } from "zod";
import { formatZodValidationError } from "./program";

export const FormPurposeValues = [
  "EVENT_REGISTRATION",
  "PROGRAM_ADMISSION",
  "SURVEY",
  "DATA_COLLECTION",
  "RESEARCH_CALL",
  "GENERAL",
] as const;

export const FormFieldTypeValues = [
  "TEXT",
  "TEXTAREA",
  "EMAIL",
  "PHONE",
  "NUMBER",
  "SELECT",
  "RADIO",
  "CHECKBOX",
  "DATE",
  "URL",
] as const;

export const FormSubmissionStatusValues = [
  "NEW",
  "REVIEWED",
  "CONFIRMED",
  "WAITLISTED",
  "ARCHIVED",
  "SPAM",
] as const;

const ContentStatusValues = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;

export const formFieldInputSchema = z.object({
  id: z.string().trim().optional(),
  key: z
    .string()
    .trim()
    .min(1, "Field key is required")
    .max(80, "Field key cannot exceed 80 characters")
    .regex(/^[a-z0-9_]+$/, "Field key must contain only lowercase letters, numbers, and underscores"),
  label: z
    .string()
    .trim()
    .min(1, "Field label is required")
    .max(200, "Field label cannot exceed 200 characters"),
  fieldType: z.enum(FormFieldTypeValues).default("TEXT"),
  placeholder: z.string().trim().max(250).optional().nullable().or(z.literal("")),
  helpText: z.string().trim().max(400).optional().nullable().or(z.literal("")),
  required: z.boolean().optional().default(false),
  options: z.array(z.string().trim().min(1).max(200)).max(50).optional().nullable(),
  orderIndex: z.coerce.number().int().min(0).default(0),
});

export const formDefinitionCreateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Form title must be at least 3 characters")
    .max(200, "Form title cannot exceed 200 characters"),
  slug: z
    .string()
    .trim()
    .min(2, "URL slug must be at least 2 characters")
    .max(200)
    .optional()
    .or(z.literal("")),
  description: z.string().trim().max(4000).optional().nullable().or(z.literal("")),
  purpose: z.enum(FormPurposeValues).optional().default("GENERAL"),
  status: z.enum(ContentStatusValues).optional().default("DRAFT"),
  submitButtonLabel: z.string().trim().min(1).max(80).optional().default("Submit Response"),
  successMessage: z.string().trim().max(1500).optional().nullable().or(z.literal("")),
  maxSubmissions: z.coerce.number().int().min(1, "Max submissions must be at least 1").optional().nullable(),
  closesAt: z.string().trim().optional().nullable().or(z.literal("")),
  sendConfirmationEmail: z.boolean().optional().default(true),
  sendAdminNotification: z.boolean().optional().default(true),
  fields: z
    .array(formFieldInputSchema)
    .min(1, "At least one form field is required")
    .max(50, "Cannot exceed 50 fields per form")
    .superRefine((fields, ctx) => {
      const seenKeys = new Set<string>();
      fields.forEach((f, idx) => {
        if (seenKeys.has(f.key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Duplicate field key "${f.key}". Field keys must be unique.`,
            path: [idx, "key"],
          });
        }
        seenKeys.add(f.key);

        if ((f.fieldType === "SELECT" || f.fieldType === "RADIO") && (!f.options || f.options.length === 0)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Field "${f.label}" requires at least one option.`,
            path: [idx, "options"],
          });
        }
      });
    }),
});

export const formDefinitionUpdateSchema = formDefinitionCreateSchema.partial();

export const formSubmissionStatusUpdateSchema = z.object({
  status: z.enum(FormSubmissionStatusValues),
});

export { formatZodValidationError };

