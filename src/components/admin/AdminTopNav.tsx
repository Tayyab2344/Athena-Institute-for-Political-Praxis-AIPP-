"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  ChevronDown,
  ChevronRight,
  User,
  ExternalLink,
  ChevronLeft,
  ShieldCheck,
} from "lucide-react";
import { AdminRole } from "@prisma/client";
import { SafeAdminUser } from "@/lib/auth/session";
import AdminLogoutButton from "./AdminLogoutButton";

interface AdminTopNavProps {
  user: SafeAdminUser;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobile: () => void;
}

interface CrumbSegment {
  label: string;
  href?: string;
}

function deriveAdminBreadcrumbs(pathname: string): CrumbSegment[] {
  if (pathname === "/admin") {
    return [{ label: "Overview" }];
  }

  const sectionMap: Array<{ prefix: string; label: string; createLabel: string; editLabel: string }> = [
    { prefix: "/admin/perspectives", label: "Perspectives", createLabel: "New Perspective", editLabel: "Edit Perspective" },
    { prefix: "/admin/programs", label: "Programs", createLabel: "New Program", editLabel: "Edit Program" },
    { prefix: "/admin/events", label: "Events", createLabel: "New Event", editLabel: "Edit Event" },
    { prefix: "/admin/content", label: "Website Content", createLabel: "New Section", editLabel: "Edit Section" },
    { prefix: "/admin/publications", label: "Publications", createLabel: "New Publication", editLabel: "Edit Publication" },
    { prefix: "/admin/authors", label: "Authors", createLabel: "New Author", editLabel: "Edit Author" },
  ];

  for (const section of sectionMap) {
    if (pathname === section.prefix) {
      return [{ label: section.label }];
    }
    if (pathname === `${section.prefix}/new`) {
      return [
        { label: section.label, href: section.prefix },
        { label: section.createLabel },
      ];
    }
    if (pathname.startsWith(`${section.prefix}/`) && pathname.endsWith("/edit")) {
      return [
        { label: section.label, href: section.prefix },
        { label: section.editLabel },
      ];
    }
  }

  if (pathname === "/admin/journals") {
    return [{ label: "Journals" }];
  }
  if (pathname === "/admin/journals/new") {
    return [
      { label: "Journals", href: "/admin/journals" },
      { label: "New Journal" },
    ];
  }
  if (pathname.startsWith("/admin/journals/") && pathname.endsWith("/issues/new")) {
    const journalId = pathname.split("/")[3];
    return [
      { label: "Journals", href: "/admin/journals" },
      { label: "Journal", href: `/admin/journals/${journalId}/edit` },
      { label: "New Issue" },
    ];
  }
  if (pathname.startsWith("/admin/journals/") && pathname.includes("/issues/") && pathname.endsWith("/edit")) {
    const journalId = pathname.split("/")[3];
    return [
      { label: "Journals", href: "/admin/journals" },
      { label: "Journal", href: `/admin/journals/${journalId}/edit` },
      { label: "Edit Issue" },
    ];
  }
  if (pathname.startsWith("/admin/journals/") && pathname.endsWith("/edit")) {
    return [
      { label: "Journals", href: "/admin/journals" },
      { label: "Edit Journal" },
    ];
  }

  if (pathname === "/admin/inquiries") {
    return [{ label: "Inquiries" }];
  }
  if (pathname.startsWith("/admin/inquiries/")) {
    return [
      { label: "Inquiries", href: "/admin/inquiries" },
      { label: "Inquiry Thread" },
    ];
  }
  if (pathname === "/admin/redirects") {
    return [{ label: "URL Redirects" }];
  }
  if (pathname === "/admin/media" || pathname.startsWith("/admin/media/")) {
    return [{ label: "Media Library" }];
  }
  if (pathname === "/admin/subscribers") {
    return [{ label: "Subscribers" }];
  }
  if (pathname === "/admin/email") {
    return [{ label: "Email & SMTP" }];
  }
  if (pathname === "/admin/account") {
    return [{ label: "Account Security" }];
  }
  if (pathname === "/admin/verify-email-change") {
    return [
      { label: "Account Security", href: "/admin/account" },
      { label: "Verify Email Change" },
    ];
  }

  return [{ label: "Workspace" }];
}

