"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HardDrive, Plug, RefreshCw } from "lucide-react";
import { AppShell, LoadingSkeleton, StatusBadge } from "@/components/Shell";
import { useTheme } from "@/components/ThemeProvider";
import { apiFetch, DeveloperProfile, getAuthToken, Workspace } from "@/lib/api";

export default function SettingsPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [profile, setProfile] = useState<DeveloperProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [newWsName, setNewWsName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<{ developer: DeveloperProfile; workspaces: Workspace[] }>("/api/v1/auth/me")
      .then((res) => {
        setProfile(res.developer);
        setWorkspaces(res.workspaces);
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

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: newWsName.trim() }),
      });
      setNewWsName("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create workspace");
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
          <div className="p-3.5 rounded-[14px] border border-danger/40 bg-[var(--danger-soft)] text-xs text-danger">
            {error}
          </div>
        )}

        {/* Profile Card with Google Account Avatar */}
        <div className="p-6 rounded-[18px] border border-border bg-surface space-y-5">
          {loading ? (
            <LoadingSkeleton rows={2} />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  {profile?.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={profile.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-full object-cover border-2 border-accent/40 shadow-sm"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-accent text-white text-lg font-bold flex items-center justify-center shadow-sm">
                      {initials}
                    </div>
                  )}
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

                <Link
                  href="/integrations"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-elevated border border-border hover:border-accent text-xs font-semibold transition-all"
                >
                  {profile?.googleEmail ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 text-accent" /> Manage Google Drive
                    </>
                  ) : (
                    <>
                      <Plug className="w-3.5 h-3.5 text-accent" /> Connect Google to Sync Avatar
                    </>
                  )}
                </Link>
              </div>

              {!profile?.avatarUrl && profile?.googleEmail && (
                <div className="p-3 rounded-[12px] bg-elevated/60 border border-border text-xs text-textSecondary flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-accent shrink-0" />
                    Reconnect Google Drive once in Integrations to sync your Google profile avatar.
                  </span>
                  <Link href="/integrations" className="text-accent font-semibold hover:underline shrink-0">
                    Reconnect →
                  </Link>
                </div>
              )}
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
              className="px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold hover:opacity-90"
            >
              Add Workspace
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
