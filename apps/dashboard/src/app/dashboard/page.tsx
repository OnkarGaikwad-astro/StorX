"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Code2,
  Copy,
  Cpu,
  Database,
  FolderGit2,
  HardDrive,
  KeyRound,
  Layers,
  Plug,
  Plus,
  Server,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { AppShell, CodeBlock, CountUp, EmptyState, SpotlightCard, StatusBadge, SyncPill } from "@/components/Shell";
import { API_URL, apiFetch, getAuthToken, getCached, GoogleStatus, Project } from "@/lib/api";

const PIPELINE_NODES = [
  {
    id: "sdk",
    title: "SDK & Console",
    subtitle: "@storx/sdk • storx_flutter",
    detail: "Typed query builder, multipart storage uploads, and dual ESM/CJS client.",
    icon: Code2,
  },
  {
    id: "gateway",
    title: "Fastify Gateway",
    subtitle: "JWT + pk_live / sk_live",
    detail: "Validates Zod schemas, enforces project key scopes, and rate-limits requests.",
    icon: Server,
  },
  {
    id: "engine",
    title: "Cache & WAL Engine",
    subtitle: "L1 LRU + Redis + Journal",
    detail: "Resolves warm reads in <1ms via L1/L2 cache and coordinates atomic page commits.",
    icon: Cpu,
  },
  {
    id: "drive",
    title: "Google Drive v3",
    subtitle: "drive.file Persistent Store",
    detail: "Persists schemas, manifests, batched JSON pages, and bucket files in your Drive.",
    icon: HardDrive,
  },
] as const;

