import { Prisma, ContentStatus, PerspectiveType, MediaAssetType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeSlug } from "@/lib/media/slug";
import { lockMediaAssets, syncMediaAssetStatuses, validateMediaAsset } from "@/lib/media/assetRef";
import {
  PerspectiveCreateInput,
  PerspectiveUpdateInput,
  PerspectiveAdminQuery,
  PerspectivePublicQuery
} from "@/lib/validations/perspective";
import {
  renderProseMirrorToHtml,
  extractTextFromProseMirror,
  calculateReadingTime,
  sanitizeHtmlContent
} from "@/lib/perspectives/content";

export class PerspectiveError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "PerspectiveError";
    this.status = status;
  }
}

export class PerspectiveNotFoundError extends PerspectiveError {
  constructor(message = "Perspective not found") {
    super(message, 404);
    this.name = "PerspectiveNotFoundError";
  }
}

export class PerspectiveConflictError extends PerspectiveError {
  constructor(message = "Slug is already in use") {
    super(message, 409);
    this.name = "PerspectiveConflictError";
  }
}

const PUBLIC_AUTHOR_SELECT = {
  id: true,
  name: true,
  slug: true,
  biography: true,
  affiliation: true,
  position: true,
  photoUrl: true
} as const;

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

const ADMIN_PERSPECTIVE_INCLUDE = {
  author: true,
  coverImageAsset: true,
  ogImageAsset: true,
  tags: {
    include: {
      tag: true
    }
  }
} as const;

