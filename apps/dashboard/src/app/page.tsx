"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  Cpu,
  Database,
  FileCode2,
  HardDrive,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { CodeBlock, SpotlightCard } from "@/components/Shell";
import { useTheme } from "@/components/ThemeProvider";

const SDK_SNIPPET = `import { createClient } from "@storx/sdk";

const storx = createClient({
  url: "https://storx-api.vercel.app",
  key: "pk_live_your_public_key"
});

const { data, error } = await storx
  .from("users")
  .select("*")
  .eq("role", "developer")
  .limit(10);`;

const FLUTTER_SNIPPET = `import 'package:storx_flutter/storx_flutter.dart';

final storx = StorXClient(
  url: 'https://storx-api.vercel.app',
  key: 'pk_live_your_public_key',
);

final res = await storx
    .from('users')
    .select()
    .eq('role', 'developer')
    .limit(10)
    .execute();`;

const DRIVE_TREE = `Google Drive/StorX/projects/project_<id>/
├── database/
│   ├── catalog.json
│   ├── journal/wal_<txId>.json
│   └── tables/users/{schema.json, manifest.json, pages/, indexes/}
├── storage/{index.json, <bucket>/...}
└── system/{config.json, metadata.json}`;

const FAQS = [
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
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [heroTab, setHeroTab] = useState<"ts" | "flutter" | "drive">("ts");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handleCursorAura = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--cx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--cy", `${e.clientY - rect.top}px`);
  };

  return (
    <div className="min-h-screen bg-bg text-textPrimary overflow-x-hidden">
      {/* Liquid Glass Sticky Header */}
      <header className="border-b border-border bg-sidebar/80 backdrop-blur-xl sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 group">
            <img
              src="/logo.svg"
              alt="StorX"
              className="w-8 h-8 rounded-lg shadow-sm group-hover:scale-105 transition-transform"
            />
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
              className="p-2 rounded-full border border-border bg-surface hover:border-accent text-textSecondary hover:text-textPrimary transition-all"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              href="/login"
              className="px-3.5 py-1.5 rounded-full text-xs font-medium text-textSecondary hover:text-textPrimary transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="px-4 py-1.5 rounded-full bg-accent text-white dark:text-black text-xs font-semibold hover:opacity-90 transition-all shadow-sm"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* Cursor-Interactive Hero */}
      <section
        onMouseMove={handleCursorAura}
        className="relative overflow-hidden border-b border-border/60"
        style={{
          backgroundImage:
            "radial-gradient(520px circle at var(--cx, 50%) var(--cy, 35%), var(--accent-soft), transparent 65%)",
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-16 pb-20 relative">
          <div className="absolute -left-16 top-6 w-64 h-64 bg-[var(--accent-soft)] liquid-orb" />
          <div className="absolute right-8 bottom-0 w-72 h-72 bg-[var(--secondary-soft)] liquid-orb-delayed" />

          <div className="relative z-10 grid lg:grid-cols-[1.1fr_0.9fr] gap-10 items-center">
            <div className="animate-fade-up">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-border bg-surface/90 backdrop-blur-md text-xs text-textSecondary mb-6 animate-float shadow-sm">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
                </span>
                Google Drive-Powered Backend-as-a-Service
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08]">
                <span className="text-textPrimary">Your Drive. </span>
                <span className="text-textPrimary">Your Data. </span>
                <span className="animate-gradient-text">Your Backend.</span>
              </h1>

              <p className="mt-5 text-base sm:text-lg text-textSecondary leading-relaxed max-w-xl">
                Build your application backend using the storage you already own. Connect Google
                Drive, manage structured tables and buckets, and query via REST,{" "}
                <code className="font-mono text-textPrimary">@storx/sdk</code>, or{" "}
                <code className="font-mono text-textPrimary">storx_flutter</code>.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/register"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-accent text-white dark:text-black text-sm font-semibold hover:opacity-95 shadow-md"
                >
                  Start Building Free <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/docs"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full border border-border bg-surface/90 backdrop-blur-md text-textPrimary text-sm font-medium hover:border-accent hover:bg-elevated"
                >
                  Explore SDK Docs
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-5 text-xs text-textSecondary">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-success" /> AES-256-GCM OAuth Tokens
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-accent" /> L1 LRU + Redis L2 Cache
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-accent" /> WAL Crash Recovery
                </span>
              </div>
            </div>

            {/* Interactive 3D-Tilt Hero Preview Card */}
            <SpotlightCard tilt className="p-4 sm:p-5 animate-fade-up stagger-2 shadow-2xl">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-border">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-danger/70" />
                  <span className="w-2.5 h-2.5 rounded-full bg-warning/70" />
                  <span className="w-2.5 h-2.5 rounded-full bg-success/70" />
                </div>
                <div className="flex items-center p-0.5 rounded-full bg-elevated/70 border border-border text-[11px] font-medium">
                  {(
                    [
                      { id: "ts", label: "@storx/sdk" },
                      { id: "flutter", label: "Flutter" },
                      { id: "drive", label: "Drive Tree" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setHeroTab(t.id)}
                      className={`px-3 py-1 rounded-full transition-all ${
                        heroTab === t.id
                          ? "bg-surface text-textPrimary shadow-sm font-semibold"
                          : "text-textSecondary hover:text-textPrimary"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div key={heroTab} className="animate-liquid-page">
                {heroTab === "ts" && <CodeBlock code={SDK_SNIPPET} language="typescript" />}
                {heroTab === "flutter" && <CodeBlock code={FLUTTER_SNIPPET} language="dart" />}
                {heroTab === "drive" && <CodeBlock code={DRIVE_TREE} language="drive" />}
              </div>
            </SpotlightCard>
          </div>
        </div>
      </section>

      {/* How StorX Works */}
      <section id="how-it-works" className="bg-sidebar/40 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="animate-fade-up">
            <h2 className="text-2xl font-semibold tracking-tight">How StorX Works</h2>
            <p className="text-sm text-textSecondary mt-1">
              A real two-plane architecture: Control Plane metadata in PostgreSQL, application data in
              your connected Google Drive.
            </p>
          </div>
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
            ].map((item, idx) => (
              <SpotlightCard
                key={item.step}
                tilt
                className={`p-5 animate-fade-up stagger-${idx + 1}`}
              >
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] font-mono text-xs font-semibold text-accent">
                  Step {item.step}
                </span>
                <h3 className="text-base font-semibold mt-3">{item.title}</h3>
                <p className="text-xs text-textSecondary mt-2 leading-relaxed">{item.desc}</p>
              </SpotlightCard>
            ))}
          </div>
        </div>
      </section>

      {/* Features & SDK */}
      <section id="features" className="py-16 max-w-6xl mx-auto px-4 sm:px-6 border-t border-border/60">
        <div className="grid lg:grid-cols-2 gap-10 items-start">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">
              Built for Data Ownership &amp; Integrity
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
                  desc: "Public & private buckets, MIME/size validation, constant public URLs, and HMAC signed URLs.",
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
              ].map((f, idx) => {
                const Icon = f.icon;
                return (
                  <SpotlightCard
                    key={f.title}
                    tilt
                    className={`p-4 animate-fade-up stagger-${idx + 1}`}
                  >
                    <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-accent flex items-center justify-center mb-2.5">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-semibold">{f.title}</h3>
                    <p className="text-xs text-textSecondary mt-1 leading-relaxed">{f.desc}</p>
                  </SpotlightCard>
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
            <SpotlightCard className="p-4 font-mono text-xs text-textSecondary leading-relaxed">
              <div className="text-textPrimary font-semibold mb-1.5">
                Drive Folder Layout (Visible in your Google Drive)
              </div>
              <pre className="overflow-x-auto">{DRIVE_TREE}</pre>
            </SpotlightCard>
          </div>
        </div>
      </section>

      {/* Architecture & Security */}
      <section id="architecture" className="border-t border-border bg-sidebar/40 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center gap-2 text-accent text-xs font-mono uppercase">
            <Lock className="w-3.5 h-3.5" /> Security &amp; Architecture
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

      {/* Interactive FAQ Accordion */}
      <section id="faq" className="py-16 max-w-6xl mx-auto px-4 sm:px-6">
        <h2 className="text-2xl font-semibold tracking-tight mb-6">Frequently Asked Questions</h2>
        <div className="grid md:grid-cols-2 gap-4">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <SpotlightCard key={item.q} className="p-0 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full p-5 text-left flex items-center justify-between gap-3"
                >
                  <h3 className="text-sm font-semibold text-textPrimary">{item.q}</h3>
                  <ChevronDown
                    className={`w-4 h-4 text-accent shrink-0 transition-transform duration-300 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 text-xs text-textSecondary leading-relaxed animate-fade-up">
                    {item.a}
                  </div>
                )}
              </SpotlightCard>
            );
          })}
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
