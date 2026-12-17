"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, Check, Copy, KeyRound, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { AppShell, DriveSyncBar, LoadingSkeleton, StatusBadge } from "@/components/Shell";
import { ApiKeyInfo, apiFetch, getAuthToken, getCached, Project } from "@/lib/api";

export default function ApiKeysPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = params.projectId;

  const [project, setProject] = useState<Project | null>(() =>
    getCached<Project>(`/api/v1/projects/${projectId}`)
  );
  const [keys, setKeys] = useState<ApiKeyInfo[]>(
    () => getCached<ApiKeyInfo[]>(`/api/v1/projects/${projectId}/keys`) ?? []
  );
  const [name, setName] = useState("");
  const [type, setType] = useState<"public" | "secret">("public");
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loadingKeys, setLoadingKeys] = useState(() => !getCached(`/api/v1/projects/${projectId}/keys`));
  const [creating, setCreating] = useState(false);
  const [busyKeyAction, setBusyKeyAction] = useState<string | null>(null);
  const [executingLabel, setExecutingLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [proj, list] = await Promise.all([
        apiFetch<Project>(`/api/v1/projects/${projectId}`),
        apiFetch<ApiKeyInfo[]>(`/api/v1/projects/${projectId}/keys`),
      ]);
      setProject(proj);
      setKeys(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load keys");
    } finally {
      setLoadingKeys(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }
    load();
  }, [load, router]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setError(null);
    setCreating(true);
    setExecutingLabel(`Generating ${type} API key...`);
    const resolvedName =
      name.trim() ||
      (type === "public" ? `client-key-${keys.length + 1}` : `server-key-${keys.length + 1}`);
    try {
      const created = await apiFetch<{ key: string }>(`/api/v1/projects/${projectId}/keys`, {
        method: "POST",
        body: JSON.stringify({ name: resolvedName, type }),
      });
      setRevealedKey(created.key);
      setName("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create key");
    } finally {
      setCreating(false);
      setExecutingLabel(null);
    }
  };

  const handleRotate = async (keyId: string) => {
    if (busyKeyAction) return;
    if (!confirm("Rotate this key? The old key will be immediately revoked.")) return;
    setBusyKeyAction(`rotate:${keyId}`);
    setExecutingLabel("Rotating API key...");
    try {
      const rotated = await apiFetch<{ key: string }>(
        `/api/v1/projects/${projectId}/keys/${keyId}/rotate`,
        { method: "POST" }
      );
      setRevealedKey(rotated.key);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rotate key");
    } finally {
      setBusyKeyAction(null);
      setExecutingLabel(null);
    }
  };

  const handleRevoke = async (keyId: string) => {
    if (busyKeyAction) return;
    if (!confirm("Revoke this API key? Applications using it will stop working immediately.")) return;
    setBusyKeyAction(`revoke:${keyId}`);
    setExecutingLabel("Revoking API key...");
    try {
      await apiFetch(`/api/v1/projects/${projectId}/keys/${keyId}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke key");
    } finally {
      setBusyKeyAction(null);
      setExecutingLabel(null);
    }
  };

  const copyRevealed = async () => {
    if (!revealedKey) return;
    await navigator.clipboard.writeText(revealedKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <AppShell projectId={projectId} projectName={project?.name} title="API Keys">
      <DriveSyncBar active={Boolean(executingLabel)} label={executingLabel ?? undefined} />
      <div className="max-w-4xl space-y-6">
        {error && (
          <div className="p-3 rounded-lg border border-danger/40 bg-danger/10 text-xs text-danger">
            {error}
          </div>
        )}

        {revealedKey && (
          <div className="p-4 rounded-xl border border-warning/40 bg-warning/10 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-warning">
              <AlertTriangle className="w-4 h-4" />
              Copy your new API key now — it will never be shown again!
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 p-2.5 rounded-lg bg-bg border border-border font-mono text-xs break-all">
                {revealedKey}
              </code>
              <button
                onClick={copyRevealed}
                className="px-3 py-2 rounded-lg bg-accent text-white text-xs font-medium inline-flex items-center gap-1"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={handleCreate}
          className="p-5 rounded-xl border border-border bg-surface space-y-3"
        >
          <div className="grid sm:grid-cols-4 gap-4 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-textSecondary mb-1.5">
                Key Name <span className="font-normal opacity-75">(optional)</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={type === "public" ? "e.g. web-client, mobile-app" : "e.g. backend-server, cli-script"}
                className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-textSecondary mb-1.5">Key Scope</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as "public" | "secret")}
                className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-xs"
              >
                <option value="public">Public Client (pk_live_)</option>
                <option value="secret">Secret Server (sk_live_)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-white dark:text-black text-xs font-medium"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              {creating ? "Generating..." : "Generate Key"}
            </button>
          </div>
          <p className="text-[11px] text-textSecondary">
            {type === "public"
              ? "Public keys (pk_live_) are safe for frontend/mobile apps and restrict admin/schema operations."
              : "Secret keys (sk_live_) grant full backend access without needing a web client key. Keep them server-side only."}
          </p>
        </form>

        <div className="rounded-xl border border-border bg-surface overflow-x-auto">
          {loadingKeys && keys.length === 0 ? (
            <LoadingSkeleton rows={3} />
          ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-elevated/60 text-textSecondary">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Prefix</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Last Used</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {keys.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-textSecondary">
                    <KeyRound className="w-5 h-5 mx-auto mb-2 opacity-60" />
                    No API keys generated yet.
                  </td>
                </tr>
              ) : (
                keys.map((k) => (
                  <tr key={k.id}>
                    <td className="px-4 py-3 font-medium">{k.name}</td>
                    <td className="px-4 py-3 uppercase font-mono text-[11px]">{k.type}</td>
                    <td className="px-4 py-3 font-mono text-textSecondary">{k.prefix}...</td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={k.revokedAt ? "danger" : "success"}
                        label={k.revokedAt ? "Revoked" : "Active"}
                      />
                    </td>
                    <td className="px-4 py-3 text-textSecondary">
                      {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : "Never"}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {!k.revokedAt && (
                        <>
                          <button
                            onClick={() => handleRotate(k.id)}
                            disabled={busyKeyAction === `rotate:${k.id}`}
                            className="inline-flex items-center gap-1 text-accent hover:underline"
                          >
                            <RefreshCw className={`w-3 h-3 ${busyKeyAction === `rotate:${k.id}` ? "animate-spin" : ""}`} />
                            {busyKeyAction === `rotate:${k.id}` ? "Rotating..." : "Rotate"}
                          </button>
                          <button
                            onClick={() => handleRevoke(k.id)}
                            disabled={busyKeyAction === `revoke:${k.id}`}
                            className="inline-flex items-center gap-1 text-danger hover:underline"
                          >
                            {busyKeyAction === `revoke:${k.id}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                            {busyKeyAction === `revoke:${k.id}` ? "Revoking..." : "Revoke"}
                          </button>
                        </>
                      )}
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