async function resolveAvailableSlug(
  tx: Prisma.TransactionClient,
  desiredSlug: string,
  excludeId?: string
): Promise<string> {
  const baseSlug = normalizeSlug(desiredSlug);
  if (!baseSlug) {
    throw new PerspectiveError("Valid slug cannot be generated from title", 400);
  }

  let candidate = baseSlug;
  let counter = 2;

  while (true) {
    const existing = await tx.perspective.findUnique({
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

async function resolveTagIds(
  tx: Prisma.TransactionClient,
  tagNames?: string[],
  tagIds?: string[]
): Promise<string[]> {
  const resultIds = new Set<string>();

  if (Array.isArray(tagIds)) {
    for (const id of tagIds) {
      if (typeof id === "string" && id.trim()) {
        resultIds.add(id.trim());
      }
    }
  }

  if (Array.isArray(tagNames)) {
    for (const rawName of tagNames) {
      const name = rawName.trim();
      if (!name) continue;
      const slug = normalizeSlug(name);
      if (!slug) continue;

      const tag = await tx.tag.upsert({
        where: { slug },
        create: { name, slug },
        update: {}
      });
      resultIds.add(tag.id);
    }
  }

  return Array.from(resultIds);
}

export async function createPerspective(data: PerspectiveCreateInput) {
  return await prisma.$transaction(async (tx) => {
    let finalSlug: string;

    if (data.slug && data.slug.trim()) {
      const normalized = normalizeSlug(data.slug);
      const existing = await tx.perspective.findUnique({
        where: { slug: normalized },
        select: { id: true }
      });
      if (existing) {
        throw new PerspectiveConflictError(`Slug "${normalized}" is already in use.`);
      }
      finalSlug = normalized;
    } else {
      finalSlug = await resolveAvailableSlug(tx, data.title);
    }

    let authorIdToConnect: string | null = null;
    if (data.authorId && data.authorId.trim()) {
      const author = await tx.author.findUnique({
        where: { id: data.authorId.trim() },
        select: { id: true }
      });
      if (!author) {
        throw new PerspectiveError(`Author with ID "${data.authorId}" not found.`, 400);
      }
      authorIdToConnect = author.id;
    }

    const assetsToLock: string[] = [];
    if (data.coverImageAssetId && data.coverImageAssetId.trim()) {
      assetsToLock.push(data.coverImageAssetId.trim());
    }
    if (data.ogImageAssetId && data.ogImageAssetId.trim()) {
      assetsToLock.push(data.ogImageAssetId.trim());
    }
    await lockMediaAssets(tx, assetsToLock);

    if (data.coverImageAssetId && data.coverImageAssetId.trim()) {
      const res = await validateMediaAsset(tx, data.coverImageAssetId.trim(), MediaAssetType.IMAGE);
      if (!res.valid) {
        throw new PerspectiveError(`Cover image invalid: ${res.error}`, 400);
      }
    }

    if (data.ogImageAssetId && data.ogImageAssetId.trim()) {
      const res = await validateMediaAsset(tx, data.ogImageAssetId.trim(), MediaAssetType.IMAGE);
      if (!res.valid) {
        throw new PerspectiveError(`OG image invalid: ${res.error}`, 400);
      }
    }

    let finalHtml = data.contentHtml ? sanitizeHtmlContent(data.contentHtml) : "";
    if (!finalHtml && data.contentJson) {
      finalHtml = sanitizeHtmlContent(renderProseMirrorToHtml(data.contentJson));
    }

    let readingTime = data.readingTimeMinutes;
    if (!readingTime || readingTime <= 0) {
      const plainText = extractTextFromProseMirror(data.contentJson) || data.excerpt || "";
      readingTime = calculateReadingTime(plainText);
    }

    const status = (data.status as ContentStatus) || ContentStatus.DRAFT;
    let publishedAt: Date | null = null;
    if (status === ContentStatus.PUBLISHED) {
      publishedAt = data.publishedAt ? new Date(data.publishedAt) : new Date();
    } else if (data.publishedAt) {
      publishedAt = new Date(data.publishedAt);
    }

    const scheduledAt = data.scheduledAt ? new Date(data.scheduledAt) : null;
    const tagIds = await resolveTagIds(tx, data.tagNames, data.tagIds);

    const created = await tx.perspective.create({
      data: {
        title: data.title.trim(),
        slug: finalSlug,
        type: (data.type as PerspectiveType) || PerspectiveType.COMMENTARY,
        excerpt: data.excerpt.trim(),
        contentJson: data.contentJson as Prisma.InputJsonValue,
        contentHtml: finalHtml,
        readingTimeMinutes: Math.max(1, readingTime),
        featured: Boolean(data.featured),
        status,
        publishedAt,
        scheduledAt,
        seoTitle: data.seoTitle ? data.seoTitle.trim() : null,
        seoDescription: data.seoDescription ? data.seoDescription.trim() : null,
        canonicalUrl: data.canonicalUrl ? data.canonicalUrl.trim() : null,
        institutionalByline: data.institutionalByline ? data.institutionalByline.trim() : null,
        authorId: authorIdToConnect,
        coverImageAssetId: data.coverImageAssetId?.trim() || null,
        ogImageAssetId: data.ogImageAssetId?.trim() || null,
        tags: tagIds.length > 0 ? {
          create: tagIds.map((tagId) => ({ tagId }))
        } : undefined
      },
      include: ADMIN_PERSPECTIVE_INCLUDE
    });

    await syncMediaAssetStatuses(tx, assetsToLock);

    return created;
  }, { maxWait: 15000, timeout: 30000 });
}

export async function updatePerspective(id: string, data: PerspectiveUpdateInput) {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.perspective.findUnique({
      where: { id },
      include: {
        tags: true
      }
    });

    if (!existing) {
      throw new PerspectiveNotFoundError(`Perspective with ID "${id}" not found.`);
    }

    let finalSlug: string | undefined = undefined;
    if (data.slug !== undefined) {
      const normalized = normalizeSlug(data.slug || "");
      if (normalized && normalized !== existing.slug) {
        const conflict = await tx.perspective.findUnique({
          where: { slug: normalized },
          select: { id: true }
        });
        if (conflict && conflict.id !== id) {
          throw new PerspectiveConflictError(`Slug "${normalized}" is already in use.`);
        }
        finalSlug = normalized;
      }
    }

    let authorIdToSet: string | null | undefined = undefined;
    if (data.authorId !== undefined) {
      if (!data.authorId || !data.authorId.trim()) {
        authorIdToSet = null;
      } else {
        const author = await tx.author.findUnique({
          where: { id: data.authorId.trim() },
          select: { id: true }
        });
        if (!author) {
          throw new PerspectiveError(`Author with ID "${data.authorId}" not found.`, 400);
        }
        authorIdToSet = author.id;
      }
    }

    const assetsToLock: string[] = [];
    if (existing.coverImageAssetId) assetsToLock.push(existing.coverImageAssetId);
    if (existing.ogImageAssetId) assetsToLock.push(existing.ogImageAssetId);
    if (data.coverImageAssetId && data.coverImageAssetId.trim()) {
      assetsToLock.push(data.coverImageAssetId.trim());
    }
    if (data.ogImageAssetId && data.ogImageAssetId.trim()) {
      assetsToLock.push(data.ogImageAssetId.trim());
    }

    await lockMediaAssets(tx, assetsToLock);

    if (data.coverImageAssetId !== undefined && data.coverImageAssetId && data.coverImageAssetId.trim()) {
      const res = await validateMediaAsset(tx, data.coverImageAssetId.trim(), MediaAssetType.IMAGE);
      if (!res.valid) {
        throw new PerspectiveError(`Cover image invalid: ${res.error}`, 400);
      }
    }

    if (data.ogImageAssetId !== undefined && data.ogImageAssetId && data.ogImageAssetId.trim()) {
      const res = await validateMediaAsset(tx, data.ogImageAssetId.trim(), MediaAssetType.IMAGE);
      if (!res.valid) {
        throw new PerspectiveError(`OG image invalid: ${res.error}`, 400);
      }
    }

    let finalHtml: string | undefined = undefined;
    if (data.contentHtml !== undefined) {
      finalHtml = data.contentHtml ? sanitizeHtmlContent(data.contentHtml) : "";
    } else if (data.contentJson !== undefined) {
      finalHtml = sanitizeHtmlContent(renderProseMirrorToHtml(data.contentJson));
    }

    let readingTime: number | undefined = undefined;
    if (data.readingTimeMinutes !== undefined) {
      readingTime = data.readingTimeMinutes && data.readingTimeMinutes > 0 ? data.readingTimeMinutes : 1;
    } else if (data.contentJson !== undefined) {
      const plainText = extractTextFromProseMirror(data.contentJson) || data.excerpt || existing.excerpt;
      readingTime = calculateReadingTime(plainText);
    }

    const newStatus = (data.status as ContentStatus) || existing.status;
    let publishedAt: Date | null | undefined = undefined;

    if (data.publishedAt !== undefined) {
      publishedAt = data.publishedAt ? new Date(data.publishedAt) : null;
    } else if (newStatus === ContentStatus.PUBLISHED && !existing.publishedAt) {
      publishedAt = new Date();
    }

    let scheduledAt: Date | null | undefined = undefined;
    if (data.scheduledAt !== undefined) {
      scheduledAt = data.scheduledAt ? new Date(data.scheduledAt) : null;
    }

    if (data.tagNames !== undefined || data.tagIds !== undefined) {
      await tx.perspectiveTag.deleteMany({
        where: { perspectiveId: id }
      });
      const newTagIds = await resolveTagIds(tx, data.tagNames, data.tagIds);
      if (newTagIds.length > 0) {
        await tx.perspectiveTag.createMany({
          data: newTagIds.map((tagId) => ({
            perspectiveId: id,
            tagId
          }))
        });
      }
    }

    const updateData: Prisma.PerspectiveUpdateInput = {};

    if (data.title !== undefined) updateData.title = data.title.trim();
    if (finalSlug !== undefined) updateData.slug = finalSlug;
    if (data.type !== undefined) updateData.type = data.type as PerspectiveType;
    if (data.excerpt !== undefined) updateData.excerpt = data.excerpt.trim();
    if (data.contentJson !== undefined) updateData.contentJson = data.contentJson as Prisma.InputJsonValue;
    if (finalHtml !== undefined) updateData.contentHtml = finalHtml;
    if (readingTime !== undefined) updateData.readingTimeMinutes = Math.max(1, readingTime);
    if (data.featured !== undefined) updateData.featured = Boolean(data.featured);
    if (data.status !== undefined) updateData.status = newStatus;
    if (publishedAt !== undefined) updateData.publishedAt = publishedAt;
    if (scheduledAt !== undefined) updateData.scheduledAt = scheduledAt;
    if (data.seoTitle !== undefined) updateData.seoTitle = data.seoTitle ? data.seoTitle.trim() : null;
    if (data.seoDescription !== undefined) updateData.seoDescription = data.seoDescription ? data.seoDescription.trim() : null;
    if (data.canonicalUrl !== undefined) updateData.canonicalUrl = data.canonicalUrl ? data.canonicalUrl.trim() : null;
    if (data.institutionalByline !== undefined) updateData.institutionalByline = data.institutionalByline ? data.institutionalByline.trim() : null;
    if (authorIdToSet !== undefined) updateData.author = authorIdToSet ? { connect: { id: authorIdToSet } } : { disconnect: true };
    if (data.coverImageAssetId !== undefined) {
      const cId = data.coverImageAssetId?.trim();
      updateData.coverImageAsset = cId ? { connect: { id: cId } } : { disconnect: true };
    }
    if (data.ogImageAssetId !== undefined) {
      const oId = data.ogImageAssetId?.trim();
      updateData.ogImageAsset = oId ? { connect: { id: oId } } : { disconnect: true };
    }

    const updated = await tx.perspective.update({
      where: { id },
      data: updateData,
      include: ADMIN_PERSPECTIVE_INCLUDE
    });

    await syncMediaAssetStatuses(tx, assetsToLock);

    return updated;
  }, { maxWait: 15000, timeout: 30000 });
}

export async function deletePerspective(id: string) {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.perspective.findUnique({
      where: { id },
      select: {
        id: true,
        coverImageAssetId: true,
        ogImageAssetId: true
      }
    });

    if (!existing) {
      throw new PerspectiveNotFoundError(`Perspective with ID "${id}" not found.`);
    }

    const assetsToLock: string[] = [];
    if (existing.coverImageAssetId) assetsToLock.push(existing.coverImageAssetId);
    if (existing.ogImageAssetId) assetsToLock.push(existing.ogImageAssetId);

    await lockMediaAssets(tx, assetsToLock);

    await tx.perspective.delete({
      where: { id }
    });

    await syncMediaAssetStatuses(tx, assetsToLock);

    return { success: true, id };
  }, { maxWait: 15000, timeout: 30000 });
}

