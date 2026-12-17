"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Download,
  Edit3,
  Eye,
  FolderOpen,
  Globe,
  HardDrive,
  Link2,
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { AppShell, DriveSyncBar, EmptyState, StatusBadge, StorXLoader, SyncPill } from "@/components/Shell";
import { API_URL, apiFetch, getAuthToken, getCached, invalidateApiCache, Project, StorageBucket, StorageFile } from "@/lib/api";

export default function StorageExplorerPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = params.projectId;

  const [project, setProject] = useState<Project | null>(() =>
    getCached<Project>(`/api/v1/projects/${projectId}`)
  );
  const [buckets, setBuckets] = useState<StorageBucket[]>(
    () => getCached<StorageBucket[]>(`/api/v1/projects/${projectId}/storage/buckets`) ?? []
  );
  const [selectedBucket, setSelectedBucket] = useState<string | null>(() => {
    const cached = getCached<StorageBucket[]>(`/api/v1/projects/${projectId}/storage/buckets`);
    return cached?.[0]?.name ?? null;
  });
  const [files, setFiles] = useState<StorageFile[]>(() => {
    const cachedBkts = getCached<StorageBucket[]>(`/api/v1/projects/${projectId}/storage/buckets`);
    const bName = cachedBkts?.[0]?.name;
    return bName
      ? getCached<StorageFile[]>(
          `/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(bName)}/files`
        ) ?? []
      : [];
  });
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [newBucketName, setNewBucketName] = useState("");
  const [newBucketPublic, setNewBucketPublic] = useState(false);
  const [showCreateBucket, setShowCreateBucket] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [renamingFile, setRenamingFile] = useState<StorageFile | null>(null);
  const [renamePath, setRenamePath] = useState("");
  const [preview, setPreview] = useState<{
    file: StorageFile;
    url?: string;
    text?: string;
  } | null>(null);

  const [signedNotice, setSignedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creatingBucket, setCreatingBucket] = useState(false);
  const [togglingBucket, setTogglingBucket] = useState(false);
  const [deletingBucket, setDeletingBucket] = useState(false);
  const [busyFileAction, setBusyFileAction] = useState<string | null>(null);
  const [executingLabel, setExecutingLabel] = useState<string | null>(null);

  const loadBuckets = useCallback(async () => {
    try {
      const [proj, bkts] = await Promise.all([
        apiFetch<Project>(`/api/v1/projects/${projectId}`),
        apiFetch<StorageBucket[]>(`/api/v1/projects/${projectId}/storage/buckets`),
      ]);
      setProject(proj);
      setBuckets(bkts);
      if (bkts.length > 0 && !selectedBucket) {
        setSelectedBucket(bkts[0]!.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load buckets");
    }
  }, [projectId, selectedBucket]);

  const loadFiles = useCallback(async () => {
    if (!selectedBucket) {
      setFiles([]);
      return;
    }
    const path = `/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(selectedBucket)}/files`;
    const cached = getCached<StorageFile[]>(path);
    if (cached) setFiles(cached);
    setLoadingFiles(true);
    try {
      const list = await apiFetch<StorageFile[]>(path);
      setFiles(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load files");
    } finally {
      setLoadingFiles(false);
    }
  }, [projectId, selectedBucket]);

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }
    loadBuckets();
  }, [loadBuckets, router]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const handleCreateBucket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingBucket) return;
    setError(null);
    setCreatingBucket(true);
    setExecutingLabel(`Creating bucket "${newBucketName.trim()}" in Google Drive...`);
    try {
      const createdBucket = await apiFetch<StorageBucket>(
        `/api/v1/projects/${projectId}/storage/buckets`,
        {
          method: "POST",
          body: JSON.stringify({ name: newBucketName.trim(), public: newBucketPublic }),
        }
      );
      invalidateApiCache(`/api/v1/projects/${projectId}/storage/buckets`);
      setBuckets((prev) => [...prev, createdBucket]);
      setNewBucketName("");
      setShowCreateBucket(false);
      setSelectedBucket(createdBucket.name);
      setSignedNotice(`Bucket "${createdBucket.name}" created.`);
      setTimeout(() => setSignedNotice(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create bucket");
    } finally {
      setCreatingBucket(false);
      setExecutingLabel(null);
    }
  };

  const handleDeleteBucket = async (bucketName: string) => {
    if (deletingBucket) return;
    if (!confirm(`Delete bucket "${bucketName}" and all its files from Drive?`)) return;
    setError(null);
    setDeletingBucket(true);
    setExecutingLabel(`Deleting bucket "${bucketName}" from Google Drive...`);
    try {
      await apiFetch(
        `/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(bucketName)}`,
        { method: "DELETE" }
      );
      invalidateApiCache(`/api/v1/projects/${projectId}/storage/buckets`);
      setBuckets((prev) => {
        const remaining = prev.filter((b) => b.name !== bucketName);
        setSelectedBucket(remaining[0]?.name ?? null);
        return remaining;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete bucket");
    } finally {
      setDeletingBucket(false);
      setExecutingLabel(null);
    }
  };

  const uploadSingleFile = async (file: File) => {
    if (!selectedBucket) return;
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const token = getAuthToken();
      const res = await fetch(
        `${API_URL}/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(selectedBucket)}/upload`,
        {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: form,
        }
      );
      if (!res.ok) {
        const j = await res.json();
        throw new Error(j.error?.message || "Upload failed");
      }
      await loadFiles();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await uploadSingleFile(file);
  };

  const handleRenameFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFile || !selectedBucket) return;
    setError(null);
    setBusyFileAction(`rename:${renamingFile.id}`);
    setExecutingLabel(`Renaming ${renamingFile.name}...`);
    try {
      await apiFetch(
        `/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(selectedBucket)}/files/${renamingFile.id}`,
        { method: "PATCH", body: JSON.stringify({ path: renamePath.trim() }) }
      );
      setRenamingFile(null);
      await loadFiles();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rename failed");
    } finally {
      setBusyFileAction(null);
      setExecutingLabel(null);
    }
  };

  const handlePreview = async (file: StorageFile) => {
    if (!selectedBucket) return;
    setBusyFileAction(`preview:${file.id}`);
    setExecutingLabel(`Loading preview for ${file.name}...`);
    try {
      const token = getAuthToken();
      const res = await fetch(
        `${API_URL}/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(selectedBucket)}/files/${file.id}/download`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      const blob = await res.blob();
      if (file.mimeType.startsWith("image/")) {
        setPreview({ file, url: URL.createObjectURL(blob) });
      } else if (file.mimeType.startsWith("text/") || file.mimeType === "application/json") {
        setPreview({ file, text: await blob.text() });
      } else {
        setError(`Preview not supported for ${file.mimeType}. Use Download instead.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setBusyFileAction(null);
      setExecutingLabel(null);
    }
  };

  const handleToggleBucketPublic = async () => {
    if (!activeBucket || togglingBucket) return;
    const targetName = activeBucket.name;
    const nextPublic = !activeBucket.public;
    setError(null);
    setTogglingBucket(true);
    setExecutingLabel(
      `Updating "${targetName}" to ${nextPublic ? "Public" : "Private"} in Google Drive...`
    );
    // Optimistically flip state so the UI responds immediately
    setBuckets((prev) =>
      prev.map((b) => (b.name === targetName ? { ...b, public: nextPublic } : b))
    );
    try {
      const updated = await apiFetch<StorageBucket>(
        `/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(targetName)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ public: nextPublic }),
        }
      );
      invalidateApiCache(`/api/v1/projects/${projectId}/storage/buckets`);
      setBuckets((prev) =>
        prev.map((b) => (b.name === targetName ? updated : b))
      );
      setSignedNotice(
        `Bucket "${targetName}" is now ${updated.public ? "Public (constant URLs enabled)" : "Private (signed URLs required)"}.`
      );
      setTimeout(() => setSignedNotice(null), 3500);
    } catch (err) {
      // Roll back optimistic state on error
      setBuckets((prev) =>
        prev.map((b) => (b.name === targetName ? { ...b, public: !nextPublic } : b))
      );
      setError(err instanceof Error ? err.message : "Failed to update bucket visibility");
    } finally {
      setTogglingBucket(false);
      setExecutingLabel(null);
    }
  };

  const handleCopyConstantUrl = async (fileId: string) => {
    if (!selectedBucket) return;
    const url = `${API_URL}/api/v1/storage/public/${encodeURIComponent(projectId)}/${encodeURIComponent(selectedBucket)}/${encodeURIComponent(fileId)}`;
    await navigator.clipboard.writeText(url);
    setSignedNotice("Constant public URL copied (never expires)!");
    setTimeout(() => setSignedNotice(null), 4000);
  };

  const handleSignUrl = async (fileId: string) => {
    if (!selectedBucket) return;
    setBusyFileAction(`sign:${fileId}`);
    setExecutingLabel("Generating 5-minute signed URL...");
    try {
      const res = await apiFetch<{ signedUrl: string; expiresAt: string }>(
        `/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(selectedBucket)}/files/${fileId}/sign`,
        { method: "POST", body: JSON.stringify({ expiresInSeconds: 300 }) }
      );
      await navigator.clipboard.writeText(res.signedUrl);
      setSignedNotice(`Signed URL copied (expires ${new Date(res.expiresAt).toLocaleTimeString()})`);
      setTimeout(() => setSignedNotice(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create signed URL");
    } finally {
      setBusyFileAction(null);
      setExecutingLabel(null);
    }
  };

  const handleDownload = async (file: StorageFile) => {
    if (!selectedBucket) return;
    setBusyFileAction(`download:${file.id}`);
    setExecutingLabel(`Downloading ${file.name} from Google Drive...`);
    try {
      const token = getAuthToken();
      const res = await fetch(
        `${API_URL}/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(selectedBucket)}/files/${file.id}/download`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed");
    } finally {
      setBusyFileAction(null);
      setExecutingLabel(null);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    if (!selectedBucket || !confirm("Delete this file from Drive?")) return;
    setBusyFileAction(`delete:${fileId}`);
    setExecutingLabel("Deleting file from Google Drive...");
    try {
      await apiFetch(
        `/api/v1/projects/${projectId}/storage/buckets/${encodeURIComponent(selectedBucket)}/files/${fileId}`,
        { method: "DELETE" }
      );
      await loadFiles();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusyFileAction(null);
      setExecutingLabel(null);
    }
  };

  const activeBucket = buckets.find((b) => b.name === selectedBucket) ?? null;

  const filteredFiles = searchQuery.trim()
    ? files.filter(
        (f) =>
          f.path.toLowerCase().includes(searchQuery.toLowerCase()) ||
          f.mimeType.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : files;

  return (
    <AppShell projectId={projectId} projectName={project?.name} title="Storage Explorer">
      <DriveSyncBar
        active={Boolean(executingLabel || uploading)}
        label={executingLabel || (uploading ? "Uploading file to Google Drive..." : undefined)}
      />
      {error && (
        <div className="mb-4 p-3 rounded-lg border border-danger/40 bg-danger/10 text-xs text-danger animate-fade-up">
          {error}
        </div>
      )}
      {signedNotice && (
        <div className="mb-4 p-3 rounded-lg border border-success/40 bg-success/10 text-xs text-success animate-fade-up">
          {signedNotice}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
              Buckets ({buckets.length})
            </span>
            <button
              onClick={() => setShowCreateBucket((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-accent text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>
          </div>

          {showCreateBucket && (
            <form
              onSubmit={handleCreateBucket}
              className="p-3 rounded-xl border border-border bg-surface space-y-2.5"
            >
              <input
                type="text"
                required
                pattern="^[a-z0-9][a-z0-9_-]{1,62}$"
                placeholder="avatars"
                value={newBucketName}
                onChange={(e) => setNewBucketName(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-bg text-xs font-mono"
              />
              <label className="flex items-center gap-2 text-xs text-textSecondary">
                <input
                  type="checkbox"
                  checked={newBucketPublic}
                  onChange={(e) => setNewBucketPublic(e.target.checked)}
                />
                Public bucket
              </label>
              <button
                type="submit"
                disabled={creatingBucket}
                className="w-full py-1.5 rounded-lg bg-accent text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
              >
                {creatingBucket && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {creatingBucket ? "Creating..." : "Create Bucket"}
              </button>
            </form>
          )}

          <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
            {buckets.length === 0 ? (
              <div className="p-4 text-xs text-textSecondary">No buckets yet.</div>
            ) : (
              buckets.map((b) => (
                <div
                  key={b.name}
                  onClick={() => setSelectedBucket(b.name)}
                  className={`flex items-center justify-between px-3 py-2.5 text-xs cursor-pointer ${
                    selectedBucket === b.name ? "bg-accent/15 text-accent font-medium" : "hover:bg-elevated"
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-mono">{b.name}</span>
                  </div>
                  <StatusBadge status={b.public ? "success" : "neutral"} label={b.public ? "Public" : "Private"} />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-9 space-y-4">
          {!selectedBucket ? (
            <EmptyState
              icon={HardDrive}
              title="No bucket selected"
              description="Create a storage bucket to upload and manage files in your Drive."
              action={
                <button
                  onClick={() => setShowCreateBucket(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-white text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Create Bucket
                </button>
              }
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-border bg-surface">
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-semibold font-mono">{selectedBucket}</span>
                  <SyncPill active={loadingFiles && files.length > 0} label="Syncing" />
                  {activeBucket && (
                    <button
                      type="button"
                      disabled={togglingBucket}
                      onClick={handleToggleBucketPublic}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold transition-all ${
                        togglingBucket
                          ? "border-accent bg-[var(--accent-soft)] text-accent"
                          : activeBucket.public
                            ? "border-success/40 bg-success/10 text-success hover:border-success"
                            : "border-border bg-elevated text-textPrimary hover:border-accent"
                      }`}
                      title="Toggle public/private bucket"
                    >
                      {togglingBucket ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : activeBucket.public ? (
                        <Globe className="w-3 h-3" />
                      ) : (
                        <Lock className="w-3 h-3" />
                      )}
                      {togglingBucket
                        ? `Saving ${activeBucket.public ? "Public" : "Private"}...`
                        : activeBucket.public
                          ? "Public (Switch to Private)"
                          : "Private (Make Public for Constant URLs)"}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-textSecondary absolute left-2.5 top-2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter files..."
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-border bg-bg text-xs focus:outline-none focus:border-accent w-44"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium cursor-pointer hover:opacity-90">
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {uploading ? "Uploading..." : "Upload File"}
                    <input
                      type="file"
                      disabled={uploading}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadSingleFile(f);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={deletingBucket}
                    onClick={() => handleDeleteBucket(selectedBucket)}
                    className="p-1.5 rounded-lg border border-border text-textSecondary hover:text-danger"
                    title="Delete bucket"
                  >
                    {deletingBucket ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Drag and drop zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`p-4 rounded-xl border border-dashed text-center text-xs transition-colors ${
                  dragActive
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-border bg-surface/40 text-textSecondary"
                }`}
              >
                Drag & drop a file here to upload directly to{" "}
                <span className="font-mono text-textPrimary">{selectedBucket}</span>
              </div>

              <div className="rounded-xl border border-border bg-surface overflow-x-auto">
                {loadingFiles && files.length === 0 ? (
                  <StorXLoader label={`Loading files from ${selectedBucket}...`} />
                ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-elevated/60 text-textSecondary">
                    <tr>
                      <th className="px-4 py-2.5">Name / Path</th>
                      <th className="px-4 py-2.5">MIME Type</th>
                      <th className="px-4 py-2.5">Size</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredFiles.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-textSecondary">
                          No files found in this bucket.
                        </td>
                      </tr>
                    ) : (
                      filteredFiles.map((f) => (
                        <tr key={f.id} className="hover:bg-elevated/40">
                          <td className="px-4 py-2.5 font-mono">{f.path}</td>
                          <td className="px-4 py-2.5 text-textSecondary">{f.mimeType}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            {(f.sizeBytes / 1024).toFixed(1)} KB
                          </td>
                          <td className="px-4 py-2.5 text-right space-x-2.5 whitespace-nowrap">
                            {(f.mimeType.startsWith("image/") ||
                              f.mimeType.startsWith("text/") ||
                              f.mimeType === "application/json") && (
                              <button
                                onClick={() => handlePreview(f)}
                                disabled={busyFileAction === `preview:${f.id}`}
                                className="inline-flex items-center gap-1 text-textPrimary hover:underline"
                              >
                                {busyFileAction === `preview:${f.id}` ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}{" "}
                                Preview
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setRenamingFile(f);
                                setRenamePath(f.path);
                              }}
                              className="inline-flex items-center gap-1 text-textSecondary hover:text-textPrimary"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Rename
                            </button>
                            {activeBucket?.public ? (
                              <button
                                onClick={() => handleCopyConstantUrl(f.id)}
                                className="inline-flex items-center gap-1 text-success font-semibold hover:underline"
                                title="Copy permanent constant URL"
                              >
                                <Link2 className="w-3.5 h-3.5" /> Copy URL
                              </button>
                            ) : (
                              <button
                                onClick={() => handleSignUrl(f.id)}
                                disabled={busyFileAction === `sign:${f.id}`}
                                className="inline-flex items-center gap-1 text-accent hover:underline"
                                title="Copy 5-minute signed URL (make bucket Public for a constant URL)"
                              >
                                {busyFileAction === `sign:${f.id}` ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Link2 className="w-3.5 h-3.5" />
                                )}{" "}
                                Sign (5m)
                              </button>
                            )}
                            <button
                              onClick={() => handleDownload(f)}
                              disabled={busyFileAction === `download:${f.id}`}
                              className="inline-flex items-center gap-1 text-textPrimary hover:underline"
                            >
                              {busyFileAction === `download:${f.id}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}{" "}
                              Download
                            </button>
                            <button
                              onClick={() => handleDeleteFile(f.id)}
                              disabled={busyFileAction === `delete:${f.id}`}
                              className="inline-flex items-center gap-1 text-danger hover:underline"
                            >
                              {busyFileAction === `delete:${f.id}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Rename Modal */}
      {renamingFile && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleRenameFile}
            className="w-full max-w-sm rounded-xl border border-border bg-modal shadow-2xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold">Rename File</h3>
            <input
              type="text"
              required
              value={renamePath}
              onChange={(e) => setRenamePath(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingFile(null)}
                className="px-3.5 py-2 rounded-lg border border-border text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-medium"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preview Modal */}
      {preview && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-xl border border-border bg-modal shadow-2xl p-5 space-y-4 max-h-[85vh] overflow-auto">
            <div className="flex items-center justify-between">
              <span className="text-sm font-mono font-semibold">{preview.file.path}</span>
              <button
                onClick={() => {
                  if (preview.url) URL.revokeObjectURL(preview.url);
                  setPreview(null);
                }}
                className="text-xs text-textSecondary hover:text-textPrimary"
              >
                Close
              </button>
            </div>
            {preview.url && (
              <img
                src={preview.url}
                alt={preview.file.name}
                className="max-h-[65vh] mx-auto rounded-lg border border-border"
              />
            )}
            {preview.text !== undefined && (
              <pre className="p-4 rounded-lg border border-border bg-bg text-xs font-mono overflow-x-auto whitespace-pre-wrap">
                {preview.text}
              </pre>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
