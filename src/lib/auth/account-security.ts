import crypto from "crypto";
import bcrypt from "bcryptjs";
import { AdminSecurityTokenType, AdminStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSiteUrl, validateSiteUrlConfiguration } from "@/lib/seo/siteUrl";
import { buildEventIdempotencyKey, enqueueEmail, type EnqueueEmailInput, type EnqueueEmailResult } from "@/lib/email/enqueue-service";
import {
  renderAdminEmailChangedNotificationEmail,
  renderAdminEmailChangeRequestedAlertEmail,
  renderAdminEmailChangeVerificationEmail,
  renderAdminPasswordChangedEmail,
  renderAdminPasswordResetEmail,
} from "@/lib/email/templates/admin-account-security";

if (typeof window !== "undefined") {
  throw new Error("Admin account security service must never be imported in browser environments.");
}

export const ADMIN_BCRYPT_COST = 12;
export const SECURITY_TOKEN_TTL_MINUTES = 30;
export const GENERIC_FORGOT_PASSWORD_MESSAGE =
  "If an eligible administrator account matches that email address, password reset instructions have been sent.";

const TOKEN_HEX_REGEX = /^[0-9a-fA-F]{64}$/;

export interface SecurityServiceDeps {
  db?: typeof prisma;
  enqueueEmailFn?: (input: EnqueueEmailInput, tx?: Prisma.TransactionClient) => Promise<EnqueueEmailResult>;
  baseUrl?: string;
}

export interface SecurityOperationResult {
  success: boolean;
  status: number;
  code: string;
  message?: string;
  error?: string;
  requiresReauth?: boolean;
  dispatched?: boolean;
  outboxIds?: string[];
  revokedSessionsCount?: number;
}

export function generateSecurityToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashSecurityToken(rawToken: string): string {
  return crypto
    .createHash("sha256")
    .update(rawToken.trim().toLowerCase())
    .digest("hex");
}

export function validateSecurityTokenFormat(rawToken: unknown): rawToken is string {
  if (typeof rawToken !== "string") return false;
  return TOKEN_HEX_REGEX.test(rawToken.trim());
}

export function obfuscateEmailAddress(email: string): string {
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2) return "***@redacted.local";
  const [local, domain] = parts;
  const visible = local.length > 2 ? `${local[0]}***${local[local.length - 1]}` : `${local[0] || "*"}***`;
  return `${visible}@${domain}`;
}

/**
 * Resolves the canonical, HTTPS-enforced application origin using SITE_URL configuration.
 * Never consumes untrusted request Host or forwarded host headers.
 */
export function getCanonicalSecurityBaseUrl(): string {
  const isProd = process.env.NODE_ENV === "production";
  const siteUrlRaw = process.env.SITE_URL?.trim();
  const siteCheck = validateSiteUrlConfiguration(siteUrlRaw, process.env.NODE_ENV);
  if (isProd && !siteCheck.valid) {
    throw new Error(siteCheck.error || "Invalid SITE_URL configuration for security links.");
  }
  return getSiteUrl();
}

function getSecurityExpiryDate(minutes = SECURITY_TOKEN_TTL_MINUTES): Date {
  return new Date(Date.now() + minutes * 60 * 1000);
}

