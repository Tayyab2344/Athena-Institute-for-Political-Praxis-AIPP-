import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  SiteContentCreateInput,
  SiteContentUpdateDraftInput,
  SiteContentPublishInput,
  SiteContentRestoreInput,
  SiteContentAdminQuery
} from "@/lib/validations/siteContent";

export class SiteContentError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "SiteContentError";
    this.status = status;
  }
}

export class SiteContentNotFoundError extends SiteContentError {
  constructor(message = "Site content section not found") {
    super(message, 404);
    this.name = "SiteContentNotFoundError";
  }
}

export class SiteContentConflictError extends SiteContentError {
  constructor(message = "Site content key already exists") {
    super(message, 409);
    this.name = "SiteContentConflictError";
  }
}

export class SiteContentConcurrencyError extends SiteContentError {
  constructor(message = "Conflict detected: This content section was modified by another editor. Please reload.") {
    super(message, 409);
    this.name = "SiteContentConcurrencyError";
  }
}

export function revalidateContentPaths(key: string, group: string) {
  try {
    revalidatePath("/admin/content");
    const lowerKey = key.toLowerCase();
    const lowerGroup = group.toLowerCase();

    if (lowerGroup === "about" || lowerKey.startsWith("about.")) {
      revalidatePath("/about");
    }
    if (lowerGroup === "home" || lowerKey.startsWith("home.")) {
      revalidatePath("/");
    }
    if (lowerGroup === "contact" || lowerKey.startsWith("contact.")) {
      revalidatePath("/contact");
    }
    if (lowerGroup === "what-we-offer" || lowerKey.startsWith("what-we-offer.")) {
      revalidatePath("/what-we-offer");
    }
  } catch {}
}

export async function listAdminSiteContent(query: SiteContentAdminQuery) {
  const { page, limit, group, status, search } = query;
  const skip = (page - 1) * limit;

  const where: Prisma.SiteContentWhereInput = {};

  if (group && group.trim() && group.trim() !== "ALL") {
    where.group = { equals: group.trim(), mode: "insensitive" };
  }

  if (status === "PUBLISHED") {
    where.publishedVersion = { gt: 0 };
  } else if (status === "DRAFT") {
    where.publishedVersion = 0;
  }

  if (search && search.trim()) {
    const term = search.trim();
    where.OR = [
      { key: { contains: term, mode: "insensitive" } },
      { group: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } }
    ];
  }

  const [items, total] = await Promise.all([
    prisma.siteContent.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ group: "asc" }, { key: "asc" }],
      include: {
        publishedBy: {
          select: { id: true, name: true, email: true }
        },
        draftUpdatedBy: {
          select: { id: true, name: true, email: true }
        },
        _count: {
          select: { history: true }
        }
      }
    }),
    prisma.siteContent.count({ where })
  ]);

  return {
    items: items.map((item) => ({
      id: item.id,
      key: item.key,
      group: item.group,
      description: item.description,
      publishedVersion: item.publishedVersion,
      publishedAt: item.publishedAt,
      publishedBy: item.publishedBy,
      draftVersion: item.draftVersion,
      draftUpdatedAt: item.draftUpdatedAt,
      draftUpdatedBy: item.draftUpdatedBy,
      lockVersion: item.lockVersion,
      isPublished: item.publishedVersion > 0,
      hasUnpublishedChanges:
        item.publishedVersion === 0 ||
        JSON.stringify(item.publishedJson) !== JSON.stringify(item.draftJson),
      revisionCount: item._count.history
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

export async function getAdminSiteContentById(id: string) {
  const item = await prisma.siteContent.findUnique({
    where: { id },
    include: {
      publishedBy: {
        select: { id: true, name: true, email: true }
      },
      draftUpdatedBy: {
        select: { id: true, name: true, email: true }
      },
      history: {
        orderBy: { publishedVersion: "desc" },
        include: {
          publishedBy: {
            select: { id: true, name: true, email: true }
          }
        }
      }
    }
  });

  if (!item) {
    throw new SiteContentNotFoundError();
  }

  return item;
}

export async function createSiteContent(input: SiteContentCreateInput, adminUserId: string) {
  const existing = await prisma.siteContent.findUnique({
    where: { key: input.key }
  });

  if (existing) {
    throw new SiteContentConflictError(`Content section with key "${input.key}" already exists`);
  }

  const created = await prisma.siteContent.create({
    data: {
      key: input.key,
      group: input.group,
      description: input.description || null,
      draftJson: input.draftJson as Prisma.InputJsonValue,
      draftVersion: 1,
      draftUpdatedById: adminUserId,
      lockVersion: 1
    }
  });

  revalidateContentPaths(created.key, created.group);
  return created;
}

export async function updateSiteContentDraft(
  id: string,
  input: SiteContentUpdateDraftInput,
  adminUserId: string
) {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.siteContent.findUnique({
      where: { id }
    });

    if (!existing) {
      throw new SiteContentNotFoundError();
    }

    if (existing.lockVersion !== input.expectedLockVersion) {
      throw new SiteContentConcurrencyError();
    }

    const updated = await tx.siteContent.update({
      where: { id },
      data: {
        description: input.description !== undefined ? input.description : existing.description,
        draftJson: input.draftJson as Prisma.InputJsonValue,
        draftVersion: existing.draftVersion + 1,
        draftUpdatedAt: new Date(),
        draftUpdatedById: adminUserId,
        lockVersion: { increment: 1 }
      }
    });

    return updated;
  }, { maxWait: 10000, timeout: 25000 });
}

export async function publishSiteContent(
  id: string,
  input: SiteContentPublishInput,
  adminUserId: string
) {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.siteContent.findUnique({
      where: { id }
    });

    if (!existing) {
      throw new SiteContentNotFoundError();
    }

    if (existing.lockVersion !== input.expectedLockVersion) {
      throw new SiteContentConcurrencyError();
    }

    const lastHistory = await tx.siteContentHistory.findFirst({
      where: { siteContentId: existing.id },
      orderBy: { publishedVersion: "desc" },
      select: { publishedVersion: true }
    });
    const nextPublishedVersion = Math.max(existing.publishedVersion, lastHistory?.publishedVersion || 0) + 1;
    const now = new Date();

    await tx.siteContentHistory.create({
      data: {
        siteContentId: existing.id,
        publishedVersion: nextPublishedVersion,
        contentJson: existing.draftJson as Prisma.InputJsonValue,
        changeSummary: input.changeSummary?.trim() || null,
        publishedById: adminUserId,
        publishedAt: now
      }
    });

    const updated = await tx.siteContent.update({
      where: { id },
      data: {
        publishedVersion: nextPublishedVersion,
        publishedJson: existing.draftJson as Prisma.InputJsonValue,
        publishedAt: now,
        publishedById: adminUserId,
        lockVersion: { increment: 1 }
      }
    });

    return updated;
  }, { maxWait: 10000, timeout: 25000 });

  revalidateContentPaths(result.key, result.group);
  return result;
}

