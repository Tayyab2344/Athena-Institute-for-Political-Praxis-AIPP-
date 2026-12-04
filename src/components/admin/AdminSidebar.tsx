"use client";

import { useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Inbox,
  FileText,
  BookOpen,
  PenSquare,
  Layers,
  Image as ImageIcon,
  Mail,
  ChevronLeft,
  ChevronRight,
  X,
  ExternalLink,
  Plus,
  List,
  Users,
  GraduationCap,
  Calendar,
  ArrowRightLeft,
  ShieldCheck,
  ClipboardList,
} from "lucide-react";
import { AdminRole } from "@prisma/client";
import { SafeAdminUser } from "@/lib/auth/session";

export type NavSectionGroup = "overview" | "editorial" | "site" | "operations";

export interface NavModuleItem {
  id: string;
  group: NavSectionGroup;
  label: string;
  shortLabel?: string;
  href: string;
  icon: React.ElementType;
  roles: AdminRole[];
  subLinks?: { label: string; href: string; icon?: React.ElementType }[];
}

const GROUP_LABELS: Record<NavSectionGroup, string> = {
  overview: "Overview",
  editorial: "Editorial & Programs",
  site: "Site & Audience",
  operations: "Operations",
};

const GROUP_ORDER: NavSectionGroup[] = ["overview", "editorial", "site", "operations"];

export const ADMIN_MODULES: NavModuleItem[] = [
  {
    id: "dashboard",
    group: "overview",
    label: "Dashboard",
    shortLabel: "Home",
    href: "/admin",
    icon: LayoutDashboard,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR, AdminRole.INQUIRY_MANAGER],
  },
  {
    id: "perspectives",
    group: "editorial",
    label: "Perspectives",
    shortLabel: "Perspectives",
    href: "/admin/perspectives",
    icon: PenSquare,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR],
    subLinks: [
      { label: "All Perspectives", href: "/admin/perspectives", icon: List },
      { label: "New Perspective", href: "/admin/perspectives/new", icon: Plus },
    ],
  },
  {
    id: "programs",
    group: "editorial",
    label: "Programs",
    shortLabel: "Programs",
    href: "/admin/programs",
    icon: Layers,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR],
    subLinks: [
      { label: "All Programs", href: "/admin/programs", icon: List },
      { label: "New Program", href: "/admin/programs/new", icon: Plus },
    ],
  },
  {
    id: "events",
    group: "editorial",
    label: "Events",
    shortLabel: "Events",
    href: "/admin/events",
    icon: Calendar,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR],
    subLinks: [
      { label: "All Events", href: "/admin/events", icon: List },
      { label: "New Event", href: "/admin/events/new", icon: Plus },
    ],
  },
  {
    id: "publications",
    group: "editorial",
    label: "Publications",
    shortLabel: "Publications",
    href: "/admin/publications",
    icon: FileText,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR],
    subLinks: [
      { label: "All Publications", href: "/admin/publications", icon: List },
      { label: "New Publication", href: "/admin/publications/new", icon: Plus },
    ],
  },
  {
    id: "journals",
    group: "editorial",
    label: "Journals",
    shortLabel: "Journals",
    href: "/admin/journals",
    icon: BookOpen,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR],
    subLinks: [
      { label: "All Journals", href: "/admin/journals", icon: List },
      { label: "New Journal", href: "/admin/journals/new", icon: Plus },
    ],
  },
  {
    id: "authors",
    group: "editorial",
    label: "Authors",
    shortLabel: "Authors",
    href: "/admin/authors",
    icon: GraduationCap,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR],
    subLinks: [
      { label: "All Authors", href: "/admin/authors", icon: List },
      { label: "New Author", href: "/admin/authors/new", icon: Plus },
    ],
  },
  {
    id: "content",
    group: "site",
    label: "Website Content",
    shortLabel: "Content",
    href: "/admin/content",
    icon: FileText,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR],
    subLinks: [
      { label: "All Sections", href: "/admin/content", icon: List },
      { label: "New Section", href: "/admin/content/new", icon: Plus },
    ],
  },
  {
    id: "redirects",
    group: "site",
    label: "URL Redirects",
    shortLabel: "Redirects",
    href: "/admin/redirects",
    icon: ArrowRightLeft,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR],
  },
  {
    id: "media",
    group: "site",
    label: "Media Library",
    shortLabel: "Media",
    href: "/admin/media",
    icon: ImageIcon,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR],
  },
  {
    id: "subscribers",
    group: "site",
    label: "Subscribers",
    shortLabel: "Subscribers",
    href: "/admin/subscribers",
    icon: Users,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.INQUIRY_MANAGER],
  },
  {
    id: "inquiries",
    group: "operations",
    label: "Inquiries",
    shortLabel: "Inquiries",
    href: "/admin/inquiries",
    icon: Inbox,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.INQUIRY_MANAGER],
  },
  {
    id: "forms",
    group: "operations",
    label: "Forms & Surveys",
    shortLabel: "Forms",
    href: "/admin/forms",
    icon: ClipboardList,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR, AdminRole.INQUIRY_MANAGER],
    subLinks: [
      { label: "All Forms", href: "/admin/forms", icon: List },
      { label: "Create Form", href: "/admin/forms/new", icon: Plus },
    ],
  },
  {
    id: "email",
    group: "operations",
    label: "Email & SMTP",
    shortLabel: "Email",
    href: "/admin/email",
    icon: Mail,
    roles: [AdminRole.SUPER_ADMIN],
  },
  {
    id: "account",
    group: "operations",
    label: "Account Security",
    shortLabel: "Account",
    href: "/admin/account",
    icon: ShieldCheck,
    roles: [AdminRole.SUPER_ADMIN, AdminRole.EDITOR, AdminRole.INQUIRY_MANAGER],
  },
];

