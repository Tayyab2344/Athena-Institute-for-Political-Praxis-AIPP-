"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { usePathname } from "next/navigation";
import { SafeAdminUser } from "@/lib/auth/session";
import AdminSidebar from "./AdminSidebar";
import AdminTopNav from "./AdminTopNav";

interface AdminShellProps {
  user: SafeAdminUser;
  children: React.ReactNode;
}

export default function AdminShell({ user, children }: AdminShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const prevPathRef = useRef(pathname);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = localStorage.getItem("aipp_admin_sidebar_collapsed");
        if (saved === "true") {
          setCollapsed(true);
        }
      } catch {
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      setMobileOpen(false);
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [pathname]);

  const handleToggleCollapse = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("aipp_admin_sidebar_collapsed", String(next));
      } catch {
      }
      return next;
    });
  }, []);

  const handleCloseMobile = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const handleOpenMobile = useCallback(() => {
    setMobileOpen(true);
  }, []);

  return (
    <div className="min-h-screen bg-[#F7F7F7] flex text-[#081D2E] font-sans antialiased selection:bg-[#B09C4B]/20 selection:text-[#081D2E]">
      <AdminSidebar
        user={user}
        collapsed={collapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={handleCloseMobile}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <AdminTopNav
          user={user}
          collapsed={collapsed}
          onToggleCollapse={handleToggleCollapse}
          onOpenMobile={handleOpenMobile}
        />

        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>

        <footer className="border-t border-[#D9DEE2] bg-white/80 py-3 px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-sans text-[#64717C]">
          <span>Athena Institute for Political Praxis · Executive CMS</span>
          <span>Authenticated Operational Workspace</span>
        </footer>
      </div>
    </div>
  );
}
