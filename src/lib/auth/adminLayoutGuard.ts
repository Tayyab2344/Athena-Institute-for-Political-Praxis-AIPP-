import { AdminStatus } from "@prisma/client";
import { SafeAdminUser } from "./session";

export type AdminLayoutDecision =
  | { action: "BYPASS_LOGIN" }
  | { action: "ALLOW"; user: SafeAdminUser }
  | { action: "REDIRECT"; destination: string };

export function evaluateAdminLayoutGuard(params: {
  currentPath: string;
  user: SafeAdminUser | null;
}): AdminLayoutDecision {
  const path = (params.currentPath || "").trim();
  if (
    path === "/admin/login" ||
    path.startsWith("/admin/login/") ||
    path === "/admin/forgot-password" ||
    path === "/admin/reset-password"
  ) {
    return { action: "BYPASS_LOGIN" };
  }

  if (!params.user) {
    const safeFrom =
      path.startsWith("/admin") && !path.startsWith("/admin/login") ? path : "";
    const fromParam = safeFrom ? `?from=${encodeURIComponent(safeFrom)}` : "";
    return { action: "REDIRECT", destination: `/admin/login${fromParam}` };
  }

  if (params.user.status !== AdminStatus.ACTIVE) {
    return { action: "REDIRECT", destination: "/admin/login?error=account_unavailable" };
  }

  return { action: "ALLOW", user: params.user };
}

