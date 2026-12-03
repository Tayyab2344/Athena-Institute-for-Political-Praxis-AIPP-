-- CreateEnum
CREATE TYPE "AdminSecurityTokenType" AS ENUM ('PASSWORD_RESET', 'EMAIL_CHANGE');

-- CreateTable
CREATE TABLE "AdminSecurityToken" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "type" "AdminSecurityTokenType" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "pendingEmail" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "requestedByIpHash" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminSecurityToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT,
    "action" TEXT NOT NULL,
    "ipHash" TEXT,
    "userAgent" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminSecurityToken_tokenHash_key" ON "AdminSecurityToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AdminSecurityToken_adminUserId_type_idx" ON "AdminSecurityToken"("adminUserId", "type");

-- CreateIndex
CREATE INDEX "AdminSecurityToken_expiresAt_idx" ON "AdminSecurityToken"("expiresAt");

-- CreateIndex
CREATE INDEX "AdminSecurityToken_pendingEmail_idx" ON "AdminSecurityToken"("pendingEmail");

-- CreateIndex
CREATE INDEX "AdminAuditLog_adminUserId_createdAt_idx" ON "AdminAuditLog"("adminUserId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_action_createdAt_idx" ON "AdminAuditLog"("action", "createdAt");

-- AddForeignKey
ALTER TABLE "AdminSecurityToken" ADD CONSTRAINT "AdminSecurityToken_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

