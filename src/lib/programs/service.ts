import { Prisma, ContentStatus, EventFormat, EventStatus, FormSubmissionStatus, MediaAssetType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeSlug } from "@/lib/media/slug";
import { sanitizeHtmlContent } from "@/lib/perspectives/content";
import { lockMediaAssets, syncMediaAssetStatuses, validateMediaAsset } from "@/lib/media/assetRef";
import {
  parseEventDateTime,
  formatEventDate,
  formatEventTime,
  formatEventDateTime,
  formatEventTimeRange
} from "@/lib/events/timezone";
import {
  ProgramCreateInput,
  ProgramUpdateInput,
  ProgramAdminQuery,
  ProgramPublicQuery,
  EventCreateInput,
  EventUpdateInput,
  EventAdminQuery,
  EventPublicQuery
} from "@/lib/validations/program";

export class ProgramError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "ProgramError";
    this.status = status;
  }
}

export class ProgramNotFoundError extends ProgramError {
  constructor(message = "Resource not found") {
    super(message, 404);
    this.name = "ProgramNotFoundError";
  }
}

export class ProgramConflictError extends ProgramError {
  constructor(message = "Slug is already in use") {
    super(message, 409);
    this.name = "ProgramConflictError";
  }
}

const PUBLIC_MEDIA_SELECT = {
  id: true,
  secureUrl: true,
  originalFilename: true,
  format: true,
  mimeType: true,
  bytes: true,
  width: true,
  height: true
} as const;

async function resolveAvailableProgramSlug(
  tx: Prisma.TransactionClient,
  desiredSlug: string,
  excludeId?: string
): Promise<string> {
  const baseSlug = normalizeSlug(desiredSlug);
  if (!baseSlug) {
    throw new ProgramError("Valid slug cannot be generated from title", 400);
  }

  let candidate = baseSlug;
  let counter = 2;

  while (true) {
    const existing = await tx.program.findUnique({
      where: { slug: candidate },
      select: { id: true }
    });

    if (!existing || (excludeId && existing.id === excludeId)) {
      return candidate;
    }

    candidate = `${baseSlug}-${counter}`;
    counter++;
  }
}

async function resolveAvailableEventSlug(
  tx: Prisma.TransactionClient,
  desiredSlug: string,
  excludeId?: string
): Promise<string> {
  const baseSlug = normalizeSlug(desiredSlug);
  if (!baseSlug) {
    throw new ProgramError("Valid slug cannot be generated from title", 400);
  }

  let candidate = baseSlug;
  let counter = 2;

  while (true) {
    const existing = await tx.programEvent.findUnique({
      where: { slug: candidate },
      select: { id: true }
    });

    if (!existing || (excludeId && existing.id === excludeId)) {
      return candidate;
    }

    candidate = `${baseSlug}-${counter}`;
    counter++;
  }
}

export async function createProgram(input: ProgramCreateInput) {
  return await prisma.$transaction(async (tx) => {
    const slug = await resolveAvailableProgramSlug(tx, input.slug || input.title);

    let coverImageAssetId: string | null = null;
    if (input.coverImageAssetId && input.coverImageAssetId.trim()) {
      const assetValidation = await validateMediaAsset(tx, input.coverImageAssetId.trim(), MediaAssetType.IMAGE);
      if (!assetValidation.valid) {
        throw new ProgramError(assetValidation.error, 400);
      }
      coverImageAssetId = input.coverImageAssetId.trim();
    }

    const program = await tx.program.create({
      data: {
        title: input.title.trim(),
        slug,
        subtitle: input.subtitle?.trim() || null,
        description: sanitizeHtmlContent(input.description.trim()),
        category: input.category.trim(),
        featured: input.featured ?? false,
        orderIndex: input.orderIndex ?? 0,
        status: (input.status as ContentStatus) || ContentStatus.DRAFT,
        coverImageAssetId
      },
      include: {
        coverImageAsset: {
          select: PUBLIC_MEDIA_SELECT
        }
      }
    });

    if (coverImageAssetId) {
      await syncMediaAssetStatuses(tx, [coverImageAssetId]);
    }

    return program;
  }, { maxWait: 10000, timeout: 25000 });
}

