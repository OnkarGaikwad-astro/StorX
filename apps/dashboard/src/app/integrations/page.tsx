"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, HardDrive, Loader2, RefreshCw, ShieldCheck, Unplug } from "lucide-react";
import { AppShell, DriveSyncBar, StatusBadge } from "@/components/Shell";
import { apiFetch, getAuthToken, GoogleStatus } from "@/lib/api";

export default function IntegrationsPage() {
  const router = useRouter();
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<"connect" | "reconnect" | "verify" | "disconnect" | null>(null);
  const busy = busyAction !== null;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<GoogleStatus>("/api/v1/integrations/google/status")
      .then(setStatus)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load status"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("connected") === "true") {
      setNotice("Google Drive connected and verified successfully.");
      window.history.replaceState({}, "", "/integrations");
    } else if (params.get("error")) {
      setError(`Google OAuth error: ${params.get("error")}`);
      window.history.replaceState({}, "", "/integrations");
    }

    load();
  }, [router]);

  const handleConnect = async (operation: "connect" | "reconnect" = "connect") => {
    setError(null);
    setBusyAction(operation);
    try {
      const res = await apiFetch<{ authUrl: string }>(
        `/api/v1/integrations/google/connect?operation=${operation}`
      );
      window.location.href = res.authUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start Google OAuth");
      setBusyAction(null);
    }
  };

  const handleVerify = async () => {
    setError(null);
    setNotice(null);
    setBusyAction("verify");
    try {
      const res = await apiFetch<{ verified: boolean; rootFolderId: string }>(
        "/api/v1/integrations/google/verify",
        { method: "POST" }
      );
      setNotice(`Connection verified. StorX root folder ID: ${res.rootFolderId}`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm("Disconnect your Google Drive account from StorX?")) return;
    setError(null);
    setBusyAction("disconnect");
    try {
      await apiFetch("/api/v1/integrations/google/disconnect", { method: "DELETE" });
      setNotice("Google Drive disconnected.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disconnect");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <AppShell title="Integrations">
      <DriveSyncBar
        active={busy}
        label={
          busyAction === "verify"
            ? "Verifying Google Drive connection..."
            : busyAction === "disconnect"
              ? "Disconnecting Google Drive..."
              : busyAction
                ? "Redirecting to Google OAuth..."
                : undefined
        }
      />
      <div className="max-w-2xl space-y-6">
        <div>
          <h2 className="text-lg font-semibold">Integrations</h2>
          <p className="text-xs text-textSecondary mt-1">
            Manage external storage connections for your StorX projects.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg border border-danger/40 bg-danger/10 text-xs text-danger">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-lg border border-success/40 bg-success/10 text-xs text-success">
            {notice}
          </div>
        )}

        <div className="p-6 rounded-xl border border-border bg-surface space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-accent/15 border border-accent/30 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5 text-accent" />
              </div>
              <div>
                <h3 className="text-base font-semibold">
                  {status?.connected ? "Google Drive Connected" : "Connect Google Drive"}
                </h3>
                <p className="text-xs text-textSecondary mt-0.5">
                  Connect your own Google Drive to use it as the persistent storage layer for StorX.
                </p>
              </div>
            </div>
            {!loading && status && (
              <StatusBadge
                status={
                  status.connected
                    ? "success"
                    : status.status === "revoked"
                      ? "danger"
                      : "neutral"
                }
                label={
                  status.connected
                    ? "Connected"
                    : status.status === "revoked"
                      ? "Revoked"
                      : "Disconnected"
                }
              />
            )}
          </div>

          {loading ? (
            <div className="text-xs text-textSecondary py-4">Checking connection status...</div>
          ) : status?.connected ? (
            <div className="space-y-4 border-t border-border pt-4">
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-border bg-bg">
                  <span className="text-textSecondary block">Connected Account</span>
                  <span className="font-mono font-medium mt-0.5 block">
                    {status.googleEmail}
                  </span>
                </div>
                <div className="p-3 rounded-lg border border-border bg-bg">
                  <span className="text-textSecondary block">Last Verified</span>
                  <span className="font-medium mt-0.5 block">
                    {status.lastVerifiedAt
                      ? new Date(status.lastVerifiedAt).toLocaleString()
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={handleVerify}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-accent text-white dark:text-black text-xs font-medium hover:opacity-90 disabled:opacity-50"
                >
                  {busyAction === "verify" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  {busyAction === "verify" ? "Testing..." : "Test Connection"}
                </button>
                <button
                  onClick={() => handleConnect("reconnect")}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border text-xs font-medium hover:bg-elevated disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busyAction === "reconnect" ? "animate-spin" : ""}`} />
                  {busyAction === "reconnect" ? "Reconnecting..." : "Reconnect"}
                </button>
                <button
                  onClick={handleDisconnect}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-danger/40 text-danger text-xs font-medium hover:bg-danger/10 disabled:opacity-50"
                >
                  {busyAction === "disconnect" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Unplug className="w-3.5 h-3.5" />
                  )}
                  {busyAction === "disconnect" ? "Disconnecting..." : "Disconnect"}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 border-t border-border pt-4">
              <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-border bg-bg text-xs text-textSecondary">
                <ShieldCheck className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <div>
                  <span className="font-medium text-textPrimary">Least-privilege access:</span>{" "}
                  StorX requests <code className="font-mono">drive.file</code> permission only. It
                  can create, read, update, and delete files and folders created by StorX, and
                  cannot access unrelated files in your Google Drive.
                </div>
              </div>

              {status && !status.oauthConfigured && (
                <div className="p-3 rounded-lg border border-warning/40 bg-warning/10 text-xs text-warning">
                  Google OAuth is not configured on this StorX server yet. Ask your platform
                  administrator to set <code className="font-mono">GOOGLE_CLIENT_ID</code> and{" "}
                  <code className="font-mono">GOOGLE_CLIENT_SECRET</code>.
                </div>
              )}

              <button
                onClick={() => handleConnect("connect")}
                disabled={busy || !status?.oauthConfigured}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent text-white text-xs font-medium hover:opacity-90 disabled:opacity-50"
              >
                <HardDrive className="w-3.5 h-3.5" />
                {busy ? "Redirecting to Google..." : "Connect Google Drive"}
              </button>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
