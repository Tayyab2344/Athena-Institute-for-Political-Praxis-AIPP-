import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { AdminRole, AdminSecurityTokenType, AdminStatus, EmailStatus } from "@prisma/client";
import {
  changeAdminPassword,
  confirmAdminPasswordReset,
  GENERIC_FORGOT_PASSWORD_MESSAGE,
  getCanonicalSecurityBaseUrl,
  requestAdminEmailChange,
  requestAdminPasswordReset,
  verifyAdminEmailChange,
} from "../src/lib/auth/account-security";
import { buildSecurityResultResponse, enforceRateLimitBucket } from "../src/lib/auth/account-security-http";
import { evaluateAdminLayoutGuard } from "../src/lib/auth/adminLayoutGuard";
import {
  changeEmailSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "../src/lib/validations/auth";
import { GET as forgotGet } from "../src/app/api/auth/forgot-password/route";
import { GET as resetGet, POST as resetPost } from "../src/app/api/auth/reset-password/route";
import { GET as changePwdGet, POST as changePwdPost } from "../src/app/api/auth/change-password/route";
import { GET as changeEmailGet, POST as changeEmailPost } from "../src/app/api/auth/change-email/route";
import { GET as verifyEmailGet, POST as verifyEmailPost } from "../src/app/api/auth/verify-email-change/route";

interface MockAdmin {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: AdminRole;
  status: AdminStatus;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
}

interface MockSession {
  id: string;
  adminUserId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

interface MockSecurityToken {
  id: string;
  adminUserId: string;
  type: AdminSecurityTokenType;
  tokenHash: string;
  pendingEmail: string | null;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  requestedByIpHash: string | null;
  createdAt: Date;
}

interface MockAuditLog {
  id: string;
  adminUserId: string | null;
  action: string;
  ipHash: string | null;
  userAgent: string | null;
  metadata: unknown;
  createdAt: Date;
}

interface MockOutboxEntry {
  id: string;
  idempotencyKey: string;
  recipientEmail: string;
  recipientName?: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  category?: string;
  status: EmailStatus;
}

class InMemorySecurityDb {
  public users: MockAdmin[] = [];
  public sessions: MockSession[] = [];
  public tokens: MockSecurityToken[] = [];
  public auditLogs: MockAuditLog[] = [];
  public outbox: MockOutboxEntry[] = [];
  private seq = 1;

  private cloneState() {
    return {
      users: this.users.map((u) => ({ ...u })),
      sessions: this.sessions.map((s) => ({ ...s })),
      tokens: this.tokens.map((t) => ({ ...t })),
      auditLogs: this.auditLogs.map((a) => ({ ...a })),
      outbox: this.outbox.map((o) => ({ ...o })),
    };
  }

  private restoreState(snap: ReturnType<InMemorySecurityDb["cloneState"]>) {
    this.users = snap.users;
    this.sessions = snap.sessions;
    this.tokens = snap.tokens;
    this.auditLogs = snap.auditLogs;
    this.outbox = snap.outbox;
  }

  public async enqueueEmail(input: {
    recipientEmail: string;
    recipientName?: string;
    subject: string;
    textBody: string;
    htmlBody?: string;
    category?: string;
    idempotencyKey: string;
  }) {
    const existing = this.outbox.find((o) => o.idempotencyKey === input.idempotencyKey);
    if (existing) {
      return { email: existing as never, isDuplicate: true };
    }
    const created: MockOutboxEntry = {
      id: `outbox_${this.seq++}`,
      idempotencyKey: input.idempotencyKey,
      recipientEmail: input.recipientEmail.toLowerCase(),
      recipientName: input.recipientName,
      subject: input.subject,
      textBody: input.textBody,
      htmlBody: input.htmlBody,
      category: input.category,
      status: EmailStatus.PENDING,
    };
    this.outbox.push(created);
    return { email: created as never, isDuplicate: false };
  }

  public client() {
    const api = {
      adminUser: {
        findUnique: async (args: { where: { id?: string; email?: string } }) => {
          const found = args.where.id
            ? this.users.find((u) => u.id === args.where.id)
            : this.users.find((u) => u.email === args.where.email);
          return found ? { ...found } : null;
        },
        update: async (args: { where: { id: string }; data: Partial<MockAdmin> }) => {
          const idx = this.users.findIndex((u) => u.id === args.where.id);
          if (idx === -1) throw new Error("User not found");
          if (args.data.email) {
            const dup = this.users.find((u) => u.email === args.data.email && u.id !== args.where.id);
            if (dup) throw new Error("Unique constraint violation on AdminUser.email");
          }
          this.users[idx] = { ...this.users[idx], ...args.data };
          return { ...this.users[idx] };
        },
      },
      adminSession: {
        updateMany: async (args: { where: { adminUserId: string; revokedAt: null }; data: { revokedAt: Date } }) => {
          let count = 0;
          for (const sess of this.sessions) {
            if (sess.adminUserId === args.where.adminUserId && sess.revokedAt === null) {
              sess.revokedAt = args.data.revokedAt;
              count++;
            }
          }
          return { count };
        },
      },
      adminSecurityToken: {
        findUnique: async (args: { where: { tokenHash: string } }) => {
          const tok = this.tokens.find((t) => t.tokenHash === args.where.tokenHash);
          return tok ? { ...tok } : null;
        },
        create: async (args: {
          data: {
            adminUserId: string;
            type: AdminSecurityTokenType;
            tokenHash: string;
            pendingEmail?: string | null;
            expiresAt: Date;
            requestedByIpHash?: string | null;
          };
        }) => {
          const rec: MockSecurityToken = {
            id: `tok_${this.seq++}`,
            adminUserId: args.data.adminUserId,
            type: args.data.type,
            tokenHash: args.data.tokenHash,
            pendingEmail: args.data.pendingEmail ?? null,
            expiresAt: args.data.expiresAt,
            usedAt: null,
            revokedAt: null,
            requestedByIpHash: args.data.requestedByIpHash ?? null,
            createdAt: new Date(),
          };
          this.tokens.push(rec);
          return { ...rec };
        },
        updateMany: async (args: {
          where: {
            id?: string;
            adminUserId?: string;
            type?: AdminSecurityTokenType;
            usedAt?: null;
            revokedAt?: null;
            expiresAt?: { gt: Date };
          };
          data: { usedAt?: Date; revokedAt?: Date };
        }) => {
          let count = 0;
          for (const tok of this.tokens) {
            if (args.where.id !== undefined && tok.id !== args.where.id) continue;
            if (args.where.adminUserId !== undefined && tok.adminUserId !== args.where.adminUserId) continue;
            if (args.where.type !== undefined && tok.type !== args.where.type) continue;
            if (args.where.usedAt === null && tok.usedAt !== null) continue;
            if (args.where.revokedAt === null && tok.revokedAt !== null) continue;
            if (args.where.expiresAt?.gt && !(tok.expiresAt > args.where.expiresAt.gt)) continue;

            if (args.data.usedAt !== undefined) tok.usedAt = args.data.usedAt;
            if (args.data.revokedAt !== undefined) tok.revokedAt = args.data.revokedAt;
            count++;
          }
          return { count };
        },
      },
      adminAuditLog: {
        create: async (args: {
          data: {
            adminUserId?: string | null;
            action: string;
            ipHash?: string | null;
            userAgent?: string | null;
            metadata?: unknown;
          };
        }) => {
          const entry: MockAuditLog = {
            id: `audit_${this.seq++}`,
            adminUserId: args.data.adminUserId ?? null,
            action: args.data.action,
            ipHash: args.data.ipHash ?? null,
            userAgent: args.data.userAgent ?? null,
            metadata: args.data.metadata ?? null,
            createdAt: new Date(),
          };
          this.auditLogs.push(entry);
          return { ...entry };
        },
      },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
        const snap = this.cloneState();
        try {
          return await fn(api);
        } catch (err) {
          this.restoreState(snap);
          throw err;
        }
      },
    };

    return api as unknown as typeof import("../src/lib/prisma").prisma;
  }
}

function extractTokenFromEmail(textBody: string): string {
  const match = textBody.match(/#token=([0-9a-fA-F]{64})/);
  assert.ok(match && match[1], "Expected 64-char hex token fragment in security email body");
  return match[1];
}

async function runSuite(): Promise<void> {
  console.log("=== Phase 8.9.7 Admin Account Security & Recovery Offline Suite ===");
  let passed = 0;

  async function testCase(name: string, fn: () => Promise<void> | void): Promise<void> {
    await fn();
    console.log(`PASS: ${name}`);
    passed++;
  }

  const initialPassword = "InitStrong#Password2026";
  const initialHash = await bcrypt.hash(initialPassword, 10);

  await testCase("Forgot password: existing active admin gets canonical HTTPS reset link and hashed DB token", async () => {
    const db = new InMemorySecurityDb();
    db.users.push({
      id: "adm_1",
      name: "Editorial Lead",
      email: "editor@aipp.org.pk",
      passwordHash: initialHash,
      role: AdminRole.EDITOR,
      status: AdminStatus.ACTIVE,
      failedLoginAttempts: 2,
      lockedUntil: null,
    });

    const res = await requestAdminPasswordReset(
      { email: "  EDITOR@aipp.org.pk ", ipHash: "ip_1" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );

    assert.equal(res.success, true);
    assert.equal(res.status, 200);
    assert.equal(res.message, GENERIC_FORGOT_PASSWORD_MESSAGE);
    assert.equal(db.tokens.length, 1);
    assert.equal(db.outbox.length, 1);

    const rawToken = extractTokenFromEmail(db.outbox[0].textBody);
    assert.ok(db.outbox[0].textBody.includes("https://aipp.org.pk/admin/reset-password#token="));
    assert.notEqual(db.tokens[0].tokenHash, rawToken, "DB must store SHA-256 hash, never raw token");
    assert.ok(!JSON.stringify(db.auditLogs).includes(rawToken), "Audit log must never contain raw token");
  });

  await testCase("Forgot password: unknown email returns identical generic message without sending email", async () => {
    const db = new InMemorySecurityDb();
    const res = await requestAdminPasswordReset(
      { email: "unknown@aipp.org.pk", ipHash: "ip_2" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );

    assert.equal(res.success, true);
    assert.equal(res.status, 200);
    assert.equal(res.message, GENERIC_FORGOT_PASSWORD_MESSAGE);
    assert.equal(db.tokens.length, 0);
    assert.equal(db.outbox.length, 0);
  });

  await testCase("Forgot password: suspended admin returns generic message without token creation", async () => {
    const db = new InMemorySecurityDb();
    db.users.push({
      id: "adm_susp",
      name: "Suspended User",
      email: "suspended@aipp.org.pk",
      passwordHash: initialHash,
      role: AdminRole.EDITOR,
      status: AdminStatus.SUSPENDED,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });

    const res = await requestAdminPasswordReset(
      { email: "suspended@aipp.org.pk" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );

    assert.equal(res.message, GENERIC_FORGOT_PASSWORD_MESSAGE);
    assert.equal(db.tokens.length, 0);
    assert.equal(db.outbox.length, 0);
  });

  await testCase("Reset password: rejects invalid, expired, reused, and concurrent token replays", async () => {
    const db = new InMemorySecurityDb();
    db.users.push({
      id: "adm_1",
      name: "Admin One",
      email: "admin1@aipp.org.pk",
      passwordHash: initialHash,
      role: AdminRole.SUPER_ADMIN,
      status: AdminStatus.ACTIVE,
      failedLoginAttempts: 3,
      lockedUntil: new Date(Date.now() + 60_000),
    });
    db.sessions.push(
      { id: "s1", adminUserId: "adm_1", tokenHash: "h1", expiresAt: new Date(Date.now() + 100_000), revokedAt: null },
      { id: "s2", adminUserId: "adm_1", tokenHash: "h2", expiresAt: new Date(Date.now() + 100_000), revokedAt: null }
    );

    const badFormat = await confirmAdminPasswordReset(
      { rawToken: "not-a-valid-token", newPassword: "NextStrong#Password2026" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(badFormat.success, false);
    assert.equal(badFormat.status, 400);

    await requestAdminPasswordReset(
      { email: "admin1@aipp.org.pk" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    const expiredRawToken = extractTokenFromEmail(db.outbox[0].textBody);
    db.tokens[0].expiresAt = new Date(Date.now() - 1000);

    const expiredRes = await confirmAdminPasswordReset(
      { rawToken: expiredRawToken, newPassword: "NextStrong#Password2026" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(expiredRes.success, false);
    assert.equal(expiredRes.status, 410);
    assert.equal(db.sessions.filter((s) => s.revokedAt === null).length, 2);

    // Issue fresh active reset token and race two concurrent confirmations
    await requestAdminPasswordReset(
      { email: "admin1@aipp.org.pk" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    const freshToken = extractTokenFromEmail(db.outbox[1].textBody);

    const [r1, r2] = await Promise.all([
      confirmAdminPasswordReset(
        { rawToken: freshToken, newPassword: "RotatedStrong#Pass2026" },
        { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
      ),
      confirmAdminPasswordReset(
        { rawToken: freshToken, newPassword: "Competing#Pass2026!" },
        { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
      ),
    ]);

    const winners = [r1, r2].filter((r) => r.success);
    const losers = [r1, r2].filter((r) => !r.success);
    assert.equal(winners.length, 1, "Only one concurrent reset request may succeed");
    assert.equal(losers.length, 1);
    assert.equal(losers[0].status, 409);

    // Replay same token again after consumption
    const replay = await confirmAdminPasswordReset(
      { rawToken: freshToken, newPassword: "Another#Pass2026!" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(replay.success, false);
    assert.equal(replay.status, 400);

    // Verify sessions invalidated, lockout cleared, and notification sent
    assert.equal(db.sessions.filter((s) => s.revokedAt === null).length, 0);
    assert.equal(db.users[0].failedLoginAttempts, 0);
    assert.equal(db.users[0].lockedUntil, null);
    assert.ok(await bcrypt.compare("RotatedStrong#Pass2026", db.users[0].passwordHash));
    assert.equal(db.outbox.filter((o) => o.category === "ADMIN_PASSWORD_CHANGED_NOTICE").length, 1);
  });

  await testCase("Change password: verifies current password, updates hash, revokes sessions, notifies & audits cleanly", async () => {
    const db = new InMemorySecurityDb();
    db.users.push({
      id: "adm_cp",
      name: "CMS Editor",
      email: "cms@aipp.org.pk",
      passwordHash: initialHash,
      role: AdminRole.EDITOR,
      status: AdminStatus.ACTIVE,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    db.sessions.push(
      { id: "curr_s", adminUserId: "adm_cp", tokenHash: "ch1", expiresAt: new Date(Date.now() + 100_000), revokedAt: null },
      { id: "other_s", adminUserId: "adm_cp", tokenHash: "ch2", expiresAt: new Date(Date.now() + 100_000), revokedAt: null }
    );

    const wrong = await changeAdminPassword(
      { adminUserId: "adm_cp", currentPassword: "WrongPassword#1", newPassword: "NewStrong#Password99" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(wrong.success, false);
    assert.equal(wrong.status, 401);
    assert.equal(db.sessions.filter((s) => s.revokedAt === null).length, 2);

    const ok = await changeAdminPassword(
      { adminUserId: "adm_cp", currentPassword: initialPassword, newPassword: "UpdatedStrong#Pass99" },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(ok.success, true);
    assert.equal(ok.requiresReauth, true);
    assert.equal(db.sessions.filter((s) => s.revokedAt === null).length, 0);
    assert.ok(await bcrypt.compare("UpdatedStrong#Pass99", db.users[0].passwordHash));
    assert.equal(db.outbox.length, 1);
    assert.equal(db.outbox[0].recipientEmail, "cms@aipp.org.pk");
    assert.ok(!JSON.stringify(db.auditLogs).includes(initialPassword));
    assert.ok(!JSON.stringify(db.auditLogs).includes("UpdatedStrong#Pass99"));

    // Confirm cookie clearing wrapper clears session cookie on success
    const httpResp = buildSecurityResultResponse(ok, { clearCookieOnSuccess: true });
    const setCookie = httpResp.headers.get("set-cookie") || "";
    assert.ok(setCookie.includes("aipp_admin_session=;"), "Session cookie must be cleared after password change");
  });

  await testCase("Change email: duplicate email rejected generically without notifying target; pending email separated", async () => {
    const db = new InMemorySecurityDb();
    db.users.push(
      {
        id: "adm_a",
        name: "Admin A",
        email: "alpha@aipp.org.pk",
        passwordHash: initialHash,
        role: AdminRole.EDITOR,
        status: AdminStatus.ACTIVE,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      {
        id: "adm_b",
        name: "Admin B",
        email: "beta@aipp.org.pk",
        passwordHash: initialHash,
        role: AdminRole.INQUIRY_MANAGER,
        status: AdminStatus.ACTIVE,
        failedLoginAttempts: 0,
        lockedUntil: null,
      }
    );

    const dup = await requestAdminEmailChange(
      { adminUserId: "adm_a", newEmail: "BETA@aipp.org.pk", currentPassword: initialPassword },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(dup.success, false);
    assert.equal(dup.status, 400);
    assert.ok(!dup.error?.toLowerCase().includes("admin b"));
    assert.ok(!dup.error?.toLowerCase().includes("already assigned"));
    assert.equal(db.outbox.length, 0);
    assert.equal(db.tokens.length, 0);
    assert.equal(db.users[0].email, "alpha@aipp.org.pk");

    const reqOk = await requestAdminEmailChange(
      { adminUserId: "adm_a", newEmail: "alpha-updated@aipp.org.pk", currentPassword: initialPassword },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(reqOk.success, true);
    assert.equal(db.users[0].email, "alpha@aipp.org.pk", "Active email must NOT change prior to verification");
    assert.equal(db.tokens[0].pendingEmail, "alpha-updated@aipp.org.pk");
    assert.equal(db.outbox.length, 2, "Must notify both new (verify link) and old (security alert) addresses");
    assert.ok(db.outbox.some((o) => o.recipientEmail === "alpha-updated@aipp.org.pk" && o.category === "ADMIN_EMAIL_CHANGE_VERIFY"));
    assert.ok(db.outbox.some((o) => o.recipientEmail === "alpha@aipp.org.pk" && o.category === "ADMIN_EMAIL_CHANGE_ALERT"));
  });

  await testCase("Verify email change: rejects wrong account, expired, concurrent replay; updates email & revokes sessions", async () => {
    const db = new InMemorySecurityDb();
    db.users.push(
      {
        id: "adm_a",
        name: "Admin A",
        email: "alpha@aipp.org.pk",
        passwordHash: initialHash,
        role: AdminRole.EDITOR,
        status: AdminStatus.ACTIVE,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      {
        id: "adm_b",
        name: "Admin B",
        email: "beta@aipp.org.pk",
        passwordHash: initialHash,
        role: AdminRole.INQUIRY_MANAGER,
        status: AdminStatus.ACTIVE,
        failedLoginAttempts: 0,
        lockedUntil: null,
      }
    );
    db.sessions.push({
      id: "sess_a",
      adminUserId: "adm_a",
      tokenHash: "ha1",
      expiresAt: new Date(Date.now() + 100_000),
      revokedAt: null,
    });

    await requestAdminEmailChange(
      { adminUserId: "adm_a", newEmail: "alpha-new@aipp.org.pk", currentPassword: initialPassword },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    const verifyMail = db.outbox.find((o) => o.category === "ADMIN_EMAIL_CHANGE_VERIFY")!;
    const rawVerifyToken = extractTokenFromEmail(verifyMail.textBody);

    // Wrong account verification must return 403 and keep token unconsumed
    const wrongAcct = await verifyAdminEmailChange(
      { authenticatedAdminUserId: "adm_b", rawToken: rawVerifyToken },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(wrongAcct.success, false);
    assert.equal(wrongAcct.status, 403);
    assert.equal(db.tokens[0].usedAt, null, "Wrong-account attempt must not mark token used");
    assert.equal(db.users[0].email, "alpha@aipp.org.pk");

    // Concurrent verification race for owning admin
    const [v1, v2] = await Promise.all([
      verifyAdminEmailChange(
        { authenticatedAdminUserId: "adm_a", rawToken: rawVerifyToken },
        { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
      ),
      verifyAdminEmailChange(
        { authenticatedAdminUserId: "adm_a", rawToken: rawVerifyToken },
        { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
      ),
    ]);
    assert.equal([v1, v2].filter((x) => x.success).length, 1);
    assert.equal([v1, v2].filter((x) => !x.success).length, 1);
    assert.equal(db.users[0].email, "alpha-new@aipp.org.pk");
    assert.equal(db.sessions[0].revokedAt !== null, true);

    const completionNotices = db.outbox.filter((o) => o.category === "ADMIN_EMAIL_CHANGED_NOTICE");
    assert.equal(completionNotices.length, 2, "Must notify both old and new email addresses after verification");
    assert.ok(completionNotices.some((o) => o.recipientEmail === "alpha@aipp.org.pk"));
    assert.ok(completionNotices.some((o) => o.recipientEmail === "alpha-new@aipp.org.pk"));

    // Replay consumed email token
    const replay = await verifyAdminEmailChange(
      { authenticatedAdminUserId: "adm_a", rawToken: rawVerifyToken },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(replay.success, false);
    assert.equal(replay.status, 400);

    // Expired email change token
    await requestAdminEmailChange(
      { adminUserId: "adm_a", newEmail: "alpha-third@aipp.org.pk", currentPassword: initialPassword },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    const secondTokRecord = db.tokens[1];
    secondTokRecord.expiresAt = new Date(Date.now() - 5000);
    const secondVerifyMail = db.outbox.filter((o) => o.category === "ADMIN_EMAIL_CHANGE_VERIFY")[1];
    const expiredVerifyToken = extractTokenFromEmail(secondVerifyMail.textBody);
    const expiredVerify = await verifyAdminEmailChange(
      { authenticatedAdminUserId: "adm_a", rawToken: expiredVerifyToken },
      { db: db.client(), enqueueEmailFn: (i) => db.enqueueEmail(i), baseUrl: "https://aipp.org.pk" }
    );
    assert.equal(expiredVerify.success, false);
    assert.equal(expiredVerify.status, 410);
    assert.equal(db.users[0].email, "alpha-new@aipp.org.pk");
  });

  await testCase("Transaction rollback: email outbox failure rolls back credential updates safely", async () => {
    const db = new InMemorySecurityDb();
    db.users.push({
      id: "adm_tx",
      name: "Tx Admin",
      email: "tx@aipp.org.pk",
      passwordHash: initialHash,
      role: AdminRole.EDITOR,
      status: AdminStatus.ACTIVE,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    db.sessions.push({
      id: "sess_tx",
      adminUserId: "adm_tx",
      tokenHash: "htx",
      expiresAt: new Date(Date.now() + 100_000),
      revokedAt: null,
    });

    await assert.rejects(() =>
      changeAdminPassword(
        { adminUserId: "adm_tx", currentPassword: initialPassword, newPassword: "TxNew#Password2026" },
        {
          db: db.client(),
          enqueueEmailFn: async () => {
            throw new Error("Simulated outbox persistence error");
          },
          baseUrl: "https://aipp.org.pk",
        }
      )
    );

    assert.equal(db.users[0].passwordHash, initialHash, "Password hash must roll back on enqueue failure");
    assert.equal(db.sessions[0].revokedAt, null, "Session revocation must roll back cleanly");
  });

  await testCase("Validation schemas reject weak passwords, mismatches, and malformed emails", () => {
    assert.equal(forgotPasswordSchema.safeParse({ email: "invalid-email" }).success, false);
    assert.equal(
      resetPasswordSchema.safeParse({
        token: "a".repeat(64),
        newPassword: "weak",
        confirmPassword: "weak",
      }).success,
      false
    );
    assert.equal(
      changePasswordSchema.safeParse({
        currentPassword: "Old#Password123",
        newPassword: "NewStrong#Password123",
        confirmPassword: "Different#Password123",
      }).success,
      false
    );
    assert.equal(
      changeEmailSchema.safeParse({ newEmail: "bad-email", currentPassword: "x" }).success,
      false
    );
  });

  await testCase("HTTP routes reject GET requests (405), cross-origin CSRF (403), and unauthenticated requests (401)", async () => {
    assert.equal((await forgotGet()).status, 405);
    assert.equal((await resetGet()).status, 405);
    assert.equal((await changePwdGet()).status, 405);
    assert.equal((await changeEmailGet()).status, 405);
    assert.equal((await verifyEmailGet()).status, 405);

    const evilPost = (url: string) =>
      new Request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "aipp.org.pk",
          Origin: "https://evil-attacker.example",
        },
        body: JSON.stringify({}),
      });

    assert.equal((await resetPost(evilPost("https://aipp.org.pk/api/auth/reset-password"))).status, 403);
    assert.equal((await changePwdPost(evilPost("https://aipp.org.pk/api/auth/change-password"))).status, 403);
    assert.equal((await changeEmailPost(evilPost("https://aipp.org.pk/api/auth/change-email"))).status, 403);
    assert.equal((await verifyEmailPost(evilPost("https://aipp.org.pk/api/auth/verify-email-change"))).status, 403);

    const unauthPost = (url: string) =>
      new Request(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "localhost:3000",
          Origin: "http://localhost:3000",
        },
        body: JSON.stringify({}),
      });

    assert.equal((await changePwdPost(unauthPost("http://localhost:3000/api/auth/change-password"))).status, 401);
    assert.equal((await changeEmailPost(unauthPost("http://localhost:3000/api/auth/change-email"))).status, 401);
    assert.equal((await verifyEmailPost(unauthPost("http://localhost:3000/api/auth/verify-email-change"))).status, 401);

    const mockCounts = new Map<string, number>();
    const mockRateLimiter = async (key: string, maxPoints: number) => {
      const next = (mockCounts.get(key) || 0) + 1;
      mockCounts.set(key, next);
      return {
        allowed: next <= maxPoints,
        remaining: Math.max(0, maxPoints - next),
        retryAfterSeconds: next <= maxPoints ? undefined : 900,
      };
    };

    for (let i = 0; i < 3; i++) {
      const okLimit = await enforceRateLimitBucket("forgot_pwd_target:hash", 3, 900, "Too many", mockRateLimiter);
      assert.equal(okLimit, null);
    }
    const blockedLimit = await enforceRateLimitBucket("forgot_pwd_target:hash", 3, 900, "Too many", mockRateLimiter);
    assert.ok(blockedLimit !== null);
    assert.equal(blockedLimit.status, 429);
    assert.equal(blockedLimit.headers.get("retry-after"), "900");
  });

  await testCase("Canonical SITE_URL and AdminLayout guard boundaries behave securely", () => {
    const origEnv = process.env.NODE_ENV;
    const origSite = process.env.SITE_URL;
    const mutable = process.env as Record<string, string | undefined>;
    try {
      mutable.NODE_ENV = "production";
      mutable.SITE_URL = "http://insecure.aipp.org.pk";
      assert.throws(() => getCanonicalSecurityBaseUrl(), /HTTPS/);

      mutable.SITE_URL = "https://preview-abc.vercel.app";
      assert.throws(() => getCanonicalSecurityBaseUrl(), /preview/);

      mutable.SITE_URL = "https://aipp.org.pk";
      assert.equal(getCanonicalSecurityBaseUrl(), "https://aipp.org.pk");
    } finally {
      if (origEnv === undefined) delete mutable.NODE_ENV;
      else mutable.NODE_ENV = origEnv;
      if (origSite === undefined) delete mutable.SITE_URL;
      else mutable.SITE_URL = origSite;
    }

    assert.deepEqual(
      evaluateAdminLayoutGuard({ currentPath: "/admin/forgot-password", user: null }),
      { action: "BYPASS_LOGIN" }
    );
    assert.deepEqual(
      evaluateAdminLayoutGuard({ currentPath: "/admin/reset-password", user: null }),
      { action: "BYPASS_LOGIN" }
    );
    assert.deepEqual(
      evaluateAdminLayoutGuard({ currentPath: "/admin/account", user: null }),
      { action: "REDIRECT", destination: "/admin/login?from=%2Fadmin%2Faccount" }
    );
    assert.deepEqual(
      evaluateAdminLayoutGuard({ currentPath: "/admin/verify-email-change", user: null }),
      { action: "REDIRECT", destination: "/admin/login?from=%2Fadmin%2Fverify-email-change" }
    );
  });

  console.log(`\nALL ${passed}/${passed} ADMIN ACCOUNT SECURITY TESTS PASSED!`);
}

runSuite().catch((err) => {
  console.error("Phase 8.9.7 Account Security Suite Failed:", err);
  process.exit(1);
});