export default function DashboardPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>(
    () => getCached<Project[]>("/api/v1/projects") ?? []
  );
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(() =>
    getCached<GoogleStatus>("/api/v1/integrations/google/status")
  );
  const [loading, setLoading] = useState(() => !getCached("/api/v1/projects"));
  const [syncing, setSyncing] = useState(false);
  const [copiedApi, setCopiedApi] = useState(false);
  const [activeNode, setActiveNode] = useState<string>("engine");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }
    setSyncing(true);
    Promise.all([
      apiFetch<Project[]>("/api/v1/projects"),
      apiFetch<GoogleStatus>("/api/v1/integrations/google/status"),
    ])
      .then(([projs, gStatus]) => {
        setProjects(projs);
        setGoogleStatus(gStatus);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load dashboard"))
      .finally(() => {
        setLoading(false);
        setSyncing(false);
      });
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

  const completedSteps = checklist.filter((c) => c.done).length;
  const setupPct = Math.round((completedSteps / checklist.length) * 100);
  const driveProjectsCount = projects.filter((p) => p.storageMode === "google_drive").length;
  const selectedPipeline =
    PIPELINE_NODES.find((n) => n.id === activeNode) ?? PIPELINE_NODES[0];

  const copyApiUrl = async () => {
    await navigator.clipboard.writeText(API_URL);
    setCopiedApi(true);
    setTimeout(() => setCopiedApi(false), 1800);
  };

  const quickSdkCode = `import { createClient } from "@storx/sdk";

const storx = createClient({
  url: "${API_URL}",
  key: "pk_live_your_public_key"
});

const { data } = await storx.from("notes").select("*").limit(10);`;

  return (
    <AppShell title="Overview">
      <div className="space-y-5">
        {error && (
          <div className="p-3.5 rounded-[14px] border border-danger/40 bg-[var(--danger-soft)] text-xs text-danger animate-fade-up">
            {error}
          </div>
        )}

        {/* Animated AMOLED / Glass Hero Banner */}
        <div className="relative overflow-hidden p-5 rounded-[18px] amoled-hero border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fade-up">
          <div className="absolute -left-10 -top-10 w-44 h-44 bg-[var(--accent-soft)] liquid-orb" />
          <div className="absolute -right-8 -bottom-10 w-48 h-48 bg-[var(--secondary-soft)] liquid-orb-delayed" />
          <div className="relative z-10 flex items-center gap-3.5">
            <img
              src="/logo.svg"
              alt="StorX"
              className="w-11 h-11 rounded-[12px] shrink-0 shadow-sm animate-float"
            />
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="text-sm font-bold text-textPrimary">StorX Control Plane</div>
                <StatusBadge status="success" label="Live" />
                <SyncPill active={syncing} label="Refreshing" />
              </div>
              <div className="text-xs text-textSecondary mt-0.5">
                <span className="font-semibold animate-gradient-text">
                  Your Drive. Your Data. Your Backend.
                </span>{" "}
                • Page-based WAL engine with L1/L2 caching
              </div>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-2 flex-wrap">
            <Link
              href="/docs"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-elevated border border-border hover:border-accent transition-all"
            >
              <BookOpen className="w-3.5 h-3.5 text-accent" />
              SDK Docs
            </Link>
            <Link
              href="/integrations"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-elevated border border-border hover:border-accent transition-all"
            >
              <Plug className="w-3.5 h-3.5 text-accent" />
              {googleStatus?.connected ? "Drive Connected" : "Connect Drive"}
            </Link>
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold bg-accent text-white dark:text-black shadow-sm hover:opacity-90 transition-all"
            >
              <Plus className="w-3.5 h-3.5" /> New Project
            </Link>
          </div>
        </div>

        {/* Staggered 4-Column KPI Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <SpotlightCard className="p-4 animate-fade-up stagger-1">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-textSecondary">Total Projects</span>
              <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center">
                <FolderGit2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-bold mt-2 tabular-nums">
              {loading ? "—" : <CountUp value={projects.length} />}
            </div>
            <div className="text-[11px] text-textSecondary mt-1">
              <CountUp value={driveProjectsCount} /> backed by Google Drive
            </div>
          </SpotlightCard>

          <SpotlightCard className="p-4 animate-fade-up stagger-2">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-textSecondary">Google Drive</span>
              <div className="w-8 h-8 rounded-[10px] bg-[var(--secondary-soft)] text-success flex items-center justify-center">
                <HardDrive className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2.5">
              {googleStatus?.connected ? (
                <StatusBadge status="success" label="Connected" />
              ) : (
                <StatusBadge status="warning" label="Not Connected" />
              )}
            </div>
            <div className="text-[11px] text-textSecondary mt-2 truncate">
              {googleStatus?.connected
                ? googleStatus.googleEmail || "OAuth verified (drive.file)"
                : "Connect Drive in Integrations"}
            </div>
          </SpotlightCard>

          <SpotlightCard className="p-4 animate-fade-up stagger-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-textSecondary">Database Engine</span>
              <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </div>
            </div>
            <div className="text-lg font-bold mt-2">Page + WAL</div>
            <div className="text-[11px] text-textSecondary mt-1">
              L1 LRU + Redis L2 cache active
            </div>
          </SpotlightCard>

          <SpotlightCard className="p-4 animate-fade-up stagger-4">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-textSecondary">API &amp; SDK</span>
              <div className="w-8 h-8 rounded-[10px] bg-[var(--secondary-soft)] text-success flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="text-lg font-bold mt-2">@storx/sdk</div>
            <div className="text-[11px] text-textSecondary mt-1 flex items-center gap-1.5">
              <span>REST v1</span>
              <span>•</span>
              <a
                href={`${API_URL}/api/v1/openapi.json`}
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                OpenAPI 3.0
              </a>
            </div>
          </SpotlightCard>
        </div>

        {/* Interactive Animated Data Plane Pipeline */}
        <div className="p-5 rounded-[14px] bg-surface border border-border space-y-4 animate-fade-up stagger-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-accent" />
              <h2 className="text-[13px] font-semibold text-textPrimary">
                Live Architecture Pipeline
              </h2>
            </div>
            <span className="text-[11px] text-textSecondary">Click any stage to inspect</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
            {PIPELINE_NODES.map((node, idx) => {
              const Icon = node.icon;
              const selected = activeNode === node.id;
              return (
                <div key={node.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveNode(node.id)}
                    className={`flex-1 p-3 rounded-[12px] border text-left transition-all ${
                      selected
                        ? "border-accent bg-[var(--accent-soft)] shadow-sm"
                        : "border-border bg-elevated/40 hover:border-accent/60"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Icon className={`w-4 h-4 ${selected ? "text-accent" : "text-textSecondary"}`} />
                      <span className="text-xs font-semibold text-textPrimary">{node.title}</span>
                    </div>
                    <div className="text-[10px] font-mono text-textSecondary mt-1 truncate">
                      {node.subtitle}
                    </div>
                  </button>
                  {idx < PIPELINE_NODES.length - 1 && (
                    <div className="hidden md:flex items-center w-6 overflow-hidden relative shrink-0">
                      <div className="h-[1px] w-full bg-border" />
                      <span
                        className="absolute w-2 h-2 rounded-full bg-accent animate-signal"
                        style={{ animationDelay: `${idx * 350}ms` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="px-3.5 py-2.5 rounded-[10px] bg-elevated/50 border border-border text-xs text-textSecondary flex items-center gap-2">
            <span className="font-semibold text-accent">{selectedPipeline.title}:</span>
            <span>{selectedPipeline.detail}</span>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-4">
          {/* Projects Card */}
          <div className="bg-surface border border-border rounded-[14px] p-5 space-y-4 animate-fade-up stagger-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[13px] font-semibold text-textPrimary">Your Projects</h2>
                <p className="text-[11px] text-textSecondary">
                  Jump directly into tables, storage buckets, or API keys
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
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-white dark:text-black text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Create Project
                  </Link>
                }
              />
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {projects.slice(0, 4).map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-[14px] border border-border bg-elevated/40 card-interactive flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/projects/${p.id}`}
                          className="text-sm font-semibold truncate hover:text-accent transition-colors"
                        >
                          {p.name}
                        </Link>
                        <StatusBadge
                          status={p.storageMode === "google_drive" ? "success" : "neutral"}
                          label={p.storageMode === "google_drive" ? "Drive" : "Sandbox"}
                        />
                      </div>
                      <div className="text-[11px] font-mono text-textSecondary mt-1.5 truncate">
                        {p.id}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-border/60 text-[11px]">
                      <div className="flex items-center gap-2.5 text-textSecondary">
                        <Link href={`/projects/${p.id}/database`} className="hover:text-textPrimary inline-flex items-center gap-1">
                          <Database className="w-3 h-3" /> DB
                        </Link>
                        <Link href={`/projects/${p.id}/storage`} className="hover:text-textPrimary inline-flex items-center gap-1">
                          <HardDrive className="w-3 h-3" /> Files
                        </Link>
                        <Link href={`/projects/${p.id}/keys`} className="hover:text-textPrimary inline-flex items-center gap-1">
                          <KeyRound className="w-3 h-3" /> Keys
                        </Link>
                      </div>
                      <Link
                        href={`/projects/${p.id}`}
                        className="inline-flex items-center gap-1 text-accent font-medium hover:underline"
                      >
                        Open <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Setup Checklist + API Endpoint Card */}
          <div className="space-y-4 animate-fade-up stagger-5">
            <div className="bg-surface border border-border rounded-[14px] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[13px] font-semibold text-textPrimary">Getting Started</h2>
                  <p className="text-[11px] text-textSecondary">
                    {completedSteps}/{checklist.length} setup steps complete
                  </p>
                </div>
                <StatusBadge
                  status={completedSteps === checklist.length ? "success" : "neutral"}
                  label={`${setupPct}%`}
                />
              </div>

              <div className="h-1.5 w-full rounded-full bg-elevated overflow-hidden">
                <div
                  className="h-full rounded-full liquid-progress transition-all duration-700 ease-out"
                  style={{ width: `${setupPct}%` }}
                />
              </div>

              <div className="space-y-2.5">
                {checklist.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    className="flex items-start gap-2.5 p-2.5 rounded-[12px] bg-elevated/40 border border-border hover:border-accent text-xs transition-all"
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

            <div className="bg-surface border border-border rounded-[14px] p-5 space-y-3 card-interactive">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-textPrimary inline-flex items-center gap-1.5">
                  <Code2 className="w-4 h-4 text-accent" /> API Base URL
                </span>
                <button
                  type="button"
                  onClick={copyApiUrl}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                >
                  {copiedApi ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedApi ? "Copied" : "Copy"}
                </button>
              </div>
              <div className="px-3 py-2 rounded-lg bg-elevated/50 border border-border font-mono text-[11px] text-textSecondary truncate">
                {API_URL}
              </div>
              <p className="text-[11px] text-textSecondary">
                Supports <code className="font-mono">@storx/sdk</code> (TS/JS) and{" "}
                <code className="font-mono">storx_flutter</code> (Dart).
              </p>
            </div>
          </div>
        </div>

        {/* Quick SDK Integration Snippet */}
        <div className="bg-surface border border-border rounded-[14px] p-5 space-y-3 animate-fade-up stagger-6">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-[13px] font-semibold text-textPrimary">Quick SDK Integration</h2>
              <p className="text-[11px] text-textSecondary">
                Connect any React, Next.js, Node.js, or Flutter app in seconds
              </p>
            </div>
            <Link
              href="/docs"
              className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
            >
              Full SDK Reference <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <CodeBlock code={quickSdkCode} language="typescript" />
        </div>
      </div>
    </AppShell>
  );
}
