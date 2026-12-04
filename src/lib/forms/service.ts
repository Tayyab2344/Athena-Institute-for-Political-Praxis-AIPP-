import crypto from "crypto";
import {
  ContentStatus,
  FormFieldType,
  FormPurpose,
  FormSubmissionStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeSlug } from "@/lib/media/slug";
import { enqueueFormSubmissionEmails } from "./emails";

export class FormError extends Error {
  status: number;
  fieldErrors?: Record<string, string[]>;
  constructor(message: string, status = 400, fieldErrors?: Record<string, string[]>) {
    super(message);
    this.name = "FormError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export class FormNotFoundError extends FormError {
  constructor(message = "Form not found") {
    super(message, 404);
    this.name = "FormNotFoundError";
  }
}

export interface FormFieldPayload {
  key: string;
  label: string;
  fieldType: FormFieldType;
  placeholder?: string | null;
  helpText?: string | null;
  required?: boolean;
  options?: string[] | null;
  orderIndex?: number;
}

export interface FormDefinitionPayload {
  title: string;
  slug?: string;
  description?: string | null;
  purpose?: FormPurpose;
  status?: ContentStatus;
  submitButtonLabel?: string;
  successMessage?: string | null;
  maxSubmissions?: number | null;
  closesAt?: string | null;
  sendConfirmationEmail?: boolean;
  sendAdminNotification?: boolean;
  fields: FormFieldPayload[];
}

async function resolveAvailableFormSlug(
  tx: Prisma.TransactionClient,
  desiredSlug: string,
  excludeId?: string
): Promise<string> {
  const baseSlug = normalizeSlug(desiredSlug);
  if (!baseSlug) {
    throw new FormError("A valid slug could not be generated from the title.", 400);
  }

  let candidate = baseSlug;
  let counter = 2;

  while (true) {
    const existing = await tx.formDefinition.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });

    if (!existing || (excludeId && existing.id === excludeId)) {
      return candidate;
    }

    candidate = `${baseSlug}-${counter}`;
    counter++;
  }
}

function parseOptionalDate(val: string | null | undefined): Date | null {
  if (!val || !val.trim()) return null;
  const d = new Date(val.trim());
  if (isNaN(d.getTime())) {
    throw new FormError("Closing date/time is invalid.", 400, {
      closesAt: ["Invalid date/time format."],
    });
  }
  return d;
}

export async function listAdminForms(options: {
  page?: number;
  limit?: number;
  search?: string;
  purpose?: FormPurpose | "ALL";
  status?: ContentStatus | "ALL";
}) {
  const page = Math.max(1, options.page || 1);
  const limit = Math.max(1, Math.min(100, options.limit || 20));
  const skip = (page - 1) * limit;

  const where: Prisma.FormDefinitionWhereInput = {};

  if (options.search?.trim()) {
    const term = options.search.trim();
    where.OR = [
      { title: { contains: term, mode: "insensitive" } },
      { slug: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
    ];
  }

  if (options.purpose && options.purpose !== "ALL") {
    where.purpose = options.purpose;
  }

  if (options.status && options.status !== "ALL") {
    where.status = options.status;
  }

  const [items, total] = await Promise.all([
    prisma.formDefinition.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ updatedAt: "desc" }],
      include: {
        _count: {
          select: {
            fields: true,
            submissions: true,
            events: true,
          },
        },
      },
    }),
    prisma.formDefinition.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function listPublishedFormsForPicker() {
  return prisma.formDefinition.findMany({
    where: { status: ContentStatus.PUBLISHED },
    orderBy: [{ title: "asc" }],
    select: {
      id: true,
      title: true,
      slug: true,
      purpose: true,
      _count: {
        select: { submissions: true },
      },
    },
  });
}

