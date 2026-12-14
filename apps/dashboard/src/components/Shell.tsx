"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BookOpen,
  Check,
  ChevronsUpDown,
  Copy,
  Database,
  FolderGit2,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plug,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { apiFetch, getAuthToken, Project, setAuthToken } from "@/lib/api";
import { useTheme } from "./ThemeProvider";

export function CodeBlock({ code, language = "ts" }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="relative rounded-[14px] border border-border bg-surface overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-elevated text-xs text-textSecondary">
        <span className="font-mono uppercase tracking-wider text-[11px] font-semibold">{language}</span>
        <button
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full hover:bg-surface hover:text-textPrimary transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-xs font-mono text-textPrimary leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function StatusBadge({
  status,
  label,
}: {
  status: "success" | "warning" | "danger" | "neutral";
  label: string;
}) {
  const styles = {
    success: "bg-[var(--success-soft)] text-success border-success/30",
    warning: "bg-warning/15 text-warning border-warning/30",
    danger: "bg-[var(--danger-soft)] text-danger border-danger/30",
    neutral: "bg-elevated text-textSecondary border-border",
  }[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${styles}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-[18px] border border-dashed border-border bg-surface">
      <div className="w-12 h-12 rounded-[14px] bg-[var(--accent-soft)] text-accent flex items-center justify-center mb-3.5">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-semibold text-textPrimary">{title}</h3>
      <p className="text-xs text-textSecondary mt-1.5 max-w-sm leading-relaxed">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function AppShell({
  children,
  projectId,
  projectName,
  title,
}: {
  children: React.ReactNode;
  projectId?: string;
  projectName?: string;
  title?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  useEffect(() => {
    if (!getAuthToken()) return;
    apiFetch<Project[]>("/api/v1/projects")
      .then(setProjects)
      .catch(() => {});
  }, [projectId]);

  const globalNav = [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/projects", label: "Projects", icon: FolderGit2 },
    { href: "/integrations", label: "Google Drive", icon: Plug },
    { href: "/docs", label: "Docs", icon: BookOpen },
    { href: "/settings", label: "Settings", icon: Settings },
  ];

  const projectNav = projectId
    ? [
        { href: `/projects/${projectId}`, label: "Overview", icon: LayoutDashboard },
        { href: `/projects/${projectId}/database`, label: "Database", icon: Database },
        { href: `/projects/${projectId}/storage`, label: "Storage", icon: HardDrive },
        { href: `/projects/${projectId}/keys`, label: "API Keys", icon: KeyRound },
        { href: `/projects/${projectId}/logs`, label: "Activity", icon: Activity },
      ]
    : [];

  const handleLogout = async () => {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // Ignore error on logout
    }
    setAuthToken(null);
    router.push("/login");
  };

  const navItems = projectNav.length > 0 ? projectNav : globalNav;

  return (
    <div className="min-h-screen flex flex-col text-textPrimary selection:bg-[var(--accent-soft)] selection:text-accent">
      {/* Smart_Spend Style Top Glassmorphic Sticky Navigation */}
      <nav className="border-b border-border bg-surface sticky top-0 z-40 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden p-1.5 rounded-full hover:bg-elevated text-textSecondary hover:text-textPrimary"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[12px] bg-[var(--accent-soft)] border border-border flex items-center justify-center shadow-sm">
                <Database className="w-4 h-4 text-accent" />
              </div>
              <span className="font-semibold text-[17px] tracking-tight">StorX</span>
            </Link>
          </div>

          {/* Center Pill Links */}
          <div className="hidden md:flex items-center space-x-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-4 py-2 text-[13px] font-medium rounded-full transition-colors ${
                    active
                      ? "bg-elevated text-textPrimary"
                      : "text-textSecondary hover:text-textPrimary hover:bg-elevated"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          {/* Right Controls: Project Switcher Pill, Theme Toggle, Sign Out */}
          <div className="flex items-center gap-2">
            {projects.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSwitcherOpen((v) => !v)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-elevated border border-border hover:border-accent text-[12px] font-semibold text-textPrimary transition-all"
                >
                  <FolderGit2 className="w-3.5 h-3.5 text-accent" />
                  <span className="max-w-[110px] truncate hidden sm:inline">
                    {projectName ||
                      projects.find((p) => p.id === projectId)?.name ||
                      "Projects"}
                  </span>
                  <ChevronsUpDown className="w-3.5 h-3.5 text-textSecondary" />
                </button>
                {switcherOpen && (
                  <div className="absolute right-0 mt-2 w-56 rounded-[14px] border border-border bg-surface backdrop-blur-xl shadow-lg z-50 py-1.5 max-h-64 overflow-y-auto">
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-textSecondary">
                      Switch Project
                    </div>
                    {projects.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setSwitcherOpen(false);
                          router.push(`/projects/${p.id}`);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-elevated ${
                          p.id === projectId ? "text-accent font-semibold" : "text-textPrimary"
                        }`}
                      >
                        <span className="truncate">{p.name}</span>
                        <span className="text-[10px] font-mono text-textSecondary capitalize">
                          {p.environment}
                        </span>
                      </button>
                    ))}
                    <div className="border-t border-border mt-1 pt-1 px-2">
                      <Link
                        href="/projects"
                        onClick={() => setSwitcherOpen(false)}
                        className="block px-2 py-1.5 text-xs text-accent font-medium hover:underline"
                      >
                        All Projects →
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              onClick={toggleTheme}
              title="Toggle theme"
              className="p-2 rounded-full bg-elevated border border-border text-textSecondary hover:text-textPrimary transition-colors"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              onClick={handleLogout}
              title="Sign out"
              className="p-2 rounded-full bg-elevated border border-border text-textSecondary hover:text-danger transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-border bg-surface px-4 py-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-full text-xs font-medium ${
                    active ? "bg-elevated text-textPrimary" : "text-textSecondary"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        )}
      </nav>

      {/* Secondary Context Strip when inside a project */}
      {projectId && (
        <div className="border-b border-border bg-surface/60">
          <div className="max-w-6xl mx-auto px-5 py-2 flex items-center justify-between text-xs text-textSecondary">
            <div className="flex items-center gap-2 truncate">
              <Link href="/dashboard" className="hover:text-textPrimary">
                Console
              </Link>
              <span>/</span>
              <Link href="/projects" className="hover:text-textPrimary">
                Projects
              </Link>
              <span>/</span>
              <span className="text-textPrimary font-semibold truncate">{title || projectName}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <Link href="/integrations" className="hover:text-textPrimary">
                Integrations
              </Link>
              <Link href="/settings" className="hover:text-textPrimary">
                Settings
              </Link>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-5 py-6">{children}</main>
    </div>
  );
}