export async function updateProgram(id: string, input: ProgramUpdateInput) {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.program.findUnique({
      where: { id },
      include: { coverImageAsset: true }
    });

    if (!existing) {
      throw new ProgramNotFoundError("Program not found");
    }

    let slug = existing.slug;
    if (input.slug !== undefined || input.title !== undefined) {
      const candidateSource = input.slug?.trim() || input.title?.trim() || existing.slug;
      slug = await resolveAvailableProgramSlug(tx, candidateSource, id);
    }

    let coverImageAssetId = existing.coverImageAssetId;
    const mediaToSync: string[] = [];

    if (input.coverImageAssetId !== undefined) {
      const trimmedCoverId = input.coverImageAssetId?.trim() || null;
      if (trimmedCoverId !== existing.coverImageAssetId) {
        if (trimmedCoverId) {
          const validation = await validateMediaAsset(tx, trimmedCoverId, MediaAssetType.IMAGE);
          if (!validation.valid) {
            throw new ProgramError(validation.error, 400);
          }
          coverImageAssetId = trimmedCoverId;
          mediaToSync.push(trimmedCoverId);
        } else {
          coverImageAssetId = null;
        }

        if (existing.coverImageAssetId) {
          mediaToSync.push(existing.coverImageAssetId);
        }
      }
    }

    if (mediaToSync.length > 0) {
      await lockMediaAssets(tx, mediaToSync);
    }

    const updated = await tx.program.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        slug,
        ...(input.subtitle !== undefined ? { subtitle: input.subtitle?.trim() || null } : {}),
        ...(input.description !== undefined ? { description: sanitizeHtmlContent(input.description.trim()) } : {}),
        ...(input.category !== undefined ? { category: input.category.trim() } : {}),
        ...(input.featured !== undefined ? { featured: input.featured } : {}),
        ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
        ...(input.status !== undefined ? { status: input.status as ContentStatus } : {}),
        coverImageAssetId
      },
      include: {
        coverImageAsset: {
          select: PUBLIC_MEDIA_SELECT
        }
      }
    });

    if (mediaToSync.length > 0) {
      await syncMediaAssetStatuses(tx, mediaToSync);
    }

    return updated;
  }, { maxWait: 10000, timeout: 25000 });
}

export async function deleteProgram(id: string) {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.program.findUnique({
      where: { id }
    });

    if (!existing) {
      throw new ProgramNotFoundError("Program not found");
    }

    const eventCount = await tx.programEvent.count({
      where: { programId: id }
    });

    if (eventCount > 0) {
      throw new ProgramError(
        `Cannot delete program because it contains ${eventCount} associated event(s). Remove or reassign events before deleting.`,
        400
      );
    }

    if (existing.coverImageAssetId) {
      await lockMediaAssets(tx, [existing.coverImageAssetId]);
    }

    await tx.program.delete({
      where: { id }
    });

    if (existing.coverImageAssetId) {
      await syncMediaAssetStatuses(tx, [existing.coverImageAssetId]);
    }

    return { success: true, id, slug: existing.slug };
  }, { maxWait: 10000, timeout: 25000 });
}

export async function getAdminProgramById(id: string) {
  const program = await prisma.program.findUnique({
    where: { id },
    include: {
      coverImageAsset: {
        select: PUBLIC_MEDIA_SELECT
      },
      events: {
        orderBy: { startDateTime: "asc" },
        select: {
          id: true,
          title: true,
          slug: true,
          summary: true,
          format: true,
          startDateTime: true,
          endDateTime: true,
          timezone: true,
          eventStatus: true,
          status: true,
          isCancelled: true
        }
      }
    }
  });

  if (!program) {
    throw new ProgramNotFoundError("Program not found");
  }

  return program;
}