export async function getAdminFormById(id: string) {
  const form = await prisma.formDefinition.findUnique({
    where: { id },
    include: {
      fields: {
        orderBy: { orderIndex: "asc" },
      },
      events: {
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
        },
      },
      _count: {
        select: { submissions: true },
      },
    },
  });

  if (!form) {
    throw new FormNotFoundError();
  }

  return form;
}

export async function createFormDefinition(input: FormDefinitionPayload) {
  return prisma.$transaction(async (tx) => {
    const slug = await resolveAvailableFormSlug(tx, input.slug?.trim() || input.title);
    const closesAt = parseOptionalDate(input.closesAt);
    const status = input.status || ContentStatus.DRAFT;

    return tx.formDefinition.create({
      data: {
        title: input.title.trim(),
        slug,
        description: input.description?.trim() || null,
        purpose: input.purpose || FormPurpose.GENERAL,
        status,
        submitButtonLabel: input.submitButtonLabel?.trim() || "Submit Response",
        successMessage: input.successMessage?.trim() || null,
        maxSubmissions: input.maxSubmissions ?? null,
        closesAt,
        sendConfirmationEmail: input.sendConfirmationEmail ?? true,
        sendAdminNotification: input.sendAdminNotification ?? true,
        publishedAt: status === ContentStatus.PUBLISHED ? new Date() : null,
        fields: {
          create: input.fields.map((f, idx) => ({
            key: f.key.trim(),
            label: f.label.trim(),
            fieldType: f.fieldType,
            placeholder: f.placeholder?.trim() || null,
            helpText: f.helpText?.trim() || null,
            required: Boolean(f.required),
            optionsJson:
              f.options && f.options.length > 0
                ? (f.options.map((o) => o.trim()).filter(Boolean) as Prisma.InputJsonValue)
                : Prisma.DbNull,
            orderIndex: f.orderIndex ?? idx,
          })),
        },
      },
      include: {
        fields: { orderBy: { orderIndex: "asc" } },
      },
    });
  });
}

export async function updateFormDefinition(id: string, input: Partial<FormDefinitionPayload>) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.formDefinition.findUnique({
      where: { id },
      include: { fields: true },
    });

    if (!existing) {
      throw new FormNotFoundError();
    }

    let slug = existing.slug;
    if (input.slug !== undefined || input.title !== undefined) {
      slug = await resolveAvailableFormSlug(
        tx,
        input.slug?.trim() || input.title?.trim() || existing.slug,
        id
      );
    }

    const nextStatus = input.status ?? existing.status;
    let publishedAt = existing.publishedAt;
    if (input.status !== undefined) {
      if (nextStatus === ContentStatus.PUBLISHED) {
        publishedAt = existing.publishedAt || new Date();
      } else {
        publishedAt = null;
      }
    }

    if (input.fields) {
      await tx.formField.deleteMany({ where: { formId: id } });
    }

    return tx.formDefinition.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        slug,
        ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
        ...(input.purpose !== undefined ? { purpose: input.purpose } : {}),
        status: nextStatus,
        publishedAt,
        ...(input.submitButtonLabel !== undefined
          ? { submitButtonLabel: input.submitButtonLabel?.trim() || "Submit Response" }
          : {}),
        ...(input.successMessage !== undefined ? { successMessage: input.successMessage?.trim() || null } : {}),
        ...(input.maxSubmissions !== undefined ? { maxSubmissions: input.maxSubmissions ?? null } : {}),
        ...(input.closesAt !== undefined ? { closesAt: parseOptionalDate(input.closesAt) } : {}),
        ...(input.sendConfirmationEmail !== undefined
          ? { sendConfirmationEmail: input.sendConfirmationEmail }
          : {}),
        ...(input.sendAdminNotification !== undefined
          ? { sendAdminNotification: input.sendAdminNotification }
          : {}),
        ...(input.fields
          ? {
              fields: {
                create: input.fields.map((f, idx) => ({
                  key: f.key.trim(),
                  label: f.label.trim(),
                  fieldType: f.fieldType,
                  placeholder: f.placeholder?.trim() || null,
                  helpText: f.helpText?.trim() || null,
                  required: Boolean(f.required),
                  optionsJson:
                    f.options && f.options.length > 0
                      ? (f.options.map((o) => o.trim()).filter(Boolean) as Prisma.InputJsonValue)
                      : Prisma.DbNull,
                  orderIndex: f.orderIndex ?? idx,
                })),
              },
            }
          : {}),
      },
      include: {
        fields: { orderBy: { orderIndex: "asc" } },
      },
    });
  });
}

