"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/Shell";
import { useTheme } from "@/components/ThemeProvider";
import { apiFetch, DeveloperProfile, getAuthToken, Workspace } from "@/lib/api";

export default function SettingsPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [profile, setProfile] = useState<DeveloperProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [newWsName, setNewWsName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<{ developer: DeveloperProfile; workspaces: Workspace[] }>("/api/v1/auth/me")
      .then((res) => {
        setProfile(res.developer);
        setWorkspaces(res.workspaces);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load profile"));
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

  return (
    <AppShell title="Settings">
      <div className="max-w-3xl space-y-6">
        {error && (
          <div className="p-3 rounded-lg border border-danger/40 bg-danger/10 text-xs text-danger">
            {error}
          </div>
        )}

        <div className="p-5 rounded-xl border border-border bg-surface space-y-3">
          <h2 className="text-sm font-semibold">Developer Profile</h2>
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-textSecondary block">Name</span>
              <span className="font-medium">{profile?.name || "—"}</span>
            </div>
            <div>
              <span className="text-textSecondary block">Email</span>
              <span className="font-mono">{profile?.email || "—"}</span>
            </div>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-border bg-surface space-y-4">
          <h2 className="text-sm font-semibold">Workspaces</h2>
          <ul className="divide-y divide-border text-xs">
            {workspaces.map((ws) => (
              <li key={ws.id} className="py-2 flex items-center justify-between">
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
              className="flex-1 px-3 py-1.5 rounded-lg border border-border bg-bg text-xs"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-accent text-white text-xs font-medium"
            >
              Add Workspace
            </button>
          </form>
        </div>

        <div className="p-5 rounded-xl border border-border bg-surface flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Appearance</h2>
            <p className="text-xs text-textSecondary">Current theme: {theme}</p>
          </div>
          <button
            onClick={toggleTheme}
            className="px-3.5 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-elevated"
          >
            Switch to {theme === "dark" ? "Light" : "Dark"} Mode
          </button>
        </div>
      </div>
    </AppShell>
  );
}