export async function listAdminPrograms(query: ProgramAdminQuery) {
  const { page, limit, search, category, status, featured, sort } = query;
  const skip = (page - 1) * limit;

  const where: Prisma.ProgramWhereInput = {};

  if (search && search.trim()) {
    const term = search.trim();
    where.OR = [
      { title: { contains: term, mode: "insensitive" } },
      { subtitle: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
      { category: { contains: term, mode: "insensitive" } }
    ];
  }

  if (category && category.trim()) {
    where.category = { equals: category.trim(), mode: "insensitive" };
  }

  if (status && status !== "ALL") {
    where.status = status as ContentStatus;
  }

  if (featured !== undefined) {
    where.featured = featured === "true";
  }

  let orderBy: Prisma.ProgramOrderByWithRelationInput = { createdAt: "desc" };
  if (sort === "oldest") {
    orderBy = { createdAt: "asc" };
  } else if (sort === "title") {
    orderBy = { title: "asc" };
  } else if (sort === "order") {
    orderBy = { orderIndex: "asc" };
  }

  const [items, total] = await Promise.all([
    prisma.program.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        coverImageAsset: {
          select: PUBLIC_MEDIA_SELECT
        },
        _count: {
          select: { events: true }
        }
      }
    }),
    prisma.program.count({ where })
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

export async function listPublicPrograms(query: ProgramPublicQuery) {
  const { page, limit, search, category, featured } = query;
  const skip = (page - 1) * limit;

  const where: Prisma.ProgramWhereInput = {
    status: ContentStatus.PUBLISHED
  };

  if (search && search.trim()) {
    const term = search.trim();
    where.OR = [
      { title: { contains: term, mode: "insensitive" } },
      { subtitle: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
      { category: { contains: term, mode: "insensitive" } }
    ];
  }

  if (category && category.trim()) {
    where.category = { equals: category.trim(), mode: "insensitive" };
  }

  if (featured !== undefined) {
    where.featured = featured === "true";
  }

  const [items, total] = await Promise.all([
    prisma.program.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ orderIndex: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        title: true,
        slug: true,
        subtitle: true,
        description: true,
        category: true,
        featured: true,
        orderIndex: true,
        coverImageAsset: {
          select: PUBLIC_MEDIA_SELECT
        },
        _count: {
          select: {
            events: {
              where: {
                status: ContentStatus.PUBLISHED
              }
            }
          }
        }
      }
    }),
    prisma.program.count({ where })
  ]);

  return {
    items: items.map(p => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      subtitle: p.subtitle,
      description: p.description,
      category: p.category,
      featured: p.featured,
      orderIndex: p.orderIndex,
      coverImageAsset: p.coverImageAsset,
      publishedEventCount: p._count.events
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

export async function getPublicProgramBySlug(slug: string) {
  const program = await prisma.program.findFirst({
    where: {
      slug,
      status: ContentStatus.PUBLISHED
    },
    select: {
      id: true,
      title: true,
      slug: true,
      subtitle: true,
      description: true,
      category: true,
      featured: true,
      coverImageAsset: {
        select: PUBLIC_MEDIA_SELECT
      },
      events: {
        where: {
          status: ContentStatus.PUBLISHED
        },
        orderBy: { startDateTime: "asc" },
        select: {
          id: true,
          title: true,
          slug: true,
          summary: true,
          format: true,
          locationName: true,
          locationAddress: true,
          registrationUrl: true,
          startDateTime: true,
          endDateTime: true,
          timezone: true,
          eventStatus: true,
          isCancelled: true
        }
      }
    }
  });

  if (!program) {
    return null;
  }

  const projectedEvents = program.events.map(ev => ({
    ...ev,
    formattedDate: formatEventDate(ev.startDateTime, ev.timezone),
    formattedTime: formatEventTime(ev.startDateTime, ev.timezone),
    formattedDateTime: formatEventDateTime(ev.startDateTime, ev.timezone),
    formattedTimeRange: formatEventTimeRange(ev.startDateTime, ev.endDateTime, ev.timezone)
  }));

  return {
    ...program,
    events: projectedEvents
  };
}

export async function createEvent(input: EventCreateInput) {
  return await prisma.$transaction(async (tx) => {
    let programId: string | null = null;
    if (input.programId && input.programId.trim()) {
      const referencedProgram = await tx.program.findUnique({
        where: { id: input.programId.trim() },
        select: { id: true }
      });
      if (!referencedProgram) {
        throw new ProgramNotFoundError("Referenced program does not exist");
      }
      programId = referencedProgram.id;
    }

    let registrationFormId: string | null = null;
    if (input.registrationFormId && input.registrationFormId.trim()) {
      const referencedForm = await tx.formDefinition.findUnique({
        where: { id: input.registrationFormId.trim() },
        select: { id: true }
      });
      if (!referencedForm) {
        throw new ProgramNotFoundError("Referenced registration form does not exist");
      }
      registrationFormId = referencedForm.id;
    }

    const slug = await resolveAvailableEventSlug(tx, input.slug || input.title);

    const startsAtUtc = parseEventDateTime(input.startDateTime, input.timezone);
    const endsAtUtc = parseEventDateTime(input.endDateTime, input.timezone);

    if (endsAtUtc.getTime() < startsAtUtc.getTime()) {
      throw new ProgramError("End date/time must be greater than or equal to start date/time", 400);
    }

    let regDeadlineUtc: Date | null = null;
    if (input.registrationDeadline) {
      regDeadlineUtc = parseEventDateTime(input.registrationDeadline, input.timezone);
      if (regDeadlineUtc.getTime() > startsAtUtc.getTime()) {
        throw new ProgramError("Registration deadline must be on or before the event start date/time", 400);
      }
    }

    const editorialStatus = (input.status as ContentStatus) || ContentStatus.DRAFT;
    const publishedAt =
      editorialStatus === ContentStatus.PUBLISHED
        ? input.publishedAt ? new Date(input.publishedAt) : new Date()
        : null;

    const event = await tx.programEvent.create({
      data: {
        programId,
        title: input.title.trim(),
        slug,
        summary: input.summary.trim(),
        descriptionJson: input.descriptionJson ? (input.descriptionJson as Prisma.InputJsonValue) : Prisma.DbNull,
        descriptionHtml: input.descriptionHtml?.trim() ? sanitizeHtmlContent(input.descriptionHtml.trim()) : null,
        format: (input.format as EventFormat) || EventFormat.HYBRID,
        locationName: input.locationName?.trim() || null,
        locationAddress: input.locationAddress?.trim() || null,
        virtualMeetingUrl: input.virtualMeetingUrl?.trim() || null,
        isVirtualUrlPrivate: input.isVirtualUrlPrivate ?? true,
        internalNotes: input.internalNotes?.trim() || null,
        registrationFormId,
        registrationUrl: input.registrationUrl?.trim() || null,
        registrationDeadline: regDeadlineUtc,
        startDateTime: startsAtUtc,
        endDateTime: endsAtUtc,
        timezone: input.timezone.trim(),
        capacity: input.capacity ?? null,
        isCancelled: input.isCancelled ?? false,
        eventStatus: (input.eventStatus as EventStatus) || EventStatus.SCHEDULED,
        status: editorialStatus,
        publishedAt
      },
      include: {
        program: {
          select: {
            id: true,
            title: true,
            slug: true,
            status: true
          }
        },
        registrationForm: {
          select: {
            id: true,
            title: true,
            slug: true,
            status: true
          }
        }
      }
    });

    return event;
  }, { maxWait: 10000, timeout: 25000 });
}

export async function updateEvent(id: string, input: EventUpdateInput) {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.programEvent.findUnique({
      where: { id },
      include: { program: true }
    });

    if (!existing) {
      throw new ProgramNotFoundError("Event not found");
    }

    let programId = existing.programId;
    if (input.programId !== undefined) {
      const trimmedProgramId = input.programId?.trim() || null;
      if (trimmedProgramId) {
        const referencedProgram = await tx.program.findUnique({
          where: { id: trimmedProgramId },
          select: { id: true }
        });
        if (!referencedProgram) {
          throw new ProgramNotFoundError("Referenced program does not exist");
        }
        programId = referencedProgram.id;
      } else {
        programId = null;
      }
    }

    let registrationFormId = existing.registrationFormId;
    if (input.registrationFormId !== undefined) {
      const trimmedFormId = input.registrationFormId?.trim() || null;
      if (trimmedFormId) {
        const referencedForm = await tx.formDefinition.findUnique({
          where: { id: trimmedFormId },
          select: { id: true }
        });
        if (!referencedForm) {
          throw new ProgramNotFoundError("Referenced registration form does not exist");
        }
        registrationFormId = referencedForm.id;
      } else {
        registrationFormId = null;
      }
    }

    let slug = existing.slug;
    if (input.slug !== undefined || input.title !== undefined) {
      const candidateSource = input.slug?.trim() || input.title?.trim() || existing.slug;
      slug = await resolveAvailableEventSlug(tx, candidateSource, id);
    }

    const timezone = input.timezone?.trim() || existing.timezone;

    const startsAtUtc = input.startDateTime !== undefined
      ? parseEventDateTime(input.startDateTime, timezone)
      : existing.startDateTime;

    const endsAtUtc = input.endDateTime !== undefined
      ? parseEventDateTime(input.endDateTime, timezone)
      : existing.endDateTime;

    if (endsAtUtc.getTime() < startsAtUtc.getTime()) {
      throw new ProgramError("End date/time must be greater than or equal to start date/time", 400);
    }

    let regDeadlineUtc = existing.registrationDeadline;
    if (input.registrationDeadline !== undefined) {
      if (input.registrationDeadline) {
        regDeadlineUtc = parseEventDateTime(input.registrationDeadline, timezone);
        if (regDeadlineUtc.getTime() > startsAtUtc.getTime()) {
          throw new ProgramError("Registration deadline must be on or before the event start date/time", 400);
        }
      } else {
        regDeadlineUtc = null;
      }
    }

    let status = existing.status;
    let publishedAt = existing.publishedAt;
    if (input.status !== undefined) {
      status = input.status as ContentStatus;
      if (status === ContentStatus.PUBLISHED) {
        publishedAt = input.publishedAt ? new Date(input.publishedAt) : (existing.publishedAt || new Date());
      } else if (status === ContentStatus.DRAFT || status === ContentStatus.ARCHIVED) {
        publishedAt = null;
      }
    }

    const updated = await tx.programEvent.update({
      where: { id },
      data: {
        programId,
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        slug,
        ...(input.summary !== undefined ? { summary: input.summary.trim() } : {}),
        ...(input.descriptionJson !== undefined ? { descriptionJson: input.descriptionJson ? (input.descriptionJson as Prisma.InputJsonValue) : Prisma.DbNull } : {}),
        ...(input.descriptionHtml !== undefined ? { descriptionHtml: input.descriptionHtml?.trim() ? sanitizeHtmlContent(input.descriptionHtml.trim()) : null } : {}),
        ...(input.format !== undefined ? { format: input.format as EventFormat } : {}),
        ...(input.locationName !== undefined ? { locationName: input.locationName?.trim() || null } : {}),
        ...(input.locationAddress !== undefined ? { locationAddress: input.locationAddress?.trim() || null } : {}),
        ...(input.virtualMeetingUrl !== undefined ? { virtualMeetingUrl: input.virtualMeetingUrl?.trim() || null } : {}),
        ...(input.isVirtualUrlPrivate !== undefined ? { isVirtualUrlPrivate: input.isVirtualUrlPrivate } : {}),
        ...(input.internalNotes !== undefined ? { internalNotes: input.internalNotes?.trim() || null } : {}),
        registrationFormId,
        ...(input.registrationUrl !== undefined ? { registrationUrl: input.registrationUrl?.trim() || null } : {}),
        registrationDeadline: regDeadlineUtc,
        startDateTime: startsAtUtc,
        endDateTime: endsAtUtc,
        timezone,
        ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        ...(input.isCancelled !== undefined ? { isCancelled: input.isCancelled } : {}),
        ...(input.eventStatus !== undefined ? { eventStatus: input.eventStatus as EventStatus } : {}),
        status,
        publishedAt
      },
      include: {
        program: {
          select: {
            id: true,
            title: true,
            slug: true,
            status: true
          }
        },
        registrationForm: {
          select: {
            id: true,
            title: true,
            slug: true,
            status: true
          }
        }
      }
    });

    return updated;
  }, { maxWait: 10000, timeout: 25000 });
}