export async function requestAdminPasswordReset(
  params: {
    email: string;
    ipHash?: string | null;
    userAgent?: string | null;
  },
  deps: SecurityServiceDeps = {}
): Promise<SecurityOperationResult> {
  const db = deps.db || prisma;
  const enqueue = deps.enqueueEmailFn || enqueueEmail;
  const baseUrl = deps.baseUrl || getCanonicalSecurityBaseUrl();
  const normalizedEmail = params.email.trim().toLowerCase();

  const user = await db.adminUser.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, name: true, email: true, status: true },
  });

  if (!user || user.status !== AdminStatus.ACTIVE) {
    return {
      success: true,
      status: 200,
      code: "RESET_REQUEST_ACCEPTED",
      dispatched: false,
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    };
  }

  const now = new Date();
  const rawToken = generateSecurityToken();
  const tokenHash = hashSecurityToken(rawToken);
  const expiresAt = getSecurityExpiryDate();

  const txResult = await db.$transaction(async (tx) => {
    await tx.adminSecurityToken.updateMany({
      where: {
        adminUserId: user.id,
        type: AdminSecurityTokenType.PASSWORD_RESET,
        usedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });

    const tokenRecord = await tx.adminSecurityToken.create({
      data: {
        adminUserId: user.id,
        type: AdminSecurityTokenType.PASSWORD_RESET,
        tokenHash,
        expiresAt,
        requestedByIpHash: params.ipHash || null,
      },
    });

    const resetUrl = `${baseUrl}/admin/reset-password#token=${encodeURIComponent(rawToken)}`;
    const rendered = renderAdminPasswordResetEmail({
      recipientName: user.name,
      resetUrl,
      baseUrl,
      expiresInMinutes: SECURITY_TOKEN_TTL_MINUTES,
    });

    const outboxRes = await enqueue(
      {
        recipientEmail: user.email,
        recipientName: user.name,
        subject: rendered.subject,
        textBody: rendered.textBody,
        htmlBody: rendered.htmlBody,
        category: "ADMIN_PASSWORD_RESET",
        idempotencyKey: buildEventIdempotencyKey("admin-pwd-reset-req", tokenRecord.id),
      },
      tx
    );

    await tx.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "PASSWORD_RESET_REQUESTED",
        ipHash: params.ipHash || null,
        userAgent: params.userAgent?.slice(0, 500) || null,
        metadata: {
          tokenId: tokenRecord.id,
          outboxId: outboxRes.email.id,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });

    return { outboxId: outboxRes.email.id };
  });

  return {
    success: true,
    status: 200,
    code: "RESET_REQUEST_ACCEPTED",
    dispatched: true,
    outboxIds: [txResult.outboxId],
    message: GENERIC_FORGOT_PASSWORD_MESSAGE,
  };
}