export async function getAdminPerspectiveById(id: string) {
  const perspective = await prisma.perspective.findUnique({
    where: { id },
    include: ADMIN_PERSPECTIVE_INCLUDE
  });

  if (!perspective) {
    throw new PerspectiveNotFoundError(`Perspective with ID "${id}" not found.`);
  }

  return perspective;
}

export async function listAdminPerspectives(query: PerspectiveAdminQuery) {
  const page = Math.max(1, query.page);
  const limit = Math.min(100, Math.max(1, query.limit));
  const skip = (page - 1) * limit;

  const where: Prisma.PerspectiveWhereInput = {};

  if (query.status && query.status !== "ALL") {
    where.status = query.status as ContentStatus;
  }

  if (query.type && query.type !== "ALL") {
    where.type = query.type as PerspectiveType;
  }

  if (query.authorId) {
    where.authorId = query.authorId;
  }

  if (query.featured !== undefined) {
    where.featured = query.featured === "true";
  }

  if (query.tag) {
    where.tags = {
      some: {
        tag: {
          slug: query.tag
        }
      }
    };
  }

  if (query.search) {
    const searchTerm = query.search.trim();
    if (searchTerm) {
      where.OR = [
        { title: { contains: searchTerm, mode: "insensitive" } },
        { excerpt: { contains: searchTerm, mode: "insensitive" } },
        { slug: { contains: searchTerm, mode: "insensitive" } }
      ];
    }
  }

  let orderBy: Prisma.PerspectiveOrderByWithRelationInput = { createdAt: "desc" };
  switch (query.sort) {
    case "oldest":
      orderBy = { createdAt: "asc" };
      break;
    case "title":
      orderBy = { title: "asc" };
      break;
    case "published":
      orderBy = { publishedAt: "desc" };
      break;
    case "newest":
    default:
      orderBy = { createdAt: "desc" };
      break;
  }

  const [total, items] = await Promise.all([
    prisma.perspective.count({ where }),
    prisma.perspective.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: ADMIN_PERSPECTIVE_INCLUDE
    })
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    }
  };
}

