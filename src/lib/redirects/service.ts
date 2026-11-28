import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  normalizeRedirectPath,
  validateSourcePath,
  validateDestination,
  detectRedirectCycle,
  CreateRedirectRuleInput,
  UpdateRedirectRuleInput
} from "@/lib/validations/redirect";

export interface ListRedirectRulesOptions {
  search?: string;
  status?: "ALL" | "ACTIVE" | "INACTIVE";
  page?: number;
  limit?: number;
}

export async function listRedirectRules(options: ListRedirectRulesOptions = {}) {
  const page = Math.max(1, options.page || 1);
  const limit = Math.min(100, Math.max(1, options.limit || 20));
  const skip = (page - 1) * limit;

  const where: Prisma.RedirectRuleWhereInput = {};

  if (options.status === "ACTIVE") {
    where.isActive = true;
  } else if (options.status === "INACTIVE") {
    where.isActive = false;
  }

  if (options.search && options.search.trim()) {
    const query = options.search.trim();
    where.OR = [
      { sourcePath: { contains: query, mode: "insensitive" } },
      { destination: { contains: query, mode: "insensitive" } }
    ];
  }

  const [total, items] = await Promise.all([
    prisma.redirectRule.count({ where }),
    prisma.redirectRule.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true
          }
        }
      }
    })
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1
    }
  };
}

export async function getRedirectRuleById(id: string) {
  return prisma.redirectRule.findUnique({
    where: { id },
    include: {
      createdBy: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true
        }
      }
    }
  });
}

export async function createRedirectRule(data: CreateRedirectRuleInput, userId?: string) {
  const sourceValidation = validateSourcePath(data.sourcePath);
  if (!sourceValidation.valid) {
    throw new Error(sourceValidation.error || "Invalid source path");
  }

  const destValidation = validateDestination(data.destination);
  if (!destValidation.valid) {
    throw new Error(destValidation.error || "Invalid destination");
  }

  const existingWithSameSource = await prisma.redirectRule.findUnique({
    where: { sourcePath: sourceValidation.normalized }
  });

  if (existingWithSameSource) {
    throw new Error(`A redirect rule for source path "${sourceValidation.normalized}" already exists`);
  }

  const allActiveRules = await prisma.redirectRule.findMany({
    where: { isActive: true },
    select: { id: true, sourcePath: true, destination: true, isActive: true }
  });

  const cycleCheck = detectRedirectCycle(
    sourceValidation.normalized,
    destValidation.destination,
    allActiveRules
  );

  if (cycleCheck.hasCycle) {
    throw new Error(cycleCheck.error || "Redirect cycle detected");
  }

  return prisma.redirectRule.create({
    data: {
      sourcePath: sourceValidation.normalized,
      destination: destValidation.destination,
      statusCode: data.statusCode || 301,
      isActive: data.isActive !== undefined ? data.isActive : true,
      createdById: userId || null
    },
    include: {
      createdBy: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true
        }
      }
    }
  });
}

export async function updateRedirectRule(id: string, data: UpdateRedirectRuleInput) {
  const existing = await prisma.redirectRule.findUnique({
    where: { id }
  });

  if (!existing) {
    throw new Error("Redirect rule not found");
  }

  let finalSource = existing.sourcePath;
  if (data.sourcePath !== undefined) {
    const sourceValidation = validateSourcePath(data.sourcePath);
    if (!sourceValidation.valid) {
      throw new Error(sourceValidation.error || "Invalid source path");
    }
    finalSource = sourceValidation.normalized;

    if (finalSource !== existing.sourcePath) {
      const duplicate = await prisma.redirectRule.findUnique({
        where: { sourcePath: finalSource }
      });
      if (duplicate && duplicate.id !== id) {
        throw new Error(`A redirect rule for source path "${finalSource}" already exists`);
      }
    }
  }

  let finalDest = existing.destination;
  if (data.destination !== undefined) {
    const destValidation = validateDestination(data.destination);
    if (!destValidation.valid) {
      throw new Error(destValidation.error || "Invalid destination");
    }
    finalDest = destValidation.destination;
  }

  const finalIsActive = data.isActive !== undefined ? data.isActive : existing.isActive;

  if (finalIsActive) {
    const allActiveRules = await prisma.redirectRule.findMany({
      where: { isActive: true },
      select: { id: true, sourcePath: true, destination: true, isActive: true }
    });

    const cycleCheck = detectRedirectCycle(
      finalSource,
      finalDest,
      allActiveRules,
      id
    );

    if (cycleCheck.hasCycle) {
      throw new Error(cycleCheck.error || "Redirect cycle detected");
    }
  }

  return prisma.redirectRule.update({
    where: { id },
    data: {
      sourcePath: finalSource,
      destination: finalDest,
      statusCode: data.statusCode !== undefined ? data.statusCode : existing.statusCode,
      isActive: finalIsActive
    },
    include: {
      createdBy: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true
        }
      }
    }
  });
}

export async function toggleRedirectRuleActive(id: string, isActive: boolean) {
  return updateRedirectRule(id, { isActive });
}

export async function deleteRedirectRule(id: string) {
  const existing = await prisma.redirectRule.findUnique({
    where: { id }
  });

  if (!existing) {
    throw new Error("Redirect rule not found");
  }

  return prisma.redirectRule.delete({
    where: { id }
  });
}

export async function recordRedirectHit(id: string): Promise<void> {
  try {
    await prisma.redirectRule.update({
      where: { id },
      data: {
        hitCount: { increment: 1 },
        lastHitAt: new Date()
      }
    });
  } catch {}
}

export async function resolveRedirect(
  rawPath: string,
  options?: { skipHitTracking?: boolean }
): Promise<{ id: string; destination: string; statusCode: number } | null> {
  if (!rawPath || typeof rawPath !== "string") {
    return null;
  }

  const normalized = normalizeRedirectPath(rawPath);

  try {
    const rule = await prisma.redirectRule.findUnique({
      where: { sourcePath: normalized }
    });

    if (!rule || !rule.isActive) {
      return null;
    }

    const destCheck = validateDestination(rule.destination);
    if (!destCheck.valid) {
      return null;
    }

    if (!options?.skipHitTracking) {
      recordRedirectHit(rule.id).catch(() => {});
    }

    return {
      id: rule.id,
      destination: destCheck.destination,
      statusCode: rule.statusCode
    };
  } catch {
    return null;
  }
}