interface AdminSidebarProps {
  user: SafeAdminUser;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export default function AdminSidebar({
  user,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: AdminSidebarProps) {
  const pathname = usePathname();

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && mobileOpen) {
        onCloseMobile();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const visibleModules = ADMIN_MODULES.filter((m) =>
    m.roles.includes(user.role)
  );

  const isModuleActive = (item: NavModuleItem) => {
    if (item.href === "/admin") {
      return pathname === "/admin";
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const renderNavContent = (isMobileView = false) => {
    const isNarrow = !isMobileView && collapsed;

    return (
      <div className="flex flex-col h-full bg-[#081D2E] text-slate-200 select-none border-r border-white/10">
        <div className="h-14 flex items-center justify-between px-3.5 border-b border-white/10 shrink-0">
          <Link
            href="/admin"
            className="flex items-center gap-2.5 group focus:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] rounded-lg p-1 min-w-0"
            title="AIPP Executive Administration Console"
          >
            <div className="relative w-7 h-7 rounded-md bg-white flex items-center justify-center overflow-hidden shrink-0 ring-1 ring-[#B09C4B]/50">
              <Image
                src="/logo.png"
                alt="AIPP Logo"
                width={24}
                height={24}
                className="object-contain"
                priority
              />
            </div>
            {(!isNarrow || isMobileView) && (
              <div className="flex flex-col leading-tight overflow-hidden">
                <span className="font-serif text-[13px] font-semibold tracking-wide text-white truncate">
                  AIPP Console
                </span>
                <span className="text-[9px] font-sans uppercase tracking-[0.16em] text-[#B09C4B] truncate">
                  Editorial Workspace
                </span>
              </div>
            )}
          </Link>

          {!isMobileView ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:flex items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              {collapsed ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronLeft className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onCloseMobile}
              title="Close navigation"
              aria-label="Close navigation"
              className="lg:hidden flex items-center justify-center w-8 h-8 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav
          aria-label="Admin Navigation"
          className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4 focus:outline-hidden"
        >
          {GROUP_ORDER.map((groupKey) => {
            const items = visibleModules.filter((m) => m.group === groupKey);
            if (items.length === 0) return null;

            return (
              <div key={groupKey} className="space-y-0.5">
                {(!isNarrow || isMobileView) && (
                  <div className="px-2.5 pb-1 text-[10px] font-sans font-semibold uppercase tracking-[0.14em] text-slate-400/80">
                    {GROUP_LABELS[groupKey]}
                  </div>
                )}
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = isModuleActive(item);
                  const hasActiveSublinks =
                    active && item.subLinks && (!isNarrow || isMobileView);

                  return (
                    <div key={item.id} className="space-y-0.5">
                      <Link
                        href={item.href}
                        title={item.label}
                        aria-current={active ? "page" : undefined}
                        className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] font-sans transition-colors relative group focus:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] ${
                          active
                            ? "bg-[#0D2C49] text-white font-medium shadow-2xs ring-1 ring-white/10"
                            : "text-slate-300/90 hover:text-white hover:bg-white/[0.06]"
                        } ${isNarrow ? "justify-center px-2 py-2" : ""}`}
                      >
                        {active && !isNarrow && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[#B09C4B]"
                          />
                        )}
                        <Icon
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            active
                              ? "text-[#B09C4B]"
                              : "text-slate-400 group-hover:text-slate-200"
                          }`}
                        />
                        {(!isNarrow || isMobileView) && (
                          <span className="truncate flex-1">{item.label}</span>
                        )}
                      </Link>

                      {hasActiveSublinks && item.subLinks && (
                        <div className="ml-4 pl-3 border-l border-white/10 py-0.5 space-y-0.5">
                          {item.subLinks.map((sub) => {
                            const isSubActive = pathname === sub.href;
                            const SubIcon = sub.icon;
                            return (
                              <Link
                                key={sub.href}
                                href={sub.href}
                                aria-current={isSubActive ? "page" : undefined}
                                className={`flex items-center gap-2 px-2 py-1 rounded-md text-xs font-sans transition-colors focus:outline-hidden focus-visible:ring-1 focus-visible:ring-[#B09C4B] ${
                                  isSubActive
                                    ? "text-[#B09C4B] font-medium bg-white/[0.06]"
                                    : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]"
                                }`}
                              >
                                {SubIcon && <SubIcon className="w-3 h-3 shrink-0" />}
                                <span className="truncate">{sub.label}</span>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-white/10 shrink-0 space-y-1.5">
          {(!isNarrow || isMobileView) ? (
            <div className="px-2.5 py-2 rounded-lg bg-white/[0.04] border border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-white font-medium truncate">
                  {user.name}
                </span>
                <span className="text-[9px] font-sans font-semibold text-[#B09C4B] uppercase tracking-wider shrink-0">
                  {user.role.replace("_", " ")}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {user.email}
              </p>
            </div>
          ) : (
            <div
              className="flex items-center justify-center p-2 rounded-lg bg-white/[0.06] text-[#B09C4B] text-[10px] font-bold"
              title={`${user.name} (${user.role})`}
            >
              {user.name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")
                .toUpperCase()}
            </div>
          )}

          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            title="Open Public Website in new tab"
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-sans text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-[#B09C4B] ${
              isNarrow ? "justify-center px-2" : ""
            }`}
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            {(!isNarrow || isMobileView) && (
              <span className="truncate">Open Public Portal</span>
            )}
          </Link>
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ease-out sticky top-0 h-screen z-30 ${
          collapsed ? "w-[68px]" : "w-64"
        }`}
      >
        {renderNavContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#081D2E]/60 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />

          <div className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10">
            {renderNavContent(true)}
          </div>
        </div>
      )}
    </>
  );
}
