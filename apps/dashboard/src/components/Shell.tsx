"use client";

import React, { useEffect, useRef, useState } from "react";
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
  Loader2,
  LogOut,
  Menu,
  Moon,
  Plug,
  Search,
  Settings,
  Sparkles,
  Sun,
  User,
  X,
} from "lucide-react";
import {
  API_URL,
  apiFetch,
  DeveloperProfile,
  getAuthToken,
  getCached,
  invalidateApiCache,
  Project,
  setAuthToken,
} from "@/lib/api";
import { useTheme } from "./ThemeProvider";

export function showToast(message: string, variant: "success" | "info" | "error" = "success") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("storx-toast", { detail: { message, variant } }));
}

export function StorXLoader({ label = "Loading from Google Drive..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 gap-3.5 animate-fade-up">
      <div className="relative w-16 h-16 flex items-center justify-center">
        <svg className="w-16 h-16 animate-spin" style={{ animationDuration: "1.4s" }} viewBox="0 0 64 64" fill="none">
          <circle cx="32" cy="32" r="27" stroke="var(--border)" strokeWidth="3" />
          <path
            d="M32 5a27 27 0 0 1 27 27"
            stroke="var(--accent)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </svg>
        <svg
          className="absolute w-11 h-11 animate-spin"
          style={{ animationDuration: "2.1s", animationDirection: "reverse" }}
          viewBox="0 0 48 48"
          fill="none"
        >
          <path
            d="M24 4a20 20 0 0 0-20 20"
            stroke="var(--secondary)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute w-6 h-6 flex items-center justify-center animate-pulse">
          <img src="/logo.svg" alt="StorX" className="w-6 h-6 rounded-md" />
        </div>
      </div>
      <span className="text-xs font-medium text-textSecondary tracking-tight">{label}</span>
    </div>
  );
}

export function PageSkeleton({ label = "Loading workspace..." }: { label?: string }) {
  return (
    <div className="space-y-5 animate-fade-up">
      <div className="p-5 rounded-[18px] border border-border bg-surface flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 flex-1">
          <div className="w-11 h-11 rounded-[12px] skeleton-shimmer shrink-0" />
          <div className="space-y-2 flex-1 max-w-xs">
            <div className="h-4 w-40 rounded-md skeleton-shimmer" />
            <div className="h-3 w-56 rounded-md skeleton-shimmer" />
          </div>
        </div>
        <div className="h-8 w-28 rounded-full skeleton-shimmer hidden sm:block" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="p-4 rounded-[14px] border border-border bg-surface space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-3 w-20 rounded skeleton-shimmer" />
              <div className="w-8 h-8 rounded-[10px] skeleton-shimmer" />
            </div>
            <div className="h-7 w-16 rounded-md skeleton-shimmer" />
            <div className="h-2.5 w-24 rounded skeleton-shimmer" />
          </div>
        ))}
      </div>

      <div className="rounded-[14px] border border-border bg-surface">
        <StorXLoader label={label} />
      </div>
    </div>
  );
}

export function SyncPill({ active, label = "Syncing..." }: { active: boolean; label?: string }) {
  if (!active) return null;
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-accent text-[11px] font-semibold animate-fade-up">
      <Loader2 className="w-3 h-3 animate-spin" />
      {label}
    </span>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4 animate-fade-up">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-10 rounded-[12px] skeleton-shimmer"
          style={{ opacity: 1 - i * 0.14 }}
        />
      ))}
    </div>
  );
}

export function DriveSyncBar({ active, label }: { active: boolean; label?: string }) {
  if (!active) return null;
  return (
    <div className="mb-4 rounded-[12px] border border-accent/30 bg-[var(--accent-soft)] overflow-hidden animate-fade-up">
      <div className="px-3.5 py-2 flex items-center gap-2 text-xs font-medium text-textPrimary">
        <Loader2 className="w-3.5 h-3.5 text-accent animate-spin shrink-0" />
        <span>{label || "Syncing with Google Drive..."}</span>
      </div>
      <div className="h-1 w-full bg-border overflow-hidden">
        <div className="h-full liquid-progress progress-bar-indeterminate rounded-full" />
      </div>
    </div>
  );
}

