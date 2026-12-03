import { redirect } from "next/navigation";
import { AdminSecurityTokenType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { obfuscateEmailAddress } from "@/lib/auth/account-security";
import AdminAccountClient from "@/components/admin/account/AdminAccountClient";

export const dynamic = "force-dynamic";

export default async function AdminAccountPage() {
  const sessionData = await getAdminSessionFromCookies();
  if (!sessionData) {
    redirect("/admin/login?from=/admin/account");
  }

  const pendingToken = await prisma.adminSecurityToken.findFirst({
    where: {
      adminUserId: sessionData.user.id,
      type: AdminSecurityTokenType.EMAIL_CHANGE,
      usedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: {
      pendingEmail: true,
      expiresAt: true,
    },
  });

  return (
    <AdminAccountClient
      account={{
        id: sessionData.user.id,
        name: sessionData.user.name,
        email: sessionData.user.email,
        role: sessionData.user.role,
        lastLoginAt: sessionData.user.lastLoginAt
          ? sessionData.user.lastLoginAt.toISOString()
          : null,
        pendingEmailChange:
          pendingToken && pendingToken.pendingEmail
            ? {
                maskedEmail: obfuscateEmailAddress(pendingToken.pendingEmail),
                expiresAt: pendingToken.expiresAt.toISOString(),
              }
            : null,
      }}
    />
  );
}

