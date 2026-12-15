"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Database,
  FolderGit2,
  HardDrive,
  Plug,
  Plus,
} from "lucide-react";
import { AppShell, EmptyState, StatusBadge } from "@/components/Shell";
import { apiFetch, getAuthToken, getCached, GoogleStatus, Project } from "@/lib/api";

export default function DashboardPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>(
    () => getCached<Project[]>("/api/v1/projects") ?? []
  );
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(() =>
    getCached<GoogleStatus>("/api/v1/integrations/google/status")
  );
  const [loading, setLoading] = useState(() => !getCached("/api/v1/projects"));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }
    Promise.all([
      apiFetch<Project[]>("/api/v1/projects"),
      apiFetch<GoogleStatus>("/api/v1/integrations/google/status"),
    ])
      .then(([projs, gStatus]) => {
        setProjects(projs);
        setGoogleStatus(gStatus);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load dashboard"))
      .finally(() => setLoading(false));
  }, [router]);

  const checklist = [
    { done: true, label: "Create StorX developer account", href: "/settings" },
    {
      done: Boolean(googleStatus?.connected),
      label: googleStatus?.oauthConfigured
        ? "Connect Google Drive account"
        : "Google OAuth optional (Local Sandbox Drive active)",
      href: "/integrations",
    },
    { done: projects.length > 0, label: "Create your first backend project", href: "/projects" },
  ];

  return (
    <AppShell title="Overview">
      <div className="space-y-5">
        {error && (
          <div className="p-3.5 rounded-[14px] border border-danger/40 bg-[var(--danger-soft)] text-xs text-danger">
            {error}
          </div>
        )}

        {/* Smart_Spend Style Top Action Bar */}
        <div className="p-4 rounded-[18px] bg-surface border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[13px] font-bold text-textPrimary">StorX Control Plane</div>
              <div className="text-[11px] text-textSecondary">
                Your Drive. Your Data. Your Backend.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/integrations"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-semibold bg-elevated border border-border hover:border-accent transition-all"
            >
              <Plug className="w-3.5 h-3.5 text-accent" />
              {googleStatus?.connected ? "Drive Connected" : "Connect Drive"}
            </Link>
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[12px] font-semibold bg-accent text-white shadow-sm hover:opacity-90 transition-all"
            >
              <Plus className="w-3.5 h-3.5" /> New Project
            </Link>
          </div>
        </div>

        {/* Smart_Spend Style Overview KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="p-4 rounded-[14px] bg-surface border border-border">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-textSecondary">Total Projects</span>
              <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center">
                <FolderGit2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-bold mt-2 tabular-nums">
              {loading ? "—" : projects.length}
            </div>
            <div className="text-[11px] text-textSecondary mt-1">Active backend workspaces</div>
          </div>

          <div className="p-4 rounded-[14px] bg-surface border border-border">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-textSecondary">Google Drive</span>
              <div className="w-8 h-8 rounded-[10px] bg-[var(--secondary-soft)] text-success flex items-center justify-center">
                <HardDrive className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2.5">
              {googleStatus?.connected ? (
                <StatusBadge status="success" label={`Connected (${googleStatus.googleEmail})`} />
              ) : (
                <StatusBadge status="warning" label="Not Connected" />
              )}
            </div>
            <div className="text-[11px] text-textSecondary mt-2">
              {googleStatus?.connected ? "Persisting to your Google Drive" : "Using local sandbox"}
            </div>
          </div>

          <div className="p-4 rounded-[14px] bg-surface border border-border">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-textSecondary">Storage Mode</span>
              <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center">
                <Database className="w-4 h-4" />
              </div>
            </div>
            <div className="text-lg font-bold mt-2">
              {googleStatus?.connected ? "Google Drive v3" : "Local Sandbox"}
            </div>
            <div className="text-[11px] text-textSecondary mt-1">Page-based WAL engine</div>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-4">
          <div className="bg-surface border border-border rounded-[14px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[13px] font-semibold text-textPrimary">Recent Projects</h2>
                <p className="text-[11px] text-textSecondary">
                  Select a project to inspect tables, storage, and API keys
                </p>
              </div>
              <Link href="/projects" className="text-xs font-medium text-accent hover:underline">
                View all
              </Link>
            </div>

            {loading ? (
              <div className="py-10 text-center text-xs text-textSecondary">Loading projects...</div>
            ) : projects.length === 0 ? (
              <EmptyState
                icon={FolderGit2}
                title="No projects yet"
                description="Create your first project to provision a Drive-backed database and object storage."
                action={
                  <Link
                    href="/projects"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Create Project
                  </Link>
                }
              />
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {projects.slice(0, 4).map((p) => (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="p-4 rounded-[14px] border border-border bg-elevated/40 hover:border-accent transition-all block"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold truncate">{p.name}</span>
                      <StatusBadge
                        status={p.storageMode === "google_drive" ? "success" : "neutral"}
                        label={p.storageMode === "google_drive" ? "Drive" : "Sandbox"}
                      />
                    </div>
                    <div className="text-[11px] font-mono text-textSecondary mt-2 truncate">
                      {p.id}
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs text-textSecondary">
                      <span className="capitalize">{p.environment}</span>
                      <span className="inline-flex items-center gap-1 text-accent font-medium">
                        Open <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="bg-surface border border-border rounded-[14px] p-5 space-y-4">
            <div>
              <h2 className="text-[13px] font-semibold text-textPrimary">Getting Started</h2>
              <p className="text-[11px] text-textSecondary">Platform setup checklist</p>
            </div>
            <div className="space-y-3">
              {checklist.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="flex items-start gap-2.5 p-2.5 rounded-[12px] bg-elevated/40 border border-border hover:border-accent text-xs transition-colors"
                >
                  {item.done ? (
                    <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-textSecondary shrink-0 mt-0.5" />
                  )}
                  <span
                    className={
                      item.done ? "text-textSecondary line-through" : "text-textPrimary font-medium"
                    }
                  >
                    {item.label}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