export async function listPublicPerspectives(query: PerspectivePublicQuery) {
  const page = Math.max(1, query.page);
  const limit = Math.min(50, Math.max(1, query.limit));
  const skip = (page - 1) * limit;
  const now = new Date();

  const where: Prisma.PerspectiveWhereInput = {
    status: ContentStatus.PUBLISHED,
    publishedAt: {
      lte: now
    }
  };

  if (query.type && query.type !== "ALL") {
    where.type = query.type as PerspectiveType;
  }

  if (query.featured !== undefined) {
    where.featured = query.featured === "true";
  }

  if (query.tag) {
    where.tags = {
      some: {
        tag: {
          slug: query.tag
        }
      }
    };
  }

  if (query.search) {
    const searchTerm = query.search.trim();
    if (searchTerm) {
      where.OR = [
        { title: { contains: searchTerm, mode: "insensitive" } },
        { excerpt: { contains: searchTerm, mode: "insensitive" } }
      ];
    }
  }

  const [total, rawItems] = await Promise.all([
    prisma.perspective.count({ where }),
    prisma.perspective.findMany({
      where,
      skip,
      take: limit,
      orderBy: { publishedAt: "desc" },
      select: {
        id: true,
        title: true,
        slug: true,
        type: true,
        excerpt: true,
        contentHtml: true,
        readingTimeMinutes: true,
        featured: true,
        status: true,
        publishedAt: true,
        seoTitle: true,
        seoDescription: true,
        canonicalUrl: true,
        institutionalByline: true,
        author: {
          select: PUBLIC_AUTHOR_SELECT
        },
        coverImageAsset: {
          select: PUBLIC_MEDIA_SELECT
        },
        ogImageAsset: {
          select: PUBLIC_MEDIA_SELECT
        },
        tags: {
          select: {
            tag: {
              select: {
                id: true,
                name: true,
                slug: true
              }
            }
          }
        },
        createdAt: true,
        updatedAt: true
      }
    })
  ]);

  const items = rawItems.map((p) => ({
    ...p,
    tags: p.tags.map((t) => t.tag)
  }));

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    }
  };
}

