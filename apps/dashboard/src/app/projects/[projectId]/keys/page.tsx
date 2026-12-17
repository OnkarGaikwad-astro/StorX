"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, Check, Copy, KeyRound, Plus, RefreshCw, Trash2 } from "lucide-react";
import { AppShell, StatusBadge } from "@/components/Shell";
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
    setError(null);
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
    }
  };

  const handleRotate = async (keyId: string) => {
    if (!confirm("Rotate this key? The old key will be immediately revoked.")) return;
    try {
      const rotated = await apiFetch<{ key: string }>(
        `/api/v1/projects/${projectId}/keys/${keyId}/rotate`,
        { method: "POST" }
      );
      setRevealedKey(rotated.key);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rotate key");
    }
  };

  const handleRevoke = async (keyId: string) => {
    if (!confirm("Revoke this API key? Applications using it will stop working immediately.")) return;
    try {
      await apiFetch(`/api/v1/projects/${projectId}/keys/${keyId}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke key");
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
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Generate Key
            </button>
          </div>
          <p className="text-[11px] text-textSecondary">
            {type === "public"
              ? "Public keys (pk_live_) are safe for frontend/mobile apps and restrict admin/schema operations."
              : "Secret keys (sk_live_) grant full backend access without needing a web client key. Keep them server-side only."}
          </p>
        </form>

        <div className="rounded-xl border border-border bg-surface overflow-x-auto">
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
                            className="inline-flex items-center gap-1 text-accent hover:underline"
                          >
                            <RefreshCw className="w-3 h-3" /> Rotate
                          </button>
                          <button
                            onClick={() => handleRevoke(k.id)}
                            className="inline-flex items-center gap-1 text-danger hover:underline"
                          >
                            <Trash2 className="w-3 h-3" /> Revoke
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
