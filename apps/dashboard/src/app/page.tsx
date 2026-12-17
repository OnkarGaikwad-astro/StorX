"use client";

import Link from "next/link";
import {
  ArrowRight,
  Database,
  FileCode2,
  HardDrive,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { CodeBlock } from "@/components/Shell";
import { useTheme } from "@/components/ThemeProvider";

const SDK_SNIPPET = `import { createClient } from "@storx/sdk";

const storx = createClient({
  url: "http://localhost:4000",
  key: "pk_live_your_public_key"
});

const { data, error } = await storx
  .from("users")
  .select("*")
  .eq("age", 20)
  .limit(10);`;

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-bg text-textPrimary">
      <header className="border-b border-border bg-sidebar/80 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="StorX" className="w-8 h-8 rounded-lg shadow-sm" />
            <span className="font-semibold text-base tracking-tight">StorX</span>
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-textSecondary">
            <a href="#how-it-works" className="hover:text-textPrimary transition-colors">
              How it works
            </a>
            <a href="#features" className="hover:text-textPrimary transition-colors">
              Features
            </a>
            <a href="#architecture" className="hover:text-textPrimary transition-colors">
              Architecture
            </a>
            <a href="#faq" className="hover:text-textPrimary transition-colors">
              FAQ
            </a>
            <Link href="/docs" className="hover:text-textPrimary transition-colors">
              Docs
            </Link>
          </nav>
          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-md border border-border bg-surface text-textSecondary hover:text-textPrimary"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              href="/login"
              className="px-3 py-1.5 rounded-md border border-border text-xs font-medium hover:bg-elevated transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="px-3.5 py-1.5 rounded-md bg-accent text-white text-xs font-medium hover:opacity-90 transition-opacity"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden max-w-6xl mx-auto px-4 sm:px-6 pt-20 pb-16">
        <div className="absolute -left-16 top-6 w-64 h-64 bg-[var(--accent-soft)] liquid-orb" />
        <div className="absolute right-8 bottom-0 w-72 h-72 bg-[var(--secondary-soft)] liquid-orb-delayed" />
        <div className="relative z-10 max-w-3xl animate-fade-up">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border bg-surface text-xs text-textSecondary mb-6 animate-float">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
            </span>
            Google Drive-Powered Backend-as-a-Service
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.1]">
            <span className="text-textPrimary">Your Drive. Your Data. </span>
            <span className="animate-gradient-text">Your Backend.</span>
          </h1>
          <p className="mt-5 text-base sm:text-lg text-textSecondary leading-relaxed max-w-2xl">
            Build your application backend using the storage you already own. Connect Google Drive,
            manage structured data, and access everything through one developer-friendly API.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-white dark:text-black text-sm font-semibold hover:opacity-90 transition-opacity shadow-sm"
            >
              Get Started <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/docs"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-border bg-surface text-textPrimary text-sm font-medium hover:border-accent hover:bg-elevated transition-all"
            >
              Explore Documentation
            </Link>
          </div>
        </div>
      </section>

      {/* How StorX Works */}
      <section id="how-it-works" className="border-t border-border bg-sidebar/40 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">How StorX Works</h2>
          <p className="text-sm text-textSecondary mt-1">
            A real two-plane architecture: Control Plane metadata in PostgreSQL, application data in
            your connected Google Drive.
          </p>
          <div className="grid md:grid-cols-3 gap-5 mt-8">
            {[
              {
                step: "01",
                title: "Connect Google Drive",
                desc: "Authorize with least-privilege drive.file scope. Refresh tokens are encrypted with AES-256-GCM and never exposed to browsers.",
              },
              {
                step: "02",
                title: "Create Tables & Buckets",
                desc: "StorX provisions a structured StorX/projects/project_<id>/ folder hierarchy with paged JSON tables, manifests, and WAL journals.",
              },
              {
                step: "03",
                title: "Query via REST or @storx/sdk",
                desc: "Use public or secret API keys to perform validated CRUD, filtering, sorting, pagination, and file uploads from any app.",
              },
            ].map((item) => (
              <div key={item.step} className="p-5 rounded-xl border border-border bg-surface">
                <span className="font-mono text-xs text-accent">{item.step}</span>
                <h3 className="text-base font-semibold mt-2">{item.title}</h3>
                <p className="text-xs text-textSecondary mt-2 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features & SDK */}
      <section id="features" className="py-16 max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid lg:grid-cols-2 gap-10 items-start">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">
              Built for Data Ownership & Integrity
            </h2>
            <p className="text-sm text-textSecondary mt-2 leading-relaxed">
              Google Drive is not a transactional database. StorX bridges the gap with a custom
              page-based document engine, immutable page versions, and write-ahead logging.
            </p>
            <div className="grid sm:grid-cols-2 gap-4 mt-6">
              {[
                {
                  icon: Database,
                  title: "Page-Based DB Engine",
                  desc: "Typed schemas, primary & unique indexes, and batched JSON pages to respect Drive quotas.",
                },
                {
                  icon: HardDrive,
                  title: "Drive-Backed Storage",
                  desc: "Public & private buckets, MIME/size validation, and short-lived HMAC signed URLs.",
                },
                {
                  icon: ShieldCheck,
                  title: "WAL & Crash Recovery",
                  desc: "Project-level write leases, journaled commits, idempotency keys, and automatic rollback.",
                },
                {
                  icon: KeyRound,
                  title: "Scoped API Keys",
                  desc: "Separate pk_live_ public keys and sk_live_ secret keys stored as SHA-256 hashes.",
                },
              ].map((f) => {
                const Icon = f.icon;
                return (
                  <div key={f.title} className="p-4 rounded-lg border border-border bg-surface">
                    <Icon className="w-4 h-4 text-accent mb-2" />
                    <h3 className="text-sm font-semibold">{f.title}</h3>
                    <p className="text-xs text-textSecondary mt-1 leading-relaxed">{f.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-medium text-textSecondary">
              <FileCode2 className="w-4 h-4 text-accent" />
              <span>Developer SDK Example (@storx/sdk)</span>
            </div>
            <CodeBlock code={SDK_SNIPPET} language="typescript" />
            <div className="p-4 rounded-lg border border-border bg-surface font-mono text-xs text-textSecondary leading-relaxed">
              <div className="text-textPrimary font-semibold mb-1.5">
                Drive Folder Layout (Visible in your Google Drive)
              </div>
              <pre>{`Google Drive/StorX/projects/project_<id>/
├── database/
│   ├── catalog.json
│   ├── journal/wal_<txId>.json
│   └── tables/users/{schema.json, manifest.json, pages/, indexes/}
├── storage/{index.json, <bucket>/...}
└── system/{config.json, metadata.json}`}</pre>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture & Security */}
      <section id="architecture" className="border-t border-border bg-sidebar/40 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center gap-2 text-accent text-xs font-mono uppercase">
            <Lock className="w-3.5 h-3.5" /> Security & Architecture
          </div>
          <h2 className="text-2xl font-semibold tracking-tight mt-2">
            Strict Control Plane / Data Plane Separation
          </h2>
          <p className="text-sm text-textSecondary mt-2 max-w-2xl">
            Developer accounts, sessions, and hashed API keys live in PostgreSQL. Application records
            and files always live in your connected Drive—never locked inside a proprietary vendor
            database.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-16 max-w-6xl mx-auto px-4 sm:px-6">
        <h2 className="text-2xl font-semibold tracking-tight mb-6">Frequently Asked Questions</h2>
        <div className="grid md:grid-cols-2 gap-5">
          {[
            {
              q: "Is StorX full PostgreSQL on Google Drive?",
              a: "No. Google Drive is a file storage API, not a POSIX block device. StorX implements a purpose-built page-based document database with typed schemas, indexes, and WAL recovery.",
            },
            {
              q: "Can I see my data directly in Google Drive?",
              a: "Yes. Every project creates a transparent StorX/projects/project_<id>/ directory in your Drive containing readable JSON schemas, pages, and uploaded files.",
            },
            {
              q: "Can I test locally without Google OAuth credentials?",
              a: "Yes. When Google OAuth is not configured, StorX uses a persistent local sandbox Drive adapter with the exact same folder and page semantics.",
            },
            {
              q: "How are API keys and OAuth tokens protected?",
              a: "API keys are hashed with SHA-256 and shown once at creation. Google OAuth refresh tokens are encrypted at rest with AES-256-GCM.",
            },
          ].map((item) => (
            <div key={item.q} className="p-5 rounded-xl border border-border bg-surface">
              <h3 className="text-sm font-semibold">{item.q}</h3>
              <p className="text-xs text-textSecondary mt-2 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-border py-8 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-textSecondary">
          <div className="flex items-center gap-2">
            <img src="/logo.svg" alt="StorX" className="w-5 h-5 rounded" />
            <span>StorX — Your Drive. Your Data. Your Backend.</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/docs" className="hover:text-textPrimary">
              Documentation
            </Link>
            <Link href="/login" className="hover:text-textPrimary">
              Sign in
            </Link>
            <Link href="/register" className="hover:text-textPrimary">
              Get Started
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