export async function confirmAdminPasswordReset(
  params: {
    rawToken: string;
    newPassword: string;
    ipHash?: string | null;
    userAgent?: string | null;
  },
  deps: SecurityServiceDeps = {}
): Promise<SecurityOperationResult> {
  if (!validateSecurityTokenFormat(params.rawToken)) {
    return {
      success: false,
      status: 400,
      code: "INVALID_TOKEN",
      error: "This password reset link is invalid, expired, or has already been used.",
    };
  }

  const db = deps.db || prisma;
  const enqueue = deps.enqueueEmailFn || enqueueEmail;
  const baseUrl = deps.baseUrl || getCanonicalSecurityBaseUrl();
  const tokenHash = hashSecurityToken(params.rawToken);
  const now = new Date();

  const existing = await db.adminSecurityToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      type: true,
      usedAt: true,
      revokedAt: true,
      expiresAt: true,
      adminUserId: true,
    },
  });

  if (!existing || existing.type !== AdminSecurityTokenType.PASSWORD_RESET) {
    return {
      success: false,
      status: 400,
      code: "INVALID_TOKEN",
      error: "This password reset link is invalid, expired, or has already been used.",
    };
  }

  if (existing.usedAt !== null || existing.revokedAt !== null) {
    return {
      success: false,
      status: 400,
      code: "TOKEN_ALREADY_USED",
      error: "This password reset link has already been used or invalidated.",
    };
  }

  if (existing.expiresAt <= now) {
    return {
      success: false,
      status: 410,
      code: "TOKEN_EXPIRED",
      error: "This password reset link has expired. Please request a new reset email.",
    };
  }

  const passwordHash = await bcrypt.hash(params.newPassword, ADMIN_BCRYPT_COST);

  return await db.$transaction(async (tx) => {
    const claimed = await tx.adminSecurityToken.updateMany({
      where: {
        id: existing.id,
        type: AdminSecurityTokenType.PASSWORD_RESET,
        usedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (claimed.count === 0) {
      return {
        success: false,
        status: 409,
        code: "CONCURRENT_CLAIM",
        error: "This password reset link has already been processed.",
      };
    }

    const user = await tx.adminUser.findUnique({
      where: { id: existing.adminUserId },
      select: { id: true, name: true, email: true, status: true },
    });

    if (!user || user.status !== AdminStatus.ACTIVE) {
      return {
        success: false,
        status: 403,
        code: "ACCOUNT_UNAVAILABLE",
        error: "This administrator account is currently unavailable for recovery.",
      };
    }

    await tx.adminUser.update({
      where: { id: user.id },
      data: {
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    await tx.adminSecurityToken.updateMany({
      where: {
        adminUserId: user.id,
        type: AdminSecurityTokenType.PASSWORD_RESET,
        usedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });

    const revokedSessions = await tx.adminSession.updateMany({
      where: { adminUserId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });

    const rendered = renderAdminPasswordChangedEmail({
      recipientName: user.name,
      baseUrl,
      method: "RESET",
      occurredAt: now,
    });

    const outboxRes = await enqueue(
      {
        recipientEmail: user.email,
        recipientName: user.name,
        subject: rendered.subject,
        textBody: rendered.textBody,
        htmlBody: rendered.htmlBody,
        category: "ADMIN_PASSWORD_CHANGED_NOTICE",
        idempotencyKey: buildEventIdempotencyKey("admin-pwd-reset-done", existing.id),
      },
      tx
    );

    await tx.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "PASSWORD_RESET_COMPLETED",
        ipHash: params.ipHash || null,
        userAgent: params.userAgent?.slice(0, 500) || null,
        metadata: {
          tokenId: existing.id,
          revokedSessionsCount: revokedSessions.count,
          outboxId: outboxRes.email.id,
        },
      },
    });

    return {
      success: true,
      status: 200,
      code: "PASSWORD_RESET_SUCCESS",
      revokedSessionsCount: revokedSessions.count,
      outboxIds: [outboxRes.email.id],
      message: "Your administrator password has been reset. Please sign in with your new credentials.",
    };
  });
}

export async function changeAdminPassword(
  params: {
    adminUserId: string;
    currentPassword: string;
    newPassword: string;
    ipHash?: string | null;
    userAgent?: string | null;
  },
  deps: SecurityServiceDeps = {}
): Promise<SecurityOperationResult> {
  const db = deps.db || prisma;
  const enqueue = deps.enqueueEmailFn || enqueueEmail;
  const baseUrl = deps.baseUrl || getCanonicalSecurityBaseUrl();

  const user = await db.adminUser.findUnique({
    where: { id: params.adminUserId },
    select: { id: true, name: true, email: true, passwordHash: true, status: true },
  });

  if (!user || user.status !== AdminStatus.ACTIVE) {
    return {
      success: false,
      status: 403,
      code: "ACCOUNT_UNAVAILABLE",
      error: "Administrator account is unavailable.",
    };
  }

  const currentValid = await bcrypt.compare(params.currentPassword, user.passwordHash);
  if (!currentValid) {
    await db.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "PASSWORD_CHANGE_FAILED_REAUTH",
        ipHash: params.ipHash || null,
        userAgent: params.userAgent?.slice(0, 500) || null,
      },
    });

    return {
      success: false,
      status: 401,
      code: "INVALID_CURRENT_PASSWORD",
      error: "Current password is incorrect.",
    };
  }

  const nextHash = await bcrypt.hash(params.newPassword, ADMIN_BCRYPT_COST);
  const now = new Date();

  const txResult = await db.$transaction(async (tx) => {
    await tx.adminUser.update({
      where: { id: user.id },
      data: {
        passwordHash: nextHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    await tx.adminSecurityToken.updateMany({
      where: {
        adminUserId: user.id,
        type: AdminSecurityTokenType.PASSWORD_RESET,
        usedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });

    const revokedSessions = await tx.adminSession.updateMany({
      where: { adminUserId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });

    const auditRecord = await tx.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "PASSWORD_CHANGED",
        ipHash: params.ipHash || null,
        userAgent: params.userAgent?.slice(0, 500) || null,
        metadata: {
          revokedSessionsCount: revokedSessions.count,
        },
      },
    });

    const rendered = renderAdminPasswordChangedEmail({
      recipientName: user.name,
      baseUrl,
      method: "CHANGE",
      occurredAt: now,
    });

    const outboxRes = await enqueue(
      {
        recipientEmail: user.email,
        recipientName: user.name,
        subject: rendered.subject,
        textBody: rendered.textBody,
        htmlBody: rendered.htmlBody,
        category: "ADMIN_PASSWORD_CHANGED_NOTICE",
        idempotencyKey: buildEventIdempotencyKey("admin-pwd-changed", auditRecord.id),
      },
      tx
    );

    return {
      revokedSessionsCount: revokedSessions.count,
      outboxId: outboxRes.email.id,
    };
  });

  return {
    success: true,
    status: 200,
    code: "PASSWORD_CHANGED",
    requiresReauth: true,
    revokedSessionsCount: txResult.revokedSessionsCount,
    outboxIds: [txResult.outboxId],
    message: "Password updated successfully. All active sessions have been signed out for security.",
  };
}

export async function requestAdminEmailChange(
  params: {
    adminUserId: string;
    newEmail: string;
    currentPassword: string;
    ipHash?: string | null;
    userAgent?: string | null;
  },
  deps: SecurityServiceDeps = {}
): Promise<SecurityOperationResult> {
  const db = deps.db || prisma;
  const enqueue = deps.enqueueEmailFn || enqueueEmail;
  const baseUrl = deps.baseUrl || getCanonicalSecurityBaseUrl();
  const normalizedNewEmail = params.newEmail.trim().toLowerCase();

  const user = await db.adminUser.findUnique({
    where: { id: params.adminUserId },
    select: { id: true, name: true, email: true, passwordHash: true, status: true },
  });

  if (!user || user.status !== AdminStatus.ACTIVE) {
    return {
      success: false,
      status: 403,
      code: "ACCOUNT_UNAVAILABLE",
      error: "Administrator account is unavailable.",
    };
  }

  const currentValid = await bcrypt.compare(params.currentPassword, user.passwordHash);
  if (!currentValid) {
    await db.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "EMAIL_CHANGE_FAILED_REAUTH",
        ipHash: params.ipHash || null,
        userAgent: params.userAgent?.slice(0, 500) || null,
      },
    });
    return {
      success: false,
      status: 401,
      code: "INVALID_CURRENT_PASSWORD",
      error: "Current password verification failed.",
    };
  }

  if (normalizedNewEmail === user.email.trim().toLowerCase()) {
    return {
      success: false,
      status: 400,
      code: "SAME_EMAIL",
      error: "Please enter a new email address different from your current email.",
    };
  }

  const existingOwner = await db.adminUser.findUnique({
    where: { email: normalizedNewEmail },
    select: { id: true },
  });

  if (existingOwner) {
    await db.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "EMAIL_CHANGE_REJECTED_UNAVAILABLE",
        ipHash: params.ipHash || null,
        userAgent: params.userAgent?.slice(0, 500) || null,
        metadata: {
          reason: "TARGET_EMAIL_UNAVAILABLE",
        },
      },
    });

    return {
      success: false,
      status: 400,
      code: "EMAIL_CHANGE_UNAVAILABLE",
      error: "Unable to process this email change request. Please use a different email address.",
    };
  }

  const now = new Date();
  const rawToken = generateSecurityToken();
  const tokenHash = hashSecurityToken(rawToken);
  const expiresAt = getSecurityExpiryDate();

  const txResult = await db.$transaction(async (tx) => {
    await tx.adminSecurityToken.updateMany({
      where: {
        adminUserId: user.id,
        type: AdminSecurityTokenType.EMAIL_CHANGE,
        usedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });

    const tokenRecord = await tx.adminSecurityToken.create({
      data: {
        adminUserId: user.id,
        type: AdminSecurityTokenType.EMAIL_CHANGE,
        tokenHash,
        pendingEmail: normalizedNewEmail,
        expiresAt,
        requestedByIpHash: params.ipHash || null,
      },
    });

    const verificationUrl = `${baseUrl}/admin/verify-email-change#token=${encodeURIComponent(rawToken)}`;
    const verifyEmailRendered = renderAdminEmailChangeVerificationEmail({
      recipientName: user.name,
      verificationUrl,
      baseUrl,
      expiresInMinutes: SECURITY_TOKEN_TTL_MINUTES,
    });
    const alertEmailRendered = renderAdminEmailChangeRequestedAlertEmail({
      recipientName: user.name,
      maskedTargetEmail: obfuscateEmailAddress(normalizedNewEmail),
      baseUrl,
      occurredAt: now,
      expiresInMinutes: SECURITY_TOKEN_TTL_MINUTES,
    });

    const verifyOutbox = await enqueue(
      {
        recipientEmail: normalizedNewEmail,
        recipientName: user.name,
        subject: verifyEmailRendered.subject,
        textBody: verifyEmailRendered.textBody,
        htmlBody: verifyEmailRendered.htmlBody,
        category: "ADMIN_EMAIL_CHANGE_VERIFY",
        idempotencyKey: buildEventIdempotencyKey("admin-email-chg-verify", tokenRecord.id),
      },
      tx
    );

    const alertOutbox = await enqueue(
      {
        recipientEmail: user.email,
        recipientName: user.name,
        subject: alertEmailRendered.subject,
        textBody: alertEmailRendered.textBody,
        htmlBody: alertEmailRendered.htmlBody,
        category: "ADMIN_EMAIL_CHANGE_ALERT",
        idempotencyKey: buildEventIdempotencyKey("admin-email-chg-alert", tokenRecord.id),
      },
      tx
    );

    await tx.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "EMAIL_CHANGE_REQUESTED",
        ipHash: params.ipHash || null,
        userAgent: params.userAgent?.slice(0, 500) || null,
        metadata: {
          tokenId: tokenRecord.id,
          pendingEmailMasked: obfuscateEmailAddress(normalizedNewEmail),
          expiresAt: expiresAt.toISOString(),
          verifyOutboxId: verifyOutbox.email.id,
          alertOutboxId: alertOutbox.email.id,
        },
      },
    });

    return {
      outboxIds: [verifyOutbox.email.id, alertOutbox.email.id],
    };
  });

  return {
    success: true,
    status: 200,
    code: "EMAIL_CHANGE_REQUESTED",
    outboxIds: txResult.outboxIds,
    message:
      "A verification link has been sent to the new email address, and a security alert was dispatched to your current email.",
  };
}