export default function AdminTopNav({
  user,
  collapsed,
  onToggleCollapse,
  onOpenMobile,
}: AdminTopNavProps) {
  const pathname = usePathname();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && dropdownOpen) {
        setDropdownOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dropdownOpen]);

  const breadcrumbs = deriveAdminBreadcrumbs(pathname);

  const getRoleBadge = (role: AdminRole) => {
    switch (role) {
      case AdminRole.SUPER_ADMIN:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#B09C4B]/15 text-[#6D5D25] border border-[#B09C4B]/35 text-[10px] font-sans font-semibold uppercase tracking-wider">
            Super Admin
          </span>
        );
      case AdminRole.EDITOR:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#0D2C49]/10 text-[#0D2C49] border border-[#0D2C49]/20 text-[10px] font-sans font-semibold uppercase tracking-wider">
            Editor
          </span>
        );
      case AdminRole.INQUIRY_MANAGER:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-sans font-semibold uppercase tracking-wider">
            Inquiry Mgr
          </span>
        );
      default:
        return null;
    }
  };

  const getInitials = (name: string) => {
    const parts = name.trim().split(" ");
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <header className="sticky top-0 z-20 h-14 bg-white/95 backdrop-blur-xs border-b border-[#D9DEE2] px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobile}
          aria-label="Open navigation sidebar"
          className="lg:hidden p-1.5 rounded-md text-[#64717C] hover:text-[#081D2E] hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden lg:flex p-1.5 rounded-md text-[#64717C] hover:text-[#081D2E] hover:bg-slate-100 transition-colors cursor-pointer"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>

        <span aria-hidden="true" className="hidden lg:block h-4 w-px bg-[#D9DEE2]" />

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs font-sans text-[#64717C] truncate"
        >
          <Link
            href="/admin"
            className="hover:text-[#0D2C49] transition-colors shrink-0 font-medium"
          >
            Console
          </Link>
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <span key={idx} className="flex items-center gap-1.5 truncate">
                <ChevronRight className="w-3.5 h-3.5 text-[#64717C]/45 shrink-0" />
                {crumb.href && !isLast ? (
                  <Link
                    href={crumb.href}
                    className="hover:text-[#0D2C49] hover:underline transition-colors truncate"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    className={
                      isLast
                        ? "text-[#081D2E] font-medium truncate"
                        : "text-[#64717C] truncate"
                    }
                    aria-current={isLast ? "page" : undefined}
                  >
                    {crumb.label}
                  </span>
                )}
              </span>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <Link
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#D9DEE2] hover:border-[#0D2C49]/40 bg-white text-[#243748] hover:text-[#0D2C49] text-xs font-sans font-medium transition-colors"
          title="Open Public Website in new tab"
        >
          <span>View Site</span>
          <ExternalLink className="w-3 h-3 text-[#64717C]" />
        </Link>

        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen((prev) => !prev)}
            aria-expanded={dropdownOpen}
            aria-haspopup="menu"
            className="flex items-center gap-2 p-1 pr-2 rounded-lg hover:bg-slate-100/80 transition-colors cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B]"
          >
            <div className="w-7 h-7 rounded-md bg-[#0D2C49] text-white flex items-center justify-center text-[11px] font-semibold tracking-wider shrink-0">
              {getInitials(user.name)}
            </div>

            <div className="hidden sm:flex flex-col text-left">
              <span className="text-xs font-medium text-[#081D2E] leading-tight truncate max-w-[140px]">
                {user.name}
              </span>
              <span className="text-[10px] text-[#64717C] leading-none">
                {user.role.replace("_", " ")}
              </span>
            </div>

            <ChevronDown
              className={`w-3.5 h-3.5 text-[#64717C] transition-transform duration-150 ${
                dropdownOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {dropdownOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-lg border border-[#D9DEE2] py-1.5 z-50"
            >
              <div className="px-3.5 py-2.5 border-b border-[#D9DEE2]/70">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs font-semibold text-[#081D2E] truncate">
                    {user.name}
                  </p>
                  {getRoleBadge(user.role)}
                </div>
                <p className="text-[11px] text-[#64717C] truncate">
                  {user.email}
                </p>
              </div>

              <div className="py-1">
                <Link
                  href="/admin"
                  onClick={() => setDropdownOpen(false)}
                  className="w-full text-left px-3.5 py-1.5 text-xs text-[#081D2E] hover:bg-[#F7F7F7] flex items-center gap-2 transition-colors"
                >
                  <User className="w-3.5 h-3.5 text-[#64717C]" />
                  <span>Overview</span>
                </Link>

                <Link
                  href="/admin/account"
                  onClick={() => setDropdownOpen(false)}
                  className="w-full text-left px-3.5 py-1.5 text-xs text-[#081D2E] hover:bg-[#F7F7F7] flex items-center gap-2 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#64717C]" />
                  <span>Account Security</span>
                </Link>

                <Link
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setDropdownOpen(false)}
                  className="w-full text-left px-3.5 py-1.5 text-xs text-[#081D2E] hover:bg-[#F7F7F7] flex items-center gap-2 transition-colors md:hidden"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#64717C]" />
                  <span>Open Public Portal</span>
                </Link>
              </div>

              <div className="border-t border-[#D9DEE2]/70 pt-1">
                <AdminLogoutButton
                  variant="dropdown"
                  onLogoutStart={() => setDropdownOpen(false)}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
