"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { AppShell, LoadingSkeleton, StatusBadge } from "@/components/Shell";
import { apiFetch, getAuthToken, getCached, Project } from "@/lib/api";

interface ActivityEntry {
  id: string;
  actor_type: string;
  operation: string;
  resource: string;
  status: string;
  duration_ms: number;
  created_at: string;
}

export default function ProjectLogsPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = params.projectId;

  const [project, setProject] = useState<Project | null>(() =>
    getCached<Project>(`/api/v1/projects/${projectId}`)
  );
  const [logs, setLogs] = useState<ActivityEntry[]>(
    () => getCached<ActivityEntry[]>(`/api/v1/projects/${projectId}/activity`) ?? []
  );
  const [filterOp, setFilterOp] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setRefreshing(true);
    try {
      const qs = filterOp ? `?operation=${encodeURIComponent(filterOp)}` : "";
      const [proj, entries] = await Promise.all([
        apiFetch<Project>(`/api/v1/projects/${projectId}`),
        apiFetch<ActivityEntry[]>(`/api/v1/projects/${projectId}/activity${qs}`),
      ]);
      setProject(proj);
      setLogs(entries);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load activity");
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }
    load();
  }, [projectId, filterOp, router]);

  return (
    <AppShell projectId={projectId} projectName={project?.name} title="Activity & Logs">
      <div className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg border border-danger/40 bg-danger/10 text-xs text-danger">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <select
            value={filterOp}
            onChange={(e) => setFilterOp(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-border bg-surface text-xs"
          >
            <option value="">All Operations</option>
            <option value="DB_CREATE_TABLE">DB_CREATE_TABLE</option>
            <option value="DB_INSERT">DB_INSERT</option>
            <option value="DB_SELECT">DB_SELECT</option>
            <option value="DB_UPDATE">DB_UPDATE</option>
            <option value="DB_DELETE">DB_DELETE</option>
            <option value="STORAGE_FILE_UPLOADED">STORAGE_FILE_UPLOADED</option>
            <option value="API_KEY_CREATED">API_KEY_CREATED</option>
          </select>
          <button
            onClick={load}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs hover:bg-elevated"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-accent" : ""}`} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <div className="rounded-xl border border-border bg-surface overflow-x-auto">
          {refreshing && logs.length === 0 ? (
            <LoadingSkeleton rows={4} />
          ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-elevated/60 text-textSecondary">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Operation</th>
                <th className="px-4 py-2.5">Resource</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Duration</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-textSecondary">
                    No activity recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 font-mono text-textSecondary">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 font-mono">{l.operation}</td>
                    <td className="px-4 py-2.5 font-mono">{l.resource}</td>
                    <td className="px-4 py-2.5 capitalize">{l.actor_type}</td>
                    <td className="px-4 py-2.5 font-mono">{l.duration_ms}ms</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge
                        status={l.status === "success" ? "success" : "danger"}
                        label={l.status}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          )}
        </div>
      </div>
    </AppShell>
  );
}