export async function deleteEvent(id: string) {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.programEvent.findUnique({
      where: { id },
      include: {
        program: {
          select: { slug: true }
        }
      }
    });

    if (!existing) {
      throw new ProgramNotFoundError("Event not found");
    }

    if (existing.status === ContentStatus.PUBLISHED) {
      throw new ProgramError(
        "Published events cannot be deleted. Archive or unpublish the event before deleting.",
        400
      );
    }

    await tx.programEvent.delete({
      where: { id }
    });

    return {
      success: true,
      id,
      slug: existing.slug,
      programSlug: existing.program?.slug || null
    };
  }, { maxWait: 10000, timeout: 25000 });
}

export async function getAdminEventById(id: string) {
  const event = await prisma.programEvent.findUnique({
    where: { id },
    include: {
      program: {
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          coverImageAsset: {
            select: PUBLIC_MEDIA_SELECT
          }
        }
      },
      registrationForm: {
        select: {
          id: true,
          title: true,
          slug: true,
          status: true
        }
      }
    }
  });

  if (!event) {
    throw new ProgramNotFoundError("Event not found");
  }

  return {
    ...event,
    formattedDate: formatEventDate(event.startDateTime, event.timezone),
    formattedTime: formatEventTime(event.startDateTime, event.timezone),
    formattedDateTime: formatEventDateTime(event.startDateTime, event.timezone),
    formattedTimeRange: formatEventTimeRange(event.startDateTime, event.endDateTime, event.timezone)
  };
}

