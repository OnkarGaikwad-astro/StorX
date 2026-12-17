"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderGit2, Loader2, Plus, Trash2 } from "lucide-react";
import { AppShell, DriveSyncBar, EmptyState, SpotlightCard, StatusBadge, StorXLoader } from "@/components/Shell";
import { apiFetch, getAuthToken, getCached, Project } from "@/lib/api";

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>(
    () => getCached<Project[]>("/api/v1/projects") ?? []
  );
  const [loading, setLoading] = useState(() => !getCached("/api/v1/projects"));
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [environment, setEnvironment] = useState<"development" | "staging" | "production">(
    "development"
  );
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<Project[]>("/api/v1/projects")
      .then(setProjects)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load projects"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }
    load();
  }, [router]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await apiFetch<Project>("/api/v1/projects", {
        method: "POST",
        body: JSON.stringify({ name, environment }),
      });
      setName("");
      setShowCreate(false);
      router.push(`/projects/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string, projName: string) => {
    if (deletingId) return;
    if (!confirm(`Delete project "${projName}" and its Drive folder? This cannot be undone.`)) {
      return;
    }
    setDeletingId(id);
    try {
      await apiFetch(`/api/v1/projects/${id}`, { method: "DELETE" });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <AppShell title="Projects">
      <DriveSyncBar
        active={creating || Boolean(deletingId)}
        label={
          creating
            ? "Provisioning project in Google Drive..."
            : deletingId
              ? "Deleting project from Google Drive..."
              : undefined
        }
      />
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold">Your Projects</h2>
          <p className="text-xs text-textSecondary">
            Each project provisions an isolated database and storage hierarchy in your Drive.
          </p>
        </div>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-accent text-white text-xs font-medium hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" /> New Project
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg border border-danger/40 bg-danger/10 text-xs text-danger">
          {error}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="mb-6 p-5 rounded-xl border border-border bg-surface grid sm:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-textSecondary mb-1.5">
              Project Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="my-app-backend"
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-sm focus:outline-none focus:border-accent"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-textSecondary mb-1.5">
              Environment
            </label>
            <select
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as any)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-sm focus:outline-none focus:border-accent"
            >
              <option value="development">Development</option>
              <option value="staging">Staging</option>
              <option value="production">Production</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-white dark:text-black text-xs font-medium hover:opacity-90 disabled:opacity-50"
            >
              {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {creating ? "Provisioning..." : "Create Project"}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3 py-2 rounded-lg border border-border text-xs text-textSecondary hover:text-textPrimary"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="rounded-xl border border-border bg-surface">
          <StorXLoader label="Loading your projects..." />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderGit2}
          title="No projects created"
          description="Create a project to initialize StorX/projects/project_<id>/ in your Drive."
          action={
            <button
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Create Project
            </button>
          }
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((p, idx) => (
            <SpotlightCard
              key={p.id}
              className={`p-5 flex flex-col justify-between animate-fade-up stagger-${Math.min(6, idx + 1)}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/projects/${p.id}`}
                    className="text-sm font-semibold hover:text-accent transition-colors truncate"
                  >
                    {p.name}
                  </Link>
                  <StatusBadge
                    status={p.storageMode === "google_drive" ? "success" : "neutral"}
                    label={p.storageMode === "google_drive" ? "Google Drive" : "Sandbox"}
                  />
                </div>
                <div className="mt-2 font-mono text-[11px] text-textSecondary truncate">{p.id}</div>
                <div className="mt-3 text-xs text-textSecondary flex items-center gap-3">
                  <span className="capitalize">{p.environment}</span>
                  <span>•</span>
                  <span>{new Date(p.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-border flex items-center justify-between">
                <Link
                  href={`/projects/${p.id}`}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Open Console
                </Link>
                <button
                  onClick={() => handleDelete(p.id, p.name)}
                  disabled={deletingId === p.id}
                  className="p-1.5 rounded text-textSecondary hover:text-danger hover:bg-elevated"
                  title="Delete project"
                >
                  {deletingId === p.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-danger" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </SpotlightCard>
          ))}
        </div>
      )}
    </AppShell>
  );
}
