"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, Check, Loader2, Moon, Palette, Plug, RefreshCw, RotateCcw, Sparkles, Sun, Trash2, Zap } from "lucide-react";
import { AppShell, LoadingSkeleton, SpotlightCard, StatusBadge } from "@/components/Shell";
import { AccentTheme, GlassIntensity, useTheme } from "@/components/ThemeProvider";
import { API_URL, apiFetch, DeveloperProfile, getAuthToken, invalidateApiCache, Workspace } from "@/lib/api";

const ACCENT_THEMES: Array<{
  id: AccentTheme;
  name: string;
  swatch: string;
  secondary: string;
}> = [
  { id: "ocean", name: "Ocean Cyan", swatch: "#38bdf8", secondary: "#34d399" },
  { id: "emerald", name: "Emerald Mint", swatch: "#34d399", secondary: "#38bdf8" },
  { id: "violet", name: "Royal Violet", swatch: "#a78bfa", secondary: "#f472b6" },
  { id: "amber", name: "Solar Amber", swatch: "#fbbf24", secondary: "#34d399" },
  { id: "rose", name: "Crimson Rose", swatch: "#fb7185", secondary: "#a78bfa" },
  { id: "monochrome", name: "Monochrome", swatch: "#e4e4e7", secondary: "#71717a" },
];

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
  const {
    theme,
    setTheme,
    accentTheme,
    setAccentTheme,
    glassIntensity,
    setGlassIntensity,
    reduceMotion,
    setReduceMotion,
    compactMode,
    setCompactMode,
  } = useTheme();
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

        {/* Appearance & Color Themes Card */}
        <SpotlightCard className="p-5 space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-accent" />
              <div>
                <h2 className="text-sm font-semibold">Appearance &amp; Color Themes</h2>
                <p className="text-[11px] text-textSecondary">
                  Customize base mode, accent palette, liquid glass blur, and motion physics
                </p>
              </div>
            </div>
            <StatusBadge status="success" label="Live Preview" />
          </div>

          {/* Base Mode */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-textSecondary block">Base Surface Mode</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={`p-3 rounded-[12px] border text-left flex items-center gap-3 transition-all ${
                  theme === "dark"
                    ? "border-accent bg-[var(--accent-soft)]"
                    : "border-border bg-elevated/40 hover:border-accent/60"
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-black border border-white/20 flex items-center justify-center shrink-0">
                  <Moon className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-xs font-semibold">AMOLED Black</div>
                  <div className="text-[10px] text-textSecondary">Pure #000000 OLED dark</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTheme("light")}
                className={`p-3 rounded-[12px] border text-left flex items-center gap-3 transition-all ${
                  theme === "light"
                    ? "border-accent bg-[var(--accent-soft)]"
                    : "border-border bg-elevated/40 hover:border-accent/60"
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-[#f6f6e9] border border-[#3a6d8c]/30 flex items-center justify-center shrink-0">
                  <Sun className="w-4 h-4 text-[#3a6d8c]" />
                </div>
                <div>
                  <div className="text-xs font-semibold">Ocean Coast</div>
                  <div className="text-[10px] text-textSecondary">High-contrast daylight</div>
                </div>
              </button>
            </div>
          </div>

          {/* Accent Color Themes */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-textSecondary block">Accent Color Theme</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {ACCENT_THEMES.map((item) => {
                const selected = accentTheme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAccentTheme(item.id)}
                    className={`p-2.5 rounded-[12px] border flex items-center justify-between gap-2 text-left transition-all ${
                      selected
                        ? "border-accent bg-[var(--accent-soft)] shadow-sm"
                        : "border-border bg-elevated/40 hover:border-accent/60"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-5 h-5 rounded-full shrink-0 border border-white/25 shadow-sm"
                        style={{
                          background: `linear-gradient(135deg, ${item.swatch}, ${item.secondary})`,
                        }}
                      />
                      <span className="text-xs font-medium truncate">{item.name}</span>
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Liquid Glass Intensity */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-textSecondary flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-accent" /> Liquid Glass Blur
            </label>
            <div className="grid grid-cols-3 gap-2 p-1 rounded-full bg-elevated/60 border border-border">
              {(["minimal", "standard", "ultra"] as GlassIntensity[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setGlassIntensity(level)}
                  className={`py-1.5 rounded-full text-xs font-semibold capitalize transition-all ${
                    glassIntensity === level
                      ? "bg-surface text-textPrimary shadow-sm border border-border"
                      : "text-textSecondary hover:text-textPrimary"
                  }`}
                >
                  {level === "ultra" ? "Ultra Apple" : level}
                </button>
              ))}
            </div>
          </div>

          {/* Motion & Density Toggles */}
          <div className="grid sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setReduceMotion(!reduceMotion)}
              className="p-3 rounded-[12px] border border-border bg-elevated/40 hover:border-accent flex items-center justify-between text-left"
            >
              <div>
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-accent" /> Liquid Animations
                </div>
                <div className="text-[11px] text-textSecondary">
                  {reduceMotion ? "Reduced motion active" : "Spring & glass transitions on"}
                </div>
              </div>
              <StatusBadge
                status={reduceMotion ? "neutral" : "success"}
                label={reduceMotion ? "Off" : "On"}
              />
            </button>

            <button
              type="button"
              onClick={() => setCompactMode(!compactMode)}
              className="p-3 rounded-[12px] border border-border bg-elevated/40 hover:border-accent flex items-center justify-between text-left"
            >
              <div>
                <div className="text-xs font-semibold">Interface Density</div>
                <div className="text-[11px] text-textSecondary">
                  {compactMode ? "Compact spacing" : "Comfortable spacing"}
                </div>
              </div>
              <StatusBadge
                status={compactMode ? "warning" : "neutral"}
                label={compactMode ? "Compact" : "Default"}
              />
            </button>
          </div>
        </SpotlightCard>

        {/* Developer & Cache Controls */}
        <div className="p-5 rounded-[14px] border border-border bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Client Cache &amp; API</h2>
            <p className="text-xs text-textSecondary font-mono mt-0.5">{API_URL}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              invalidateApiCache();
              setNotice("Local dashboard cache cleared.");
              setTimeout(() => setNotice(null), 2500);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-elevated border border-border hover:border-accent text-xs font-semibold"
          >
            <Trash2 className="w-3.5 h-3.5 text-accent" /> Clear Local Cache
          </button>
        </div>
      </div>
    </AppShell>
  );
}