export async function deleteFormDefinition(id: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.formDefinition.findUnique({
      where: { id },
      include: {
        _count: { select: { submissions: true, events: true } },
      },
    });

    if (!existing) {
      throw new FormNotFoundError();
    }

    if (existing.status === ContentStatus.PUBLISHED) {
      throw new FormError(
        "Published forms cannot be deleted. Unpublish or archive the form first.",
        400
      );
    }

    if (existing._count.events > 0) {
      throw new FormError(
        `This form is attached to ${existing._count.events} event(s). Unlink it from those events before deleting.`,
        400
      );
    }

    await tx.formDefinition.delete({ where: { id } });
    return { success: true, id, slug: existing.slug };
  });
}

const ACTIVE_SUBMISSION_STATUSES: FormSubmissionStatus[] = [
  FormSubmissionStatus.NEW,
  FormSubmissionStatus.REVIEWED,
  FormSubmissionStatus.CONFIRMED,
];

export async function getPublicFormWithContext(slug: string, eventSlug?: string) {
  const form = await prisma.formDefinition.findFirst({
    where: {
      slug,
      status: ContentStatus.PUBLISHED,
    },
    include: {
      fields: {
        orderBy: { orderIndex: "asc" },
      },
    },
  });

  if (!form) {
    return null;
  }

  let linkedEvent: {
    id: string;
    title: string;
    slug: string;
    programId: string | null;
    startDateTime: Date;
    endDateTime: Date;
    timezone: string;
    registrationDeadline: Date | null;
    capacity: number | null;
    isCancelled: boolean;
    eventStatus: string;
    activeRegistrations: number;
  } | null = null;

  if (eventSlug?.trim()) {
    const ev = await prisma.programEvent.findFirst({
      where: {
        slug: eventSlug.trim(),
        status: ContentStatus.PUBLISHED,
        registrationFormId: form.id,
      },
      select: {
        id: true,
        title: true,
        slug: true,
        programId: true,
        startDateTime: true,
        endDateTime: true,
        timezone: true,
        registrationDeadline: true,
        capacity: true,
        isCancelled: true,
        eventStatus: true,
      },
    });

    if (ev) {
      const activeRegistrations = await prisma.formSubmission.count({
        where: {
          eventId: ev.id,
          status: { in: ACTIVE_SUBMISSION_STATUSES },
        },
      });
      linkedEvent = { ...ev, activeRegistrations };
    }
  }

  const formActiveCount = await prisma.formSubmission.count({
    where: {
      formId: form.id,
      status: { in: ACTIVE_SUBMISSION_STATUSES },
    },
  });

  const now = new Date();
  let isOpen = true;
  let closedReason: string | null = null;

  if (form.closesAt && now > form.closesAt) {
    isOpen = false;
    closedReason = "This form has closed and is no longer accepting new responses.";
  } else if (form.maxSubmissions && formActiveCount >= form.maxSubmissions) {
    isOpen = false;
    closedReason = "This form has reached its maximum response limit.";
  } else if (linkedEvent) {
    if (linkedEvent.isCancelled || linkedEvent.eventStatus === "CANCELLED") {
      isOpen = false;
      closedReason = "Registration is closed because this convening has been cancelled.";
    } else if (linkedEvent.eventStatus === "COMPLETED" || now > linkedEvent.endDateTime) {
      isOpen = false;
      closedReason = "Registration is closed because this convening has already concluded.";
    } else if (linkedEvent.registrationDeadline && now > linkedEvent.registrationDeadline) {
      isOpen = false;
      closedReason = "The registration deadline for this convening has passed.";
    } else if (linkedEvent.capacity && linkedEvent.activeRegistrations >= linkedEvent.capacity) {
      isOpen = false;
      closedReason = `Registration is full (${linkedEvent.capacity} participant limit reached).`;
    }
  }

  return {
    form,
    linkedEvent,
    availability: {
      isOpen,
      closedReason,
      formActiveCount,
      remainingSpots:
        linkedEvent?.capacity !== null && linkedEvent?.capacity !== undefined
          ? Math.max(0, linkedEvent.capacity - linkedEvent.activeRegistrations)
          : form.maxSubmissions
          ? Math.max(0, form.maxSubmissions - formActiveCount)
          : null,
    },
  };
}