export async function listAdminEvents(query: EventAdminQuery) {
  const { page, limit, search, programId, format, eventStatus, status, from, to, sort } = query;
  const skip = (page - 1) * limit;

  const where: Prisma.ProgramEventWhereInput = {};

  if (search && search.trim()) {
    const term = search.trim();
    where.OR = [
      { title: { contains: term, mode: "insensitive" } },
      { summary: { contains: term, mode: "insensitive" } },
      { locationName: { contains: term, mode: "insensitive" } },
      { locationAddress: { contains: term, mode: "insensitive" } }
    ];
  }

  if (programId && programId.trim()) {
    if (programId.trim() === "standalone") {
      where.programId = null;
    } else {
      where.programId = programId.trim();
    }
  }

  if (format && format !== "ALL") {
    where.format = format as EventFormat;
  }

  if (eventStatus && eventStatus !== "ALL") {
    where.eventStatus = eventStatus as EventStatus;
  }

  if (status && status !== "ALL") {
    where.status = status as ContentStatus;
  }

  if (from) {
    where.startDateTime = { ...(where.startDateTime as Prisma.DateTimeFilter || {}), gte: new Date(from) };
  }

  if (to) {
    where.endDateTime = { ...(where.endDateTime as Prisma.DateTimeFilter || {}), lte: new Date(to) };
  }

  let orderBy: Prisma.ProgramEventOrderByWithRelationInput = { startDateTime: "asc" };
  if (sort === "past") {
    orderBy = { startDateTime: "desc" };
  } else if (sort === "newest") {
    orderBy = { createdAt: "desc" };
  } else if (sort === "oldest") {
    orderBy = { createdAt: "asc" };
  } else if (sort === "title") {
    orderBy = { title: "asc" };
  }

  const [items, total] = await Promise.all([
    prisma.programEvent.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        program: {
          select: {
            id: true,
            title: true,
            slug: true,
            status: true
          }
        }
      }
    }),
    prisma.programEvent.count({ where })
  ]);

  const projectedItems = items.map(ev => ({
    ...ev,
    formattedDate: formatEventDate(ev.startDateTime, ev.timezone),
    formattedTime: formatEventTime(ev.startDateTime, ev.timezone),
    formattedDateTime: formatEventDateTime(ev.startDateTime, ev.timezone),
    formattedTimeRange: formatEventTimeRange(ev.startDateTime, ev.endDateTime, ev.timezone)
  }));

  return {
    items: projectedItems,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

export async function listPublicEvents(query: EventPublicQuery) {
  const { page, limit, search, programSlug, programId, format, eventStatus, upcoming, past, from, to } = query;
  const skip = (page - 1) * limit;

  const now = new Date();

  const where: Prisma.ProgramEventWhereInput = {
    status: ContentStatus.PUBLISHED,
    OR: [
      { programId: null },
      {
        program: {
          status: ContentStatus.PUBLISHED
        }
      }
    ]
  };

  if (search && search.trim()) {
    const term = search.trim();
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      {
        OR: [
          { title: { contains: term, mode: "insensitive" } },
          { summary: { contains: term, mode: "insensitive" } },
          { locationName: { contains: term, mode: "insensitive" } }
        ]
      }
    ];
  }

  if (programSlug && programSlug.trim()) {
    where.program = {
      slug: programSlug.trim(),
      status: ContentStatus.PUBLISHED
    };
  } else if (programId && programId.trim()) {
    if (programId.trim() === "standalone") {
      where.programId = null;
    } else {
      where.programId = programId.trim();
      where.program = {
        status: ContentStatus.PUBLISHED
      };
    }
  }

  if (format && format !== "ALL") {
    where.format = format as EventFormat;
  }

  if (eventStatus && eventStatus !== "ALL") {
    where.eventStatus = eventStatus as EventStatus;
  }

  if (upcoming === "true") {
    where.endDateTime = { ...(where.endDateTime as Prisma.DateTimeFilter || {}), gte: now };
  } else if (past === "true") {
    where.endDateTime = { ...(where.endDateTime as Prisma.DateTimeFilter || {}), lt: now };
  }

  if (from) {
    where.startDateTime = { ...(where.startDateTime as Prisma.DateTimeFilter || {}), gte: new Date(from) };
  }

  if (to) {
    where.endDateTime = { ...(where.endDateTime as Prisma.DateTimeFilter || {}), lte: new Date(to) };
  }

  const orderBy: Prisma.ProgramEventOrderByWithRelationInput = past === "true"
    ? { startDateTime: "desc" }
    : { startDateTime: "asc" };

  const [items, total] = await Promise.all([
    prisma.programEvent.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      select: {
        id: true,
        programId: true,
        title: true,
        slug: true,
        summary: true,
        descriptionHtml: true,
        format: true,
        locationName: true,
        locationAddress: true,
        virtualMeetingUrl: true,
        isVirtualUrlPrivate: true,
        registrationFormId: true,
        registrationForm: {
          select: {
            id: true,
            title: true,
            slug: true,
            status: true,
            closesAt: true,
            maxSubmissions: true
          }
        },
        _count: {
          select: {
            submissions: {
              where: {
                status: {
                  in: [FormSubmissionStatus.NEW, FormSubmissionStatus.REVIEWED, FormSubmissionStatus.CONFIRMED]
                }
              }
            }
          }
        },
        registrationUrl: true,
        registrationDeadline: true,
        startDateTime: true,
        endDateTime: true,
        timezone: true,
        capacity: true,
        isCancelled: true,
        eventStatus: true,
        program: {
          select: {
            id: true,
            title: true,
            slug: true,
            category: true,
            coverImageAsset: {
              select: PUBLIC_MEDIA_SELECT
            }
          }
        }
      }
    }),
    prisma.programEvent.count({ where })
  ]);

  const projectedItems = items.map(ev => ({
    id: ev.id,
    programId: ev.programId,
    title: ev.title,
    slug: ev.slug,
    summary: ev.summary,
    descriptionHtml: ev.descriptionHtml,
    format: ev.format,
    locationName: ev.locationName,
    locationAddress: ev.locationAddress,
    virtualMeetingUrl: ev.isVirtualUrlPrivate ? null : ev.virtualMeetingUrl,
    registrationFormId: ev.registrationFormId,
    registrationForm: ev.registrationForm && ev.registrationForm.status === ContentStatus.PUBLISHED
      ? {
          id: ev.registrationForm.id,
          title: ev.registrationForm.title,
          slug: ev.registrationForm.slug,
          closesAt: ev.registrationForm.closesAt,
          maxSubmissions: ev.registrationForm.maxSubmissions
        }
      : null,
    activeRegistrations: ev._count.submissions,
    registrationUrl: ev.registrationUrl,
    registrationDeadline: ev.registrationDeadline,
    startDateTime: ev.startDateTime,
    endDateTime: ev.endDateTime,
    timezone: ev.timezone,
    capacity: ev.capacity,
    isCancelled: ev.isCancelled,
    eventStatus: ev.eventStatus,
    program: ev.program,
    formattedDate: formatEventDate(ev.startDateTime, ev.timezone),
    formattedTime: formatEventTime(ev.startDateTime, ev.timezone),
    formattedDateTime: formatEventDateTime(ev.startDateTime, ev.timezone),
    formattedTimeRange: formatEventTimeRange(ev.startDateTime, ev.endDateTime, ev.timezone)
  }));

  return {
    items: projectedItems,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

export async function getPublicEventBySlug(slug: string) {
  const event = await prisma.programEvent.findFirst({
    where: {
      slug,
      status: ContentStatus.PUBLISHED,
      OR: [
        { programId: null },
        {
          program: {
            status: ContentStatus.PUBLISHED
          }
        }
      ]
    },
    select: {
      id: true,
      programId: true,
      title: true,
      slug: true,
      summary: true,
      descriptionHtml: true,
      format: true,
      locationName: true,
      locationAddress: true,
      virtualMeetingUrl: true,
      isVirtualUrlPrivate: true,
      registrationFormId: true,
      registrationForm: {
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          closesAt: true,
          maxSubmissions: true
        }
      },
      _count: {
        select: {
          submissions: {
            where: {
              status: {
                in: [FormSubmissionStatus.NEW, FormSubmissionStatus.REVIEWED, FormSubmissionStatus.CONFIRMED]
              }
            }
          }
        }
      },
      registrationUrl: true,
      registrationDeadline: true,
      startDateTime: true,
      endDateTime: true,
      timezone: true,
      capacity: true,
      isCancelled: true,
      eventStatus: true,
      program: {
        select: {
          id: true,
          title: true,
          slug: true,
          category: true,
          coverImageAsset: {
            select: PUBLIC_MEDIA_SELECT
          }
        }
      }
    }
  });

  if (!event) {
    return null;
  }

  return {
    id: event.id,
    programId: event.programId,
    title: event.title,
    slug: event.slug,
    summary: event.summary,
    descriptionHtml: event.descriptionHtml,
    format: event.format,
    locationName: event.locationName,
    locationAddress: event.locationAddress,
    virtualMeetingUrl: event.isVirtualUrlPrivate ? null : event.virtualMeetingUrl,
    registrationFormId: event.registrationFormId,
    registrationForm: event.registrationForm && event.registrationForm.status === ContentStatus.PUBLISHED
      ? {
          id: event.registrationForm.id,
          title: event.registrationForm.title,
          slug: event.registrationForm.slug,
          closesAt: event.registrationForm.closesAt,
          maxSubmissions: event.registrationForm.maxSubmissions
        }
      : null,
    activeRegistrations: event._count.submissions,
    registrationUrl: event.registrationUrl,
    registrationDeadline: event.registrationDeadline,
    startDateTime: event.startDateTime,
    endDateTime: event.endDateTime,
    timezone: event.timezone,
    capacity: event.capacity,
    isCancelled: event.isCancelled,
    eventStatus: event.eventStatus,
    program: event.program,
    formattedDate: formatEventDate(event.startDateTime, event.timezone),
    formattedTime: formatEventTime(event.startDateTime, event.timezone),
    formattedDateTime: formatEventDateTime(event.startDateTime, event.timezone),
    formattedTimeRange: formatEventTimeRange(event.startDateTime, event.endDateTime, event.timezone)
  };
}
