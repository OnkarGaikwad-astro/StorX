"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2, Moon, ShieldCheck, Sparkles, Sun } from "lucide-react";
import { SpotlightCard } from "@/components/Shell";
import { useTheme } from "@/components/ThemeProvider";
import { apiFetch, setAuthToken } from "@/lib/api";

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleCursorAura = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--cx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--cy", `${e.clientY - rect.top}px`);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const res = await apiFetch<{ configured: boolean; authUrl: string | null }>(
        "/api/v1/auth/google"
      );
      if (!res.configured || !res.authUrl) {
        setError("Google Sign-In is not configured on this server yet.");
        setGoogleLoading(false);
        return;
      }
      window.location.href = res.authUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start Google sign-in");
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string }>("/api/v1/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      setAuthToken(data.token);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      onMouseMove={handleCursorAura}
      className="min-h-screen relative overflow-hidden flex flex-col bg-bg px-4"
      style={{
        backgroundImage:
          "radial-gradient(540px circle at var(--cx, 50%) var(--cy, 40%), var(--accent-soft), transparent 65%)",
      }}
    >
      <div className="absolute -left-24 top-12 w-72 h-72 bg-[var(--accent-soft)] liquid-orb" />
      <div className="absolute -right-24 bottom-12 w-80 h-80 bg-[var(--secondary-soft)] liquid-orb-delayed" />

      <header className="relative z-10 max-w-5xl w-full mx-auto h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 group">
          <img
            src="/logo.svg"
            alt="StorX"
            className="w-8 h-8 rounded-lg shadow-sm group-hover:scale-105 transition-transform"
          />
          <span className="font-semibold text-base tracking-tight">StorX</span>
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-full border border-border bg-surface/80 backdrop-blur-md hover:border-accent text-textSecondary hover:text-textPrimary"
          aria-label="Toggle theme"
        >
          {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <div className="relative z-10 flex-1 flex items-center justify-center py-8">
        <SpotlightCard tilt className="w-full max-w-sm p-6 rounded-[20px] shadow-2xl animate-modal-pop">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2.5">
              <img src="/logo.svg" alt="StorX" className="w-9 h-9 rounded-lg shadow-sm animate-float" />
              <div>
                <h1 className="text-base font-semibold">Create StorX Account</h1>
                <p className="text-xs text-textSecondary">Your Drive. Your Data. Your Backend.</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-accent text-[10px] font-semibold">
              <Sparkles className="w-3 h-3" /> Free
            </span>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl border border-danger/40 bg-danger/10 text-xs text-danger animate-fade-up">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading || loading}
            className="w-full py-2.5 px-4 rounded-xl border border-border bg-elevated/70 hover:border-accent hover:bg-elevated text-sm font-medium inline-flex items-center justify-center gap-2.5 mb-4 shadow-sm"
          >
            {googleLoading ? <Loader2 className="w-4 h-4 animate-spin text-accent" /> : <GoogleIcon />}
            {googleLoading ? "Redirecting to Google..." : "Continue with Google"}
          </button>

          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase">
              <span className="px-2.5 bg-surface text-textSecondary">or register with email</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-textSecondary mb-1.5">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-textSecondary mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-bg text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-textSecondary mb-1.5">
                Password (min 8 chars)
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-border bg-bg text-sm focus:outline-none focus:border-accent focus:ring-2 focus:ring-[var(--accent-soft)] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-2.5 p-0.5 text-textSecondary hover:text-textPrimary"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full py-2.5 rounded-xl bg-accent text-white dark:text-black text-sm font-semibold hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 shadow-md"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-border/60 flex items-center justify-between text-xs text-textSecondary">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-success" /> Free Forever
            </span>
            <span>
              Have an account?{" "}
              <Link href="/login" className="text-accent hover:underline font-medium">
                Sign in
              </Link>
            </span>
          </div>
        </SpotlightCard>
      </div>
    </div>
  );
}