export async function verifyAdminEmailChange(
  params: {
    authenticatedAdminUserId: string;
    rawToken: string;
    ipHash?: string | null;
    userAgent?: string | null;
  },
  deps: SecurityServiceDeps = {}
): Promise<SecurityOperationResult> {
  if (!validateSecurityTokenFormat(params.rawToken)) {
    return {
      success: false,
      status: 400,
      code: "INVALID_TOKEN",
      error: "The email verification link is invalid or malformed.",
    };
  }

  const db = deps.db || prisma;
  const enqueue = deps.enqueueEmailFn || enqueueEmail;
  const baseUrl = deps.baseUrl || getCanonicalSecurityBaseUrl();
  const tokenHash = hashSecurityToken(params.rawToken);
  const now = new Date();

  return await db.$transaction(async (tx) => {
    const token = await tx.adminSecurityToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        adminUserId: true,
        type: true,
        pendingEmail: true,
        expiresAt: true,
        usedAt: true,
        revokedAt: true,
      },
    });

    if (!token || token.type !== AdminSecurityTokenType.EMAIL_CHANGE || !token.pendingEmail) {
      return {
        success: false,
        status: 400,
        code: "INVALID_TOKEN",
        error: "The email verification link is invalid or malformed.",
      };
    }

    if (token.adminUserId !== params.authenticatedAdminUserId) {
      await tx.adminAuditLog.create({
        data: {
          adminUserId: params.authenticatedAdminUserId,
          action: "EMAIL_CHANGE_WRONG_ACCOUNT_ATTEMPT",
          ipHash: params.ipHash || null,
          userAgent: params.userAgent?.slice(0, 500) || null,
        },
      });
      return {
        success: false,
        status: 403,
        code: "ACCOUNT_MISMATCH",
        error: "This verification link is not valid for the currently authenticated administrator account.",
      };
    }

    if (token.usedAt !== null || token.revokedAt !== null) {
      return {
        success: false,
        status: 400,
        code: "TOKEN_ALREADY_USED",
        error: "This verification link has already been used or invalidated.",
      };
    }

    if (token.expiresAt <= now) {
      return {
        success: false,
        status: 410,
        code: "TOKEN_EXPIRED",
        error: "This email verification link has expired. Please initiate a new email change request.",
      };
    }

    const user = await tx.adminUser.findUnique({
      where: { id: token.adminUserId },
      select: { id: true, name: true, email: true, status: true },
    });

    if (!user || user.status !== AdminStatus.ACTIVE) {
      return {
        success: false,
        status: 403,
        code: "ACCOUNT_UNAVAILABLE",
        error: "Administrator account is unavailable.",
      };
    }

    const normalizedPendingEmail = token.pendingEmail.trim().toLowerCase();
    const conflict = await tx.adminUser.findUnique({
      where: { email: normalizedPendingEmail },
      select: { id: true },
    });

    if (conflict && conflict.id !== user.id) {
      await tx.adminSecurityToken.updateMany({
        where: { id: token.id, usedAt: null },
        data: { revokedAt: now },
      });
      return {
        success: false,
        status: 400,
        code: "EMAIL_CHANGE_UNAVAILABLE",
        error: "Unable to complete email update with this address. Please submit a new request.",
      };
    }

    const claimed = await tx.adminSecurityToken.updateMany({
      where: {
        id: token.id,
        type: AdminSecurityTokenType.EMAIL_CHANGE,
        usedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (claimed.count === 0) {
      return {
        success: false,
        status: 409,
        code: "CONCURRENT_CLAIM",
        error: "This verification link has already been processed.",
      };
    }

    const oldEmail = user.email;
    try {
      await tx.adminUser.update({
        where: { id: user.id },
        data: { email: normalizedPendingEmail },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return {
          success: false,
          status: 400,
          code: "EMAIL_CHANGE_UNAVAILABLE",
          error: "Unable to complete email update with this address. Please submit a new request.",
        };
      }
      throw err;
    }

    await tx.adminSecurityToken.updateMany({
      where: {
        adminUserId: user.id,
        type: AdminSecurityTokenType.EMAIL_CHANGE,
        usedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });

    const revokedSessions = await tx.adminSession.updateMany({
      where: { adminUserId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });

    const newEmailMasked = obfuscateEmailAddress(normalizedPendingEmail);
    const oldNotice = renderAdminEmailChangedNotificationEmail({
      recipientName: user.name,
      audience: "OLD_ADDRESS",
      newEmailMasked,
      baseUrl,
      occurredAt: now,
    });
    const newNotice = renderAdminEmailChangedNotificationEmail({
      recipientName: user.name,
      audience: "NEW_ADDRESS",
      newEmailMasked,
      baseUrl,
      occurredAt: now,
    });

    const oldOutbox = await enqueue(
      {
        recipientEmail: oldEmail,
        recipientName: user.name,
        subject: oldNotice.subject,
        textBody: oldNotice.textBody,
        htmlBody: oldNotice.htmlBody,
        category: "ADMIN_EMAIL_CHANGED_NOTICE",
        idempotencyKey: buildEventIdempotencyKey("admin-email-chg-done-old", token.id),
      },
      tx
    );

    const newOutbox = await enqueue(
      {
        recipientEmail: normalizedPendingEmail,
        recipientName: user.name,
        subject: newNotice.subject,
        textBody: newNotice.textBody,
        htmlBody: newNotice.htmlBody,
        category: "ADMIN_EMAIL_CHANGED_NOTICE",
        idempotencyKey: buildEventIdempotencyKey("admin-email-chg-done-new", token.id),
      },
      tx
    );

    await tx.adminAuditLog.create({
      data: {
        adminUserId: user.id,
        action: "EMAIL_CHANGE_COMPLETED",
        ipHash: params.ipHash || null,
        userAgent: params.userAgent?.slice(0, 500) || null,
        metadata: {
          tokenId: token.id,
          newEmailMasked,
          revokedSessionsCount: revokedSessions.count,
          oldOutboxId: oldOutbox.email.id,
          newOutboxId: newOutbox.email.id,
        },
      },
    });

    return {
      success: true,
      status: 200,
      code: "EMAIL_CHANGED",
      requiresReauth: true,
      revokedSessionsCount: revokedSessions.count,
      outboxIds: [oldOutbox.email.id, newOutbox.email.id],
      message: "Email address verified and updated. All active sessions have been signed out.",
    };
  });
}