export async function unpublishSiteContent(
  id: string,
  expectedLockVersion: number
) {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.siteContent.findUnique({
      where: { id }
    });

    if (!existing) {
      throw new SiteContentNotFoundError();
    }

    if (existing.lockVersion !== expectedLockVersion) {
      throw new SiteContentConcurrencyError();
    }

    const updated = await tx.siteContent.update({
      where: { id },
      data: {
        publishedVersion: 0,
        publishedJson: Prisma.DbNull,
        publishedAt: null,
        publishedById: null,
        lockVersion: { increment: 1 }
      }
    });

    return updated;
  }, { maxWait: 10000, timeout: 25000 });

  revalidateContentPaths(result.key, result.group);
  return result;
}

export async function restoreSiteContentVersion(
  id: string,
  input: SiteContentRestoreInput,
  adminUserId: string
) {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.siteContent.findUnique({
      where: { id }
    });

    if (!existing) {
      throw new SiteContentNotFoundError();
    }

    if (existing.lockVersion !== input.expectedLockVersion) {
      throw new SiteContentConcurrencyError();
    }

    const historyRow = await tx.siteContentHistory.findUnique({
      where: {
        siteContentId_publishedVersion: {
          siteContentId: existing.id,
          publishedVersion: input.targetVersion
        }
      }
    });

    if (!historyRow) {
      throw new SiteContentNotFoundError(`Historical revision ${input.targetVersion} not found for this section`);
    }

    const lastHistory = await tx.siteContentHistory.findFirst({
      where: { siteContentId: existing.id },
      orderBy: { publishedVersion: "desc" },
      select: { publishedVersion: true }
    });
    const nextPublishedVersion = Math.max(existing.publishedVersion, lastHistory?.publishedVersion || 0) + 1;
    const now = new Date();
    const summary = input.changeSummary?.trim() || `Restored from version ${input.targetVersion}`;

    await tx.siteContentHistory.create({
      data: {
        siteContentId: existing.id,
        publishedVersion: nextPublishedVersion,
        contentJson: historyRow.contentJson as Prisma.InputJsonValue,
        changeSummary: summary,
        restoredFromVersion: input.targetVersion,
        publishedById: adminUserId,
        publishedAt: now
      }
    });

    const updated = await tx.siteContent.update({
      where: { id },
      data: {
        publishedVersion: nextPublishedVersion,
        publishedJson: historyRow.contentJson as Prisma.InputJsonValue,
        draftJson: historyRow.contentJson as Prisma.InputJsonValue,
        draftVersion: existing.draftVersion + 1,
        draftUpdatedAt: now,
        draftUpdatedById: adminUserId,
        publishedAt: now,
        publishedById: adminUserId,
        lockVersion: { increment: 1 }
      }
    });

    return updated;
  }, { maxWait: 10000, timeout: 25000 });

  revalidateContentPaths(result.key, result.group);
  return result;
}

export async function deleteSiteContent(id: string) {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.siteContent.findUnique({
      where: { id },
      include: {
        _count: { select: { history: true } }
      }
    });

    if (!existing) {
      throw new SiteContentNotFoundError();
    }

    if (existing.publishedVersion > 0 || existing._count.history > 0) {
      throw new SiteContentError(
        "Cannot permanently delete content that has published revisions or history. Unpublish it instead.",
        400
      );
    }

    const deleted = await tx.siteContent.delete({
      where: { id }
    });

    return deleted;
  }, { maxWait: 10000, timeout: 25000 });
}

export async function getPublicSiteContent<T = Record<string, unknown>>(key: string): Promise<T | null> {
  try {
    const item = await prisma.siteContent.findUnique({
      where: { key },
      select: {
        publishedVersion: true,
        publishedJson: true
      }
    });

    if (!item || item.publishedVersion <= 0 || !item.publishedJson) {
      return null;
    }

    return item.publishedJson as T;
  } catch (err) {
    console.error(`[siteContent] Unable to load public content for "${key}":`, err);
    return null;
  }
}

export async function getSiteContentPreview<T = Record<string, unknown>>(key: string): Promise<T | null> {
  const item = await prisma.siteContent.findUnique({
    where: { key },
    select: {
      draftJson: true
    }
  });

  if (!item || !item.draftJson) {
    return null;
  }

  return item.draftJson as T;
}
