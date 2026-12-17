"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Activity, Check, Copy, Database, Edit3, HardDrive, KeyRound, Layers, Loader2 } from "lucide-react";
import { AppShell, CodeBlock, CountUp, DriveSyncBar, PageSkeleton, SpotlightCard, StatusBadge, SyncPill } from "@/components/Shell";
import { API_URL, apiFetch, getAuthToken, getCached, Project } from "@/lib/api";

interface UsageStats {
  tableCount: number;
  totalRecords: number;
  bucketCount: number;
  fileCount: number;
  totalBytes: number;
}

interface ActivityEntry {
  id: string;
  operation: string;
  resource: string;
  status: string;
  duration_ms: number;
  created_at: string;
}

export default function ProjectOverviewPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = params.projectId;
  const [project, setProject] = useState<Project | null>(() =>
    getCached<Project>(`/api/v1/projects/${projectId}`)
  );
  const [usage, setUsage] = useState<UsageStats | null>(() =>
    getCached<UsageStats>(`/api/v1/projects/${projectId}/usage`)
  );
  const [activity, setActivity] = useState<ActivityEntry[]>(
    () => getCached<ActivityEntry[]>(`/api/v1/projects/${projectId}/activity?limit=5`) ?? []
  );
  const [snippetTab, setSnippetTab] = useState<"sdk" | "curl">("sdk");
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editEnv, setEditEnv] = useState<Project["environment"]>("development");
  const [syncing, setSyncing] = useState(false);
  const [savingProject, setSavingProject] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setSyncing(true);
    Promise.all([
      apiFetch<Project>(`/api/v1/projects/${projectId}`),
      apiFetch<UsageStats>(`/api/v1/projects/${projectId}/usage`),
      apiFetch<ActivityEntry[]>(`/api/v1/projects/${projectId}/activity?limit=5`),
    ])
      .then(([proj, u, act]) => {
        setProject(proj);
        setUsage(u);
        setActivity(act);
        setEditName(proj.name);
        setEditEnv(proj.environment);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load project"))
      .finally(() => setSyncing(false));
  }, [projectId]);

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }
    load();
  }, [load, router]);

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProject) return;
    setError(null);
    setSavingProject(true);
    try {
      await apiFetch(`/api/v1/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editName.trim(), environment: editEnv }),
      });
      setEditing(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update project");
    } finally {
      setSavingProject(false);
    }
  };

  const sdkSnippet = `import { createClient } from "@storx/sdk";

const storx = createClient({
  url: "${API_URL}",
  projectId: "${projectId}",
  key: "YOUR_API_KEY"
});

const { data, error } = await storx.from("users").select("*").limit(10);`;

  const curlSnippet = `curl -X GET "${API_URL}/api/v1/projects/${projectId}/database/tables" \\
  -H "x-api-key: YOUR_API_KEY"`;

  return (
    <AppShell
      projectId={projectId}
      projectName={project?.name}
      title={project ? project.name : "Project Overview"}
    >
      <DriveSyncBar active={savingProject} label="Saving project settings..." />
      {error && (
        <div className="mb-4 p-3.5 rounded-[14px] border border-danger/40 bg-[var(--danger-soft)] text-xs text-danger">
          {error}
        </div>
      )}

      {!project ? (
        <PageSkeleton label="Loading project overview from StorX..." />
      ) : (
        <div className="space-y-5">
          {/* Smart_Spend Style Top Project Banner */}
          <div className="p-4 rounded-[18px] bg-surface border border-border flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-soft)] text-accent flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-bold">{project.name}</h2>
                  <StatusBadge
                    status={project.storageMode === "google_drive" ? "success" : "warning"}
                    label={
                      project.storageMode === "google_drive"
                        ? "Google Drive"
                        : "Local Sandbox Drive"
                    }
                  />
                  <StatusBadge status="neutral" label={project.environment} />
                  <SyncPill active={syncing} label="Syncing" />
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono text-textSecondary mt-1 flex-wrap">
                  <span>{project.id}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(project.id);
                      setCopiedId(true);
                      setTimeout(() => setCopiedId(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 text-accent hover:underline"
                  >
                    {copiedId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedId ? "Copied ID" : "Copy ID"}
                  </button>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-elevated border border-border text-xs font-semibold hover:border-accent transition-all"
              >
                <Edit3 className="w-3.5 h-3.5" /> Configure
              </button>
              <Link
                href={`/projects/${projectId}/database`}
                className="px-4 py-1.5 rounded-full bg-accent text-white text-xs font-semibold shadow-sm hover:opacity-90 transition-all"
              >
                Open Database
              </Link>
            </div>
          </div>

          {editing && (
            <form
              onSubmit={handleSaveProject}
              className="p-4 rounded-[14px] border border-border bg-surface grid sm:grid-cols-3 gap-3 items-end"
            >
              <div>
                <label className="block text-xs text-textSecondary mb-1">Project Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-border bg-elevated/50 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-textSecondary mb-1">Environment</label>
                <select
                  value={editEnv}
                  onChange={(e) => setEditEnv(e.target.value as Project["environment"])}
                  className="w-full px-3 py-1.5 rounded-lg border border-border bg-elevated/50 text-xs"
                >
                  <option value="development">Development</option>
                  <option value="staging">Staging</option>
                  <option value="production">Production</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingProject}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-accent text-white dark:text-black text-xs font-semibold"
                >
                  {savingProject && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {savingProject ? "Saving..." : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-3.5 py-1.5 rounded-full border border-border text-xs"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Smart_Spend Style KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <SpotlightCard className="p-4 animate-fade-up stagger-1">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-textSecondary">Tables</span>
                <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center">
                  <Database className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold mt-2 tabular-nums">
                <CountUp value={usage?.tableCount ?? 0} />
              </div>
              <div className="text-[11px] text-textSecondary mt-1">Structured schemas</div>
            </SpotlightCard>

            <SpotlightCard className="p-4 animate-fade-up stagger-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-textSecondary">Records</span>
                <div className="w-8 h-8 rounded-[10px] bg-[var(--secondary-soft)] text-success flex items-center justify-center">
                  <Activity className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold mt-2 tabular-nums">
                <CountUp value={usage?.totalRecords ?? 0} />
              </div>
              <div className="text-[11px] text-textSecondary mt-1">Persisted rows</div>
            </SpotlightCard>

            <SpotlightCard className="p-4 animate-fade-up stagger-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-textSecondary">Storage Files</span>
                <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center">
                  <HardDrive className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold mt-2 tabular-nums">
                <CountUp value={usage?.fileCount ?? 0} />
              </div>
              <div className="text-[11px] text-textSecondary mt-1">
                {usage?.bucketCount ?? 0} buckets
              </div>
            </SpotlightCard>

            <SpotlightCard className="p-4 animate-fade-up stagger-4">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-textSecondary">Drive Usage</span>
                <div className="w-8 h-8 rounded-[10px] bg-[var(--secondary-soft)] text-accent flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold mt-2 tabular-nums">
                {((usage?.totalBytes ?? 0) / 1024).toFixed(1)} KB
              </div>
              <div className="text-[11px] text-textSecondary mt-1">Total Drive payload</div>
            </SpotlightCard>
          </div>

          <div className="grid lg:grid-cols-3 gap-3.5">
            <Link
              href={`/projects/${projectId}/database`}
              className="p-4 rounded-[14px] border border-border bg-surface hover:border-accent transition-all"
            >
              <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center mb-2.5">
                <Database className="w-4 h-4" />
              </div>
              <div className="text-sm font-semibold">Database Explorer</div>
              <p className="text-xs text-textSecondary mt-1">
                Create tables, add/remove columns, filter & edit Drive-persisted records.
              </p>
            </Link>
            <Link
              href={`/projects/${projectId}/storage`}
              className="p-4 rounded-[14px] border border-border bg-surface hover:border-accent transition-all"
            >
              <div className="w-8 h-8 rounded-[10px] bg-[var(--secondary-soft)] text-success flex items-center justify-center mb-2.5">
                <HardDrive className="w-4 h-4" />
              </div>
              <div className="text-sm font-semibold">Storage Explorer</div>
              <p className="text-xs text-textSecondary mt-1">
                Drag-and-drop uploads, preview files, rename, and generate signed URLs.
              </p>
            </Link>
            <Link
              href={`/projects/${projectId}/keys`}
              className="p-4 rounded-[14px] border border-border bg-surface hover:border-accent transition-all"
            >
              <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center mb-2.5">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="text-sm font-semibold">API Keys</div>
              <p className="text-xs text-textSecondary mt-1">
                Generate public and secret keys for @storx/sdk and REST clients.
              </p>
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-4">
            <div className="bg-surface border border-border rounded-[14px] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold">Quick-Start</h3>
                <div className="flex rounded-full border border-border bg-elevated p-0.5 text-xs">
                  <button
                    onClick={() => setSnippetTab("sdk")}
                    className={`px-3 py-1 rounded-full font-medium transition-colors ${
                      snippetTab === "sdk" ? "bg-accent text-white" : "text-textSecondary"
                    }`}
                  >
                    @storx/sdk
                  </button>
                  <button
                    onClick={() => setSnippetTab("curl")}
                    className={`px-3 py-1 rounded-full font-medium transition-colors ${
                      snippetTab === "curl" ? "bg-accent text-white" : "text-textSecondary"
                    }`}
                  >
                    cURL
                  </button>
                </div>
              </div>
              <CodeBlock
                code={snippetTab === "sdk" ? sdkSnippet : curlSnippet}
                language={snippetTab === "sdk" ? "typescript" : "bash"}
              />
            </div>

            <div className="bg-surface border border-border rounded-[14px] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-accent" /> Recent Activity
                </h3>
                <Link
                  href={`/projects/${projectId}/logs`}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  View all
                </Link>
              </div>
              <div className="divide-y divide-border">
                {activity.length === 0 ? (
                  <div className="py-6 text-center text-xs text-textSecondary">
                    No activity recorded yet.
                  </div>
                ) : (
                  activity.map((a) => (
                    <div key={a.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div className="truncate">
                        <span className="font-mono font-semibold">{a.operation}</span>
                        <span className="text-textSecondary ml-2 font-mono">{a.resource}</span>
                      </div>
                      <span className="text-[11px] font-mono text-textSecondary shrink-0">
                        {a.duration_ms}ms
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
