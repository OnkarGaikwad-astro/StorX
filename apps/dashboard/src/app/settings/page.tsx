"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, Check, Loader2, Plug, RefreshCw, RotateCcw } from "lucide-react";
import { AppShell, LoadingSkeleton, StatusBadge } from "@/components/Shell";
import { useTheme } from "@/components/ThemeProvider";
import { apiFetch, DeveloperProfile, getAuthToken, Workspace } from "@/lib/api";

async function resizeImageToDataUrl(file: File, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const minSide = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - minSide) / 2;
  const sy = (bitmap.height - minSide) / 2;
  ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export default function SettingsPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [profile, setProfile] = useState<DeveloperProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [newWsName, setNewWsName] = useState("");
  const [editName, setEditName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [creatingWs, setCreatingWs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<{ developer: DeveloperProfile; workspaces: Workspace[] }>("/api/v1/auth/me")
      .then((res) => {
        setProfile(res.developer);
        setEditName(res.developer.name);
        setWorkspaces(res.workspaces);
        sessionStorage.setItem("storx_profile_cache", JSON.stringify(res.developer));
        window.dispatchEvent(new CustomEvent("storx-profile-updated", { detail: res.developer }));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load profile"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }
    load();
  }, [router]);

  const updateProfile = async (payload: { name?: string; avatarUrl?: string | null }, msg: string) => {
    setError(null);
    setSavingProfile(true);
    try {
      const updated = await apiFetch<DeveloperProfile>("/api/v1/auth/profile", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setProfile(updated);
      setEditName(updated.name);
      sessionStorage.setItem("storx_profile_cache", JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent("storx-profile-updated", { detail: updated }));
      setNotice(msg);
      setTimeout(() => setNotice(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 256);
      await updateProfile({ avatarUrl: dataUrl }, "Profile picture updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process image");
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingWs) return;
    setCreatingWs(true);
    try {
      await apiFetch("/api/v1/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: newWsName.trim() }),
      });
      setNewWsName("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create workspace");
    } finally {
      setCreatingWs(false);
    }
  };

  const initials = profile?.name
    ? profile.name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "U";

  return (
    <AppShell title="Profile & Settings">
      <div className="max-w-3xl space-y-5">
        {error && (
          <div className="p-3.5 rounded-[14px] border border-danger/40 bg-[var(--danger-soft)] text-xs text-danger animate-fade-up">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-[14px] border border-success/40 bg-[var(--success-soft)] text-xs text-success animate-fade-up">
            {notice}
          </div>
        )}

        {/* Profile Card with Google Account Avatar & Custom Upload */}
        <div className="p-6 rounded-[18px] border border-border bg-surface space-y-5">
          {loading ? (
            <LoadingSkeleton rows={2} />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="relative group">
                    {profile?.avatarUrl ? (
                      <img
                        src={profile.avatarUrl}
                        alt={profile.name}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-full object-cover border-2 border-accent/50 shadow-sm"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-accent text-white text-lg font-bold flex items-center justify-center shadow-sm">
                        {initials}
                      </div>
                    )}
                    <label
                      title="Change profile picture"
                      className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer text-white"
                    >
                      <Camera className="w-5 h-5" />
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={handleAvatarUpload}
                      />
                    </label>
                  </div>

                  <div>
                    <h2 className="text-base font-bold">{profile?.name || "Developer"}</h2>
                    <div className="text-xs font-mono text-textSecondary mt-0.5">
                      {profile?.email}
                    </div>
                    <div className="mt-2">
                      {profile?.googleEmail ? (
                        <StatusBadge
                          status="success"
                          label={`Google Linked: ${profile.googleEmail}`}
                        />
                      ) : (
                        <StatusBadge status="neutral" label="Google Drive Not Linked" />
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-accent text-white text-xs font-semibold cursor-pointer hover:opacity-90 transition-all">
                    {savingProfile ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    Change Photo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleAvatarUpload}
                    />
                  </label>

                  {profile?.googleAvatarUrl && profile.avatarUrl !== profile.googleAvatarUrl && (
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => updateProfile({ avatarUrl: null }, "Reverted to Google Account photo.")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-elevated border border-border hover:border-accent text-xs font-semibold transition-all"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-accent" /> Use Google Photo
                    </button>
                  )}

                  <Link
                    href="/integrations"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-elevated border border-border hover:border-accent text-xs font-semibold transition-all"
                  >
                    {profile?.googleEmail ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 text-accent" /> Google Drive
                      </>
                    ) : (
                      <>
                        <Plug className="w-3.5 h-3.5 text-accent" /> Connect Google
                      </>
                    )}
                  </Link>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (editName.trim()) {
                    updateProfile({ name: editName.trim() }, "Display name updated.");
                  }
                }}
                className="flex items-end gap-2 pt-3 border-t border-border"
              >
                <div className="flex-1">
                  <label className="block text-[11px] text-textSecondary mb-1">Display Name</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-elevated/50 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-elevated border border-border hover:border-accent text-xs font-semibold transition-all"
                >
                  <Check className="w-3.5 h-3.5 text-success" /> Save Name
                </button>
              </form>
            </>
          )}
        </div>

        {/* Workspaces Card */}
        <div className="p-5 rounded-[14px] border border-border bg-surface space-y-4">
          <h2 className="text-sm font-semibold">Workspaces</h2>
          <ul className="divide-y divide-border text-xs">
            {workspaces.map((ws) => (
              <li key={ws.id} className="py-2.5 flex items-center justify-between">
                <span className="font-medium">{ws.name}</span>
                <span className="font-mono text-textSecondary">{ws.id}</span>
              </li>
            ))}
          </ul>
          <form onSubmit={handleCreateWorkspace} className="flex gap-2">
            <input
              type="text"
              required
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="New workspace name"
              className="flex-1 px-3 py-2 rounded-lg border border-border bg-elevated/50 text-xs"
            />
            <button
              type="submit"
              disabled={creatingWs}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-white dark:text-black text-xs font-semibold hover:opacity-90"
            >
              {creatingWs && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {creatingWs ? "Adding..." : "Add Workspace"}
            </button>
          </form>
        </div>

        {/* Theme Card */}
        <div className="p-5 rounded-[14px] border border-border bg-surface flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Appearance</h2>
            <p className="text-xs text-textSecondary">Current theme: {theme}</p>
          </div>
          <button
            onClick={toggleTheme}
            className="px-4 py-2 rounded-full bg-elevated border border-border text-xs font-semibold hover:border-accent transition-all"
          >
            Switch to {theme === "dark" ? "Light" : "Dark"} Mode
          </button>
        </div>
      </div>
    </AppShell>
  );
}