export async function submitPublicForm(params: {
  slug: string;
  eventSlug?: string;
  answers: Record<string, unknown>;
  hpWebsite?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const isSpam = Boolean(params.hpWebsite && params.hpWebsite.trim().length > 0);

  return prisma.$transaction(
    async (tx) => {
      const form = await tx.formDefinition.findFirst({
        where: {
          slug: params.slug,
          status: ContentStatus.PUBLISHED,
        },
        include: {
          fields: { orderBy: { orderIndex: "asc" } },
        },
      });

      if (!form) {
        throw new FormNotFoundError("Form not found or is not currently accepting responses.");
      }

      const lockHash = crypto
        .createHash("sha256")
        .update(`form-submit:${form.id}:${params.eventSlug || "standalone"}`)
        .digest();
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockHash.readBigInt64BE(0)})`;

      const now = new Date();

      let linkedEvent: {
        id: string;
        title: string;
        programId: string | null;
        endDateTime: Date;
        registrationDeadline: Date | null;
        capacity: number | null;
        isCancelled: boolean;
        eventStatus: string;
      } | null = null;

      if (params.eventSlug?.trim()) {
        linkedEvent = await tx.programEvent.findFirst({
          where: {
            slug: params.eventSlug.trim(),
            status: ContentStatus.PUBLISHED,
            registrationFormId: form.id,
          },
          select: {
            id: true,
            title: true,
            programId: true,
            endDateTime: true,
            registrationDeadline: true,
            capacity: true,
            isCancelled: true,
            eventStatus: true,
          },
        });
      }

      if (!isSpam) {
        if (form.closesAt && now > form.closesAt) {
          throw new FormError("This form has closed and is no longer accepting responses.", 400);
        }

        if (form.maxSubmissions) {
          const activeCount = await tx.formSubmission.count({
            where: {
              formId: form.id,
              status: { in: ACTIVE_SUBMISSION_STATUSES },
            },
          });
          if (activeCount >= form.maxSubmissions) {
            throw new FormError("This form has reached its maximum response capacity.", 400);
          }
        }

        if (linkedEvent) {
          if (linkedEvent.isCancelled || linkedEvent.eventStatus === "CANCELLED") {
            throw new FormError("Registration is closed because this convening has been cancelled.", 400);
          }
          if (linkedEvent.eventStatus === "COMPLETED" || now > linkedEvent.endDateTime) {
            throw new FormError("Registration is closed because this convening has ended.", 400);
          }
          if (linkedEvent.registrationDeadline && now > linkedEvent.registrationDeadline) {
            throw new FormError("The registration deadline for this convening has passed.", 400);
          }
          if (linkedEvent.capacity) {
            const eventActiveCount = await tx.formSubmission.count({
              where: {
                eventId: linkedEvent.id,
                status: { in: ACTIVE_SUBMISSION_STATUSES },
              },
            });
            if (eventActiveCount >= linkedEvent.capacity) {
              throw new FormError(
                `Registration is full (${linkedEvent.capacity} participant limit reached).`,
                400
              );
            }
          }
        }
      }

      const cleanAnswers: Record<string, unknown> = {};
      const fieldErrors: Record<string, string[]> = {};
      let submitterEmail: string | null = null;
      let submitterName: string | null = null;

      for (const field of form.fields) {
        const raw = params.answers?.[field.key];
        const options = Array.isArray(field.optionsJson)
          ? field.optionsJson.map((o) => String(o))
          : [];

        if (field.fieldType === FormFieldType.CHECKBOX) {
          if (options.length > 0) {
            const arr = Array.isArray(raw) ? raw.map((v) => String(v).trim()).filter(Boolean) : [];
            const validArr = arr.filter((v) => options.includes(v));
            if (field.required && validArr.length === 0) {
              fieldErrors[field.key] = [`Please select at least one option for "${field.label}".`];
            }
            cleanAnswers[field.key] = validArr;
          } else {
            const checked = Boolean(raw === true || raw === "true" || raw === "on");
            if (field.required && !checked) {
              fieldErrors[field.key] = [`"${field.label}" must be confirmed.`];
            }
            cleanAnswers[field.key] = checked;
          }
          continue;
        }

        const str = raw === null || raw === undefined ? "" : String(raw).trim();
        if (field.required && !str) {
          fieldErrors[field.key] = [`"${field.label}" is required.`];
          continue;
        }

        if (!str) {
          cleanAnswers[field.key] = "";
          continue;
        }

        if (field.fieldType === FormFieldType.EMAIL) {
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
            fieldErrors[field.key] = [`Please enter a valid email address for "${field.label}".`];
          } else {
            const normalized = str.toLowerCase();
            cleanAnswers[field.key] = normalized;
            if (!submitterEmail) submitterEmail = normalized;
          }
        } else if (field.fieldType === FormFieldType.URL) {
          try {
            const u = new URL(str);
            if (u.protocol !== "http:" && u.protocol !== "https:") {
              throw new Error("Invalid URL");
            }
            cleanAnswers[field.key] = str;
          } catch {
            fieldErrors[field.key] = [`Please enter a valid http(s) URL for "${field.label}".`];
          }
        } else if (field.fieldType === FormFieldType.NUMBER) {
          const n = Number(str);
          if (isNaN(n)) {
            fieldErrors[field.key] = [`"${field.label}" must be a valid number.`];
          } else {
            cleanAnswers[field.key] = n;
          }
        } else if (
          (field.fieldType === FormFieldType.SELECT || field.fieldType === FormFieldType.RADIO) &&
          options.length > 0 &&
          !options.includes(str)
        ) {
          fieldErrors[field.key] = [`Please select a valid option for "${field.label}".`];
        } else {
          cleanAnswers[field.key] = str.slice(0, 5000);
          if (
            !submitterName &&
            (field.key.includes("name") || field.label.toLowerCase().includes("name"))
          ) {
            submitterName = str.slice(0, 200);
          }
        }
      }

      if (!isSpam && Object.keys(fieldErrors).length > 0) {
        const firstMsg = Object.values(fieldErrors).flat().slice(0, 3).join(" • ");
        throw new FormError(firstMsg || "Please complete all required fields.", 400, fieldErrors);
      }

      const year = now.getFullYear();
      const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
      const referenceNumber = `AIPP-FRM-${year}-${suffix}`;

      const created = await tx.formSubmission.create({
        data: {
          referenceNumber,
          formId: form.id,
          eventId: linkedEvent?.id || null,
          programId: linkedEvent?.programId || null,
          submitterName,
          submitterEmail,
          answersJson: cleanAnswers as Prisma.InputJsonValue,
          status: isSpam ? FormSubmissionStatus.SPAM : FormSubmissionStatus.NEW,
          ipAddress: params.ipAddress?.slice(0, 100) || null,
          userAgent: params.userAgent?.slice(0, 300) || null,
        },
      });

      if (!isSpam) {
        await enqueueFormSubmissionEmails(
          {
            submissionId: created.id,
            referenceNumber: created.referenceNumber,
            formId: form.id,
            formTitle: form.title,
            formSlug: form.slug,
            purpose: form.purpose,
            submitterName,
            submitterEmail,
            eventTitle: linkedEvent?.title || null,
            sendConfirmationEmail: form.sendConfirmationEmail,
            sendAdminNotification: form.sendAdminNotification,
            submittedAt: created.createdAt,
          },
          tx
        );
      }

      return {
        submission: created,
        successMessage:
          form.successMessage ||
          "Thank you. Your submission has been formally recorded by the Athena Institute for Political Praxis.",
        isSpam,
      };
    },
    { maxWait: 10000, timeout: 25000 }
  );
}

export async function listAdminFormSubmissions(options: {
  formId: string;
  page?: number;
  limit?: number;
  search?: string;
  status?: FormSubmissionStatus | "ALL";
}) {
  const page = Math.max(1, options.page || 1);
  const limit = Math.max(1, Math.min(100, options.limit || 25));
  const skip = (page - 1) * limit;

  const where: Prisma.FormSubmissionWhereInput = {
    formId: options.formId,
  };

  if (options.status && options.status !== "ALL") {
    where.status = options.status;
  }

  if (options.search?.trim()) {
    const term = options.search.trim();
    where.OR = [
      { referenceNumber: { contains: term, mode: "insensitive" } },
      { submitterName: { contains: term, mode: "insensitive" } },
      { submitterEmail: { contains: term, mode: "insensitive" } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.formSubmission.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        event: { select: { id: true, title: true, slug: true } },
      },
    }),
    prisma.formSubmission.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = Array.isArray(value) ? value.join("; ") : String(value);
  str = str.replace(/^[\uFEFF\u200B-\u200D]+/, "");
  const stripped = str.replace(
    /^[\s\x00-\x1F\x7F\u00A0\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]*/,
    ""
  );
  if (/^[=+\-@|%]/.test(str) || /^[=+\-@|%]/.test(stripped)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export async function exportFormSubmissionsCsv(
  formId: string,
  status?: FormSubmissionStatus | "ALL"
) {
  const form = await prisma.formDefinition.findUnique({
    where: { id: formId },
    include: { fields: { orderBy: { orderIndex: "asc" } } },
  });

  if (!form) {
    throw new FormNotFoundError();
  }

  const where: Prisma.FormSubmissionWhereInput = { formId };
  if (status && status !== "ALL") {
    where.status = status;
  }

  const submissions = await prisma.formSubmission.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 5000,
    include: {
      event: { select: { title: true } },
    },
  });

  const headers = [
    "Reference",
    "Submitted At (UTC)",
    "Status",
    "Event Context",
    "Submitter Name",
    "Submitter Email",
    ...form.fields.map((f) => f.label),
  ];

  const rows = submissions.map((sub) => {
    const answers = (sub.answersJson && typeof sub.answersJson === "object"
      ? sub.answersJson
      : {}) as Record<string, unknown>;

    return [
      sanitizeCsvCell(sub.referenceNumber),
      sanitizeCsvCell(sub.createdAt.toISOString()),
      sanitizeCsvCell(sub.status),
      sanitizeCsvCell(sub.event?.title || "Standalone"),
      sanitizeCsvCell(sub.submitterName || ""),
      sanitizeCsvCell(sub.submitterEmail || ""),
      ...form.fields.map((f) => sanitizeCsvCell(answers[f.key] ?? "")),
    ].join(",");
  });

  return {
    filename: `${form.slug}-submissions-${new Date().toISOString().slice(0, 10)}.csv`,
    csv: "\uFEFF" + [headers.map((h) => sanitizeCsvCell(h)).join(","), ...rows].join("\r\n"),
  };
}

