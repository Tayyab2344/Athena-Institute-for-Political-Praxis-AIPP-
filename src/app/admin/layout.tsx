import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAdminSessionFromCookies } from "@/lib/auth/session";
import { evaluateAdminLayoutGuard } from "@/lib/auth/adminLayoutGuard";
import AdminShell from "@/components/admin/AdminShell";

export const metadata = {
  title: "AIPP Admin Console | Athena Institute for Political Praxis",
  description: "Executive Content Management System and Administration Console for AIPP.",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/logo.png", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [
      { url: "/logo.png" },
    ],
  },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headersList = await headers();
  const currentPath = headersList.get("x-admin-path") || "";

  const sessionData = await getAdminSessionFromCookies();
  const guard = evaluateAdminLayoutGuard({
    currentPath,
    user: sessionData?.user ?? null
  });

  if (guard.action === "BYPASS_LOGIN") {
    return <>{children}</>;
  }

  if (guard.action === "REDIRECT") {
    redirect(guard.destination);
  }

  return <AdminShell user={guard.user}>{children}</AdminShell>;
}