export function CodeBlock({ code, language = "ts" }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    showToast("Code snippet copied");
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="relative rounded-[14px] border border-border bg-surface overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-elevated text-xs text-textSecondary">
        <span className="font-mono uppercase tracking-wider text-[11px] font-semibold">
          {language}
        </span>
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

export function SpotlightCard({
  children,
  className = "",
  tilt = false,
}: {
  children: React.ReactNode;
  className?: string;
  tilt?: boolean;
}) {
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.style.setProperty("--mx", `${x}px`);
    e.currentTarget.style.setProperty("--my", `${y}px`);
    if (tilt) {
      const rx = ((y / rect.height) - 0.5) * -6;
      const ry = ((x / rect.width) - 0.5) * 6;
      e.currentTarget.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-4px) scale(1.01)`;
    }
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    if (tilt) {
      e.currentTarget.style.transform = "";
    }
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`spotlight-card rounded-[14px] bg-surface border border-border ${className}`}
    >
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function CountUp({ value, durationMs = 450 }: { value: number; durationMs?: number }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const from = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, durationMs]);

  return <>{display}</>;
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
      <span className="relative flex h-1.5 w-1.5">
        {status === "success" && (
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-75" />
        )}
        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-current" />
      </span>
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
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-[18px] border border-dashed border-border bg-surface animate-fade-up">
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
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>(() => getCached<Project[]>("/api/v1/projects") ?? []);
  const [profile, setProfile] = useState<DeveloperProfile | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdIdx, setCmdIdx] = useState(0);
  const [toasts, setToasts] = useState<Array<{ id: number; message: string; variant: "success" | "info" | "error" }>>([]);
  const navContainerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number; opacity: number }>({
    left: 0,
    width: 0,
    opacity: 0,
  });

  useEffect(() => {
    setPendingHref(null);
    setCmdOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
        setCmdQuery("");
        setCmdIdx(0);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
        setSwitcherOpen(false);
        setProfileOpen(false);
      }
    };
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent<{ message: string; variant?: "success" | "info" | "error" }>).detail;
      if (!detail?.message) return;
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev.slice(-2), { id, message: detail.message, variant: detail.variant ?? "success" }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("storx-toast", onToast);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("storx-toast", onToast);
    };
  }, []);

  useEffect(() => {
    if (!getAuthToken()) return;
    // Hydrate cached profile & projects immediately to prevent layout flicker
    const cachedProf = sessionStorage.getItem("storx_profile_cache");
    if (cachedProf) {
      try {
        setProfile(JSON.parse(cachedProf) as DeveloperProfile);
      } catch {
        // Ignore invalid cache
      }
    }

    const cachedProjects = getCached<Project[]>("/api/v1/projects", 60_000);
    if (cachedProjects) {
      setProjects(cachedProjects);
    } else {
      apiFetch<Project[]>("/api/v1/projects")
        .then(setProjects)
        .catch(() => {});
    }

    const cachedAuthMe = getCached<{ developer: DeveloperProfile }>("/api/v1/auth/me", 60_000);
    if (!cachedAuthMe) {
      apiFetch<{ developer: DeveloperProfile }>("/api/v1/auth/me")
        .then((res) => {
          setProfile(res.developer);
          sessionStorage.setItem("storx_profile_cache", JSON.stringify(res.developer));
        })
        .catch(() => {});
    }

    const onProfileUpdated = (e: Event) => {
      const updated = (e as CustomEvent<DeveloperProfile>).detail;
      if (updated) {
        setProfile(updated);
        sessionStorage.setItem("storx_profile_cache", JSON.stringify(updated));
      }
    };
    window.addEventListener("storx-profile-updated", onProfileUpdated);
    return () => window.removeEventListener("storx-profile-updated", onProfileUpdated);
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
    sessionStorage.removeItem("storx_profile_cache");
    invalidateApiCache();
    setAuthToken(null);
    router.push("/login");
  };

  const navItems = projectNav.length > 0 ? projectNav : globalNav;
  const activeTabHref = pendingHref ?? pathname;

  useEffect(() => {
    const updatePill = () => {
      const container = navContainerRef.current;
      const activeEl = tabRefs.current[activeTabHref];
      if (!container || !activeEl) {
        setPillStyle((prev) => (prev.opacity === 0 ? prev : { ...prev, opacity: 0 }));
        return;
      }
      const cRect = container.getBoundingClientRect();
      const aRect = activeEl.getBoundingClientRect();
      setPillStyle({
        left: aRect.left - cRect.left,
        width: aRect.width,
        opacity: 1,
      });
    };
    updatePill();
    window.addEventListener("resize", updatePill);
    return () => window.removeEventListener("resize", updatePill);
  }, [activeTabHref, navItems.length]);
  const initials = profile?.name
    ? profile.name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "U";

  return (
    <div className="min-h-screen flex flex-col text-textPrimary selection:bg-[var(--accent-soft)] selection:text-accent">
      {/* Smart_Spend Style Top Glassmorphic Sticky Navigation */}
      <nav className="border-b border-border bg-surface sticky top-0 z-40 backdrop-blur-md">
        {pendingHref && (
          <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-border overflow-hidden z-50">
            <div className="h-full bg-accent progress-bar-indeterminate" />
          </div>
        )}
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden p-1.5 rounded-full hover:bg-elevated text-textSecondary hover:text-textPrimary transition-colors"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <Link href="/dashboard" className="flex items-center gap-2.5 group">
              <img
                src="/logo.svg"
                alt="StorX"
                className="w-8 h-8 rounded-[10px] shadow-sm group-hover:scale-105 transition-transform"
              />
              <span className="font-semibold text-[17px] tracking-tight">StorX</span>
            </Link>
          </div>

          {/* Center Apple Liquid Glass Pill Links */}
          <div
            ref={navContainerRef}
            className="relative hidden md:flex items-center p-1 rounded-full border border-border bg-elevated/45 backdrop-blur-xl shadow-inner"
          >
            <div
              aria-hidden="true"
              className="apple-liquid-pill absolute top-1 bottom-1 rounded-full pointer-events-none"
              style={{
                left: 0,
                transform: `translateX(${pillStyle.left}px)`,
                width: `${pillStyle.width}px`,
                opacity: pillStyle.opacity,
              }}
            />
            {navItems.map((item) => {
              const active = activeTabHref === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  ref={(el) => {
                    tabRefs.current[item.href] = el;
                  }}
                  prefetch={true}
                  onClick={() => {
                    if (pathname !== item.href) setPendingHref(item.href);
                  }}
                  className={`relative z-10 px-4 py-1.5 text-[13px] font-medium rounded-full transition-colors duration-200 ${
                    active
                      ? "text-textPrimary font-semibold"
                      : "text-textSecondary hover:text-textPrimary"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          {/* Right Controls: Command Palette, Project Switcher Pill, Theme Toggle, Profile Avatar */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCmdOpen(true);
                setCmdQuery("");
                setCmdIdx(0);
              }}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-elevated/70 border border-border hover:border-accent text-xs text-textSecondary hover:text-textPrimary"
              title="Open Command Palette (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5 text-accent" />
              <span className="hidden lg:inline">Quick Jump</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-surface border border-border">
                ⌘K
              </kbd>
            </button>
            {projects.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen((v) => !v);
                    setProfileOpen(false);
                  }}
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
                  <div className="absolute right-0 mt-2 w-56 rounded-[14px] border border-border bg-modal shadow-2xl z-50 py-1.5 max-h-64 overflow-y-auto animate-fade-up">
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
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-elevated transition-colors ${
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
              className="p-2 rounded-full bg-elevated border border-border text-textSecondary hover:text-textPrimary transition-all hover:scale-105"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Google Account Avatar Profile Pill */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setSwitcherOpen(false);
                }}
                title={profile?.name || "Profile"}
                className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full bg-elevated border border-border hover:border-accent transition-all"
              >
                {profile?.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.name}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover border border-border"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-accent text-white text-[10px] font-bold flex items-center justify-center">
                    {initials}
                  </div>
                )}
                <span className="text-[12px] font-semibold hidden sm:inline max-w-[90px] truncate">
                  {profile?.name || "Profile"}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-[16px] border border-border bg-modal shadow-2xl z-50 p-2 animate-fade-up">
                  <div className="px-3 py-2.5 border-b border-border flex items-center gap-3">
                    {profile?.avatarUrl ? (
                      <img
                        src={profile.avatarUrl}
                        alt={profile.name}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-accent text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{profile?.name || "Developer"}</div>
                      <div className="text-[11px] font-mono text-textSecondary truncate">
                        {profile?.email}
                      </div>
                    </div>
                  </div>
                  <div className="py-1 space-y-0.5">
                    <Link
                      href="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs hover:bg-elevated transition-colors"
                    >
                      <User className="w-3.5 h-3.5 text-accent" /> Profile & Settings
                    </Link>
                    <Link
                      href="/integrations"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs hover:bg-elevated transition-colors"
                    >
                      <Plug className="w-3.5 h-3.5 text-accent" /> Google Drive
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-danger hover:bg-[var(--danger-soft)] transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-border bg-surface px-4 py-3 space-y-1 animate-fade-up">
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

      <main key={pathname} className="flex-1 max-w-6xl w-full mx-auto px-5 py-6 animate-liquid-page">
        {children}
      </main>

      {/* Command Palette (Ctrl+K / Cmd+K) */}
      {cmdOpen && (
        <div
          onClick={() => setCmdOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[14vh] px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[18px] border border-border bg-modal shadow-2xl overflow-hidden animate-modal-pop"
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border">
              <Search className="w-4 h-4 text-accent shrink-0" />
              <input
                type="text"
                autoFocus
                value={cmdQuery}
                onChange={(e) => {
                  setCmdQuery(e.target.value);
                  setCmdIdx(0);
                }}
                onKeyDown={(e) => {
                  const items = [
                    ...globalNav.map((g) => ({ id: g.href, label: g.label, hint: "Navigate", run: () => router.push(g.href) })),
                    ...(projectId
                      ? projectNav.map((p) => ({ id: p.href, label: `Project • ${p.label}`, hint: "Current project", run: () => router.push(p.href) }))
                      : []),
                    ...projects.map((p) => ({ id: `proj:${p.id}`, label: p.name, hint: "Open project", run: () => router.push(`/projects/${p.id}`) })),
                    { id: "theme", label: `Switch to ${theme === "dark" ? "Light" : "AMOLED Dark"} Theme`, hint: "Appearance", run: () => toggleTheme() },
                    {
                      id: "copy-api",
                      label: "Copy API Base URL",
                      hint: API_URL,
                      run: async () => {
                        await navigator.clipboard.writeText(API_URL);
                        showToast("API URL copied to clipboard");
                      },
                    },
                    {
                      id: "clear-cache",
                      label: "Clear Local Dashboard Cache",
                      hint: "Storage",
                      run: () => {
                        invalidateApiCache();
                        showToast("Local dashboard cache cleared", "info");
                      },
                    },
                  ].filter((item) => item.label.toLowerCase().includes(cmdQuery.toLowerCase()));

                  if (e.key === "ArrowDown" && items.length > 0) {
                    e.preventDefault();
                    setCmdIdx((i) => (i + 1) % items.length);
                  } else if (e.key === "ArrowUp" && items.length > 0) {
                    e.preventDefault();
                    setCmdIdx((i) => (i - 1 + items.length) % items.length);
                  } else if (e.key === "Enter" && items[cmdIdx]) {
                    e.preventDefault();
                    items[cmdIdx]!.run();
                    setCmdOpen(false);
                  }
                }}
                placeholder="Jump to a page, project, or action..."
                className="flex-1 bg-transparent border-none text-sm focus:outline-none"
              />
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-elevated border border-border text-textSecondary">
                ESC
              </kbd>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1">
              {(() => {
                const items = [
                  ...globalNav.map((g) => ({ id: g.href, label: g.label, hint: "Navigate", run: () => router.push(g.href) })),
                  ...(projectId
                    ? projectNav.map((p) => ({ id: p.href, label: `Project • ${p.label}`, hint: "Current project", run: () => router.push(p.href) }))
                    : []),
                  ...projects.map((p) => ({ id: `proj:${p.id}`, label: p.name, hint: "Open project", run: () => router.push(`/projects/${p.id}`) })),
                  { id: "theme", label: `Switch to ${theme === "dark" ? "Light" : "AMOLED Dark"} Theme`, hint: "Appearance", run: () => toggleTheme() },
                  {
                    id: "copy-api",
                    label: "Copy API Base URL",
                    hint: API_URL,
                    run: async () => {
                      await navigator.clipboard.writeText(API_URL);
                      showToast("API URL copied to clipboard");
                    },
                  },
                  {
                    id: "clear-cache",
                    label: "Clear Local Dashboard Cache",
                    hint: "Storage",
                    run: () => {
                      invalidateApiCache();
                      showToast("Local dashboard cache cleared", "info");
                    },
                  },
                ].filter((item) => item.label.toLowerCase().includes(cmdQuery.toLowerCase()));

                if (items.length === 0) {
                  return <div className="py-6 text-center text-xs text-textSecondary">No matching commands.</div>;
                }

                return items.map((item, i) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setCmdIdx(i)}
                    onClick={() => {
                      item.run();
                      setCmdOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-[10px] text-xs text-left transition-colors ${
                      i === cmdIdx
                        ? "bg-[var(--accent-soft)] text-textPrimary"
                        : "text-textSecondary hover:bg-elevated/60 hover:text-textPrimary"
                    }`}
                  >
                    <span className="font-medium flex items-center gap-2">
                      <Sparkles className={`w-3.5 h-3.5 ${i === cmdIdx ? "text-accent" : "opacity-50"}`} />
                      {item.label}
                    </span>
                    <span className="text-[10px] font-mono opacity-75 truncate max-w-[140px]">
                      {item.hint}
                    </span>
                  </button>
                ));
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Liquid Glass Floating Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-full border border-border bg-surface/90 backdrop-blur-xl shadow-lg text-xs font-medium text-textPrimary animate-modal-pop"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  t.variant === "error"
                    ? "bg-danger"
                    : t.variant === "info"
                      ? "bg-accent"
                      : "bg-success"
                }`}
              />
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