export async function getPublicPerspectiveBySlug(slug: string) {
  const now = new Date();
  const perspective = await prisma.perspective.findFirst({
    where: {
      slug,
      status: ContentStatus.PUBLISHED,
      publishedAt: {
        lte: now
      }
    },
    select: {
      id: true,
      title: true,
      slug: true,
      type: true,
      excerpt: true,
      contentJson: true,
      contentHtml: true,
      readingTimeMinutes: true,
      featured: true,
      status: true,
      publishedAt: true,
      seoTitle: true,
      seoDescription: true,
      canonicalUrl: true,
      institutionalByline: true,
      author: {
        select: PUBLIC_AUTHOR_SELECT
      },
      coverImageAsset: {
        select: PUBLIC_MEDIA_SELECT
      },
      ogImageAsset: {
        select: PUBLIC_MEDIA_SELECT
      },
      tags: {
        select: {
          tag: {
            select: {
              id: true,
              name: true,
              slug: true
            }
          }
        }
      },
      createdAt: true,
      updatedAt: true
    }
  });

  if (!perspective) {
    return null;
  }

  return {
    ...perspective,
    tags: perspective.tags.map((t) => t.tag)
  };
}

export async function getRelatedPerspectives(
  currentId: string,
  type?: PerspectiveType,
  tagIds: string[] = [],
  limit = 3
) {
  const now = new Date();
  const where: Prisma.PerspectiveWhereInput = {
    id: { not: currentId },
    status: ContentStatus.PUBLISHED,
    publishedAt: {
      lte: now
    }
  };

  if (tagIds.length > 0) {
    where.OR = [
      { tags: { some: { tagId: { in: tagIds } } } },
      ...(type ? [{ type }] : [])
    ];
  } else if (type) {
    where.type = type;
  }

  const rawItems = await prisma.perspective.findMany({
    where,
    take: limit,
    orderBy: { publishedAt: "desc" },
    select: {
      id: true,
      title: true,
      slug: true,
      type: true,
      excerpt: true,
      readingTimeMinutes: true,
      publishedAt: true,
      institutionalByline: true,
      author: {
        select: PUBLIC_AUTHOR_SELECT
      },
      coverImageAsset: {
        select: PUBLIC_MEDIA_SELECT
      },
      tags: {
        select: {
          tag: {
            select: {
              id: true,
              name: true,
              slug: true
            }
          }
        }
      }
    }
  });

  return rawItems.map((p) => ({
    ...p,
    tags: p.tags.map((t) => t.tag)
  }));
}
