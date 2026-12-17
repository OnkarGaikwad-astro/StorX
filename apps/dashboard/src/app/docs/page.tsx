"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Code2, Database, HardDrive, ShieldAlert, Smartphone } from "lucide-react";
import { CodeBlock } from "@/components/Shell";
import { API_URL } from "@/lib/api";

type TabId =
  | "quickstart"
  | "typescript"
  | "database"
  | "storage"
  | "errors"
  | "flutter"
  | "api";

const TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "quickstart", label: "Quick Start", icon: Code2 },
  { id: "typescript", label: "TypeScript", icon: BookOpen },
  { id: "database", label: "Database & Filters", icon: Database },
  { id: "storage", label: "Storage", icon: HardDrive },
  { id: "errors", label: "Error Handling", icon: ShieldAlert },
  { id: "flutter", label: "Flutter / Dart", icon: Smartphone },
  { id: "api", label: "REST & OpenAPI", icon: Code2 },
];

export default function DocsPage() {
  const [activeTab, setActiveTab] = useState<TabId>("quickstart");

  return (
    <div className="min-h-screen bg-bg text-textPrimary">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link href="/" className="flex items-center gap-2">
            <img src="/logo.svg" alt="StorX" className="w-6 h-6 rounded-md" />
            <span className="font-semibold text-sm tracking-tight">StorX</span>
          </Link>
          <span className="text-border">|</span>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-textSecondary hover:text-textPrimary transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Console
          </Link>
        </div>
        <div className="flex items-center gap-3">
          <a
            href={`${API_URL}/api/v1/openapi.json`}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-mono text-textSecondary hover:text-textPrimary underline underline-offset-4"
          >
            OpenAPI 3.0 Spec
          </a>
          <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-bg border border-border text-textSecondary">
            @storx/sdk v0.1.0
          </span>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-8">
        <aside className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-textSecondary px-3 pb-2">
            SDK &amp; API Reference
          </p>
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors text-left ${
                  isActive
                    ? "bg-surface text-textPrimary border border-border shadow-sm"
                    : "text-textSecondary hover:text-textPrimary hover:bg-surface/60"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </aside>

        <main className="space-y-8 min-w-0">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">StorX SDK Documentation</h1>
            <p className="text-sm text-textSecondary mt-2">
              Integrate StorX&apos;s Google Drive-powered database and storage into Browser, React, Next.js,
              Node.js, and Flutter apps using <code className="font-mono">@storx/sdk</code> and{" "}
              <code className="font-mono">storx_flutter</code>.
            </p>
          </div>

          {activeTab === "quickstart" && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-border bg-surface p-6 space-y-3">
                <h2 className="text-lg font-semibold">1. Installation</h2>
                <p className="text-xs text-textSecondary">
                  Install <code className="font-mono">@storx/sdk</code> (v0.1.0). In this monorepo, link locally via{" "}
                  <code className="font-mono">workspace:*</code> or <code className="font-mono">pnpm link</code> prior to npm publication.
                </p>
                <CodeBlock code={`npm install @storx/sdk\n# or\npnpm add @storx/sdk`} language="bash" />
              </section>

              <section className="rounded-2xl border border-border bg-surface p-6 space-y-3">
                <h2 className="text-lg font-semibold">2. Initialize Client (Browser &amp; Node.js)</h2>
                <p className="text-xs text-textSecondary">
                  Works identically in React, Next.js, Vite, and Node.js 18+. Pass{" "}
                  <code className="font-mono">projectId</code> if you call{" "}
                  <code className="font-mono">getPublicUrl()</code>.
                </p>
                <CodeBlock
                  code={`import { createClient } from "@storx/sdk";

const storx = createClient({
  url: "${API_URL}",
  key: "pk_live_your_public_key",
  projectId: "your-project-id",
  timeoutMs: 15000,
  headers: { "x-app-version": "1.0.0" },
  retry: { maxRetries: 2, baseDelayMs: 200 },
  debug: false,
});

const { data, error } = await storx
  .from("users")
  .select("*")
  .eq("age", 20);`}
                  language="typescript"
                />
              </section>
            </div>
          )}

          {activeTab === "typescript" && (
            <section className="rounded-2xl border border-border bg-surface p-6 space-y-3">
              <h2 className="text-lg font-semibold">Strongly Typed Tables</h2>
              <p className="text-xs text-textSecondary">
                Pass your <code className="font-mono">Database</code> interface to{" "}
                <code className="font-mono">createClient&lt;Database&gt;()</code> for full table autocomplete and
                strict Row / Insert / Update typing.
              </p>
              <CodeBlock
                code={`import { createClient } from "@storx/sdk";

interface Database {
  public: {
    Tables: {
      users: {
        Row: { id: string; name: string; age: number };
        Insert: { id?: string; name: string; age: number };
        Update: { name?: string; age?: number };
      };
    };
  };
}

const storx = createClient<Database>({
  url: "${API_URL}",
  key: "pk_live_your_public_key",
});

// Insert is type-checked against Insert; data is typed as Row[]
const { data: inserted } = await storx
  .from("users")
  .insert({ name: "Alex", age: 21 });

// Single row query returns Row | null error
const { data: user } = await storx
  .from("users")
  .select("*")
  .eq("name", "Alex")
  .single();`}
                language="typescript"
              />
            </section>
          )}

          {activeTab === "database" && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-border bg-surface p-6 space-y-3">
                <h2 className="text-lg font-semibold">CRUD Operations</h2>
                <CodeBlock
                  code={`// Insert one or many
await storx.from("users").insert({ name: "Alex", age: 20 });
await storx.from("users").insert([{ name: "Sam", age: 22 }, { name: "Lee", age: 25 }]);

// Update with filter
await storx.from("users").update({ age: 21 }).eq("name", "Alex");

// Delete with filter
await storx.from("users").delete().eq("name", "Alex");`}
                  language="typescript"
                />
              </section>

              <section className="rounded-2xl border border-border bg-surface p-6 space-y-3">
                <h2 className="text-lg font-semibold">Filters, Sorting &amp; Pagination</h2>
                <CodeBlock
                  code={`const { data, count, error } = await storx
  .from("users")
  .select("id, name, age")
  .gte("age", 18)
  .lt("age", 65)
  .ilike("name", "%al%")
  .in("role", ["admin", "member"])
  .is("deleted_at", null)
  .order("age", { ascending: false })
  .range(0, 19); // offset 0, limit 20

// Single-row helpers
const { data: one } = await storx.from("users").select("*").eq("id", "u_1").single();
const { data: maybe } = await storx.from("users").select("*").eq("id", "u_2").maybeSingle();`}
                  language="typescript"
                />
              </section>
            </div>
          )}

          {activeTab === "storage" && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-border bg-surface p-6 space-y-3">
                <h2 className="text-lg font-semibold">Browser &amp; Node.js File Storage</h2>
                <CodeBlock
                  code={`// Browser (File / Blob) or Node.js (Buffer / Uint8Array / string)
const { data: uploaded, error } = await storx.storage
  .from("avatars")
  .upload("profile.png", fileOrBuffer, {
    contentType: "image/png",
    onProgress: ({ percent }) => console.log(\`Upload: \${percent}%\`),
  });

// List files & fetch metadata
const { data: files } = await storx.storage.from("avatars").list();
const { data: meta } = await storx.storage.from("avatars").getMetadata(uploaded!.id);

// Public URL (requires projectId in createClient or getPublicUrl)
const publicUrl = storx.storage.from("avatars").getPublicUrl(uploaded!.id);

// Time-limited Signed URL
const { data: signed } = await storx.storage
  .from("avatars")
  .createSignedUrl(uploaded!.id, 3600);

// Download binary ArrayBuffer
const { data: bytes } = await storx.storage.from("avatars").download(uploaded!.id);

// Remove file(s)
await storx.storage.from("avatars").remove(uploaded!.id);`}
                  language="typescript"
                />
              </section>
            </div>
          )}

          {activeTab === "errors" && (
            <section className="rounded-2xl border border-border bg-surface p-6 space-y-3">
              <h2 className="text-lg font-semibold">Consistent Error Envelope</h2>
              <p className="text-xs text-textSecondary">
                Every query and storage call returns <code className="font-mono">{`{ data, error }`}</code>.
                Check <code className="font-mono">error</code> before reading <code className="font-mono">data</code>.
              </p>
              <CodeBlock
                code={`const { data, error } = await storx
  .from("users")
  .select("*")
  .eq("id", "non-existent")
  .single();

if (error) {
  // { message: "Record not found", code: "RECORD_NOT_FOUND", status: 404 }
  console.error(error.code, error.status, error.message);
}

// Common error codes:
// - UNAUTHORIZED (401): Invalid or revoked API key
// - FORBIDDEN (403): Insufficient key scope (e.g. pk_live cannot run DDL)
// - TABLE_NOT_FOUND / NOT_FOUND (404)
// - RECORD_NOT_FOUND (404) / MULTIPLE_ROWS (406)
// - VALIDATION_ERROR (400/422)
// - RATE_LIMITED (429)
// - REQUEST_TIMEOUT (408) / NETWORK_ERROR (0)`}
                language="typescript"
              />
            </section>
          )}

          {activeTab === "flutter" && (
            <section className="rounded-2xl border border-border bg-surface p-6 space-y-3">
              <h2 className="text-lg font-semibold">Flutter &amp; Dart SDK (storx_flutter)</h2>
              <p className="text-xs text-textSecondary">
                Located at <code className="font-mono">packages/storx_flutter</code> in the repository.
              </p>
              <CodeBlock
                code={`# pubspec.yaml
dependencies:
  storx_flutter: ^0.1.0`}
                language="yaml"
              />
              <CodeBlock
                code={`import 'dart:convert';
import 'dart:typed_data';
import 'package:storx_flutter/storx_flutter.dart';

final storx = StorXClient(
  url: '${API_URL}',
  key: 'pk_live_your_public_key',
  projectId: 'your-project-id',
);

final result = await storx
    .from('users')
    .select()
    .eq('age', 20)
    .order('name', ascending: true)
    .limit(10)
    .execute();

if (result.hasError) {
  print(result.error);
} else {
  print(result.data);
}

final fileRes = await storx.storage.from('avatars').uploadBytes(
  'hello.txt',
  Uint8List.fromList(utf8.encode('Hello StorX')),
  contentType: 'text/plain',
);`}
                language="dart"
              />
            </section>
          )}

          {activeTab === "api" && (
            <section className="rounded-2xl border border-border bg-surface p-6 space-y-3">
              <h2 className="text-lg font-semibold">Backend REST Endpoints &amp; OpenAPI</h2>
              <p className="text-xs text-textSecondary">
                All SDK requests target the live Fastify REST API with <code className="font-mono">x-api-key</code>{" "}
                authentication. Inspect the full OpenAPI 3.0 schema at{" "}
                <code className="font-mono">{API_URL}/api/v1/openapi.json</code>.
              </p>
              <CodeBlock
                code={`POST ${API_URL}/api/v1/sdk/database/query
GET  ${API_URL}/api/v1/sdk/storage/buckets
POST ${API_URL}/api/v1/sdk/storage/buckets
POST ${API_URL}/api/v1/sdk/storage/buckets/:bucket/upload
GET  ${API_URL}/api/v1/sdk/storage/buckets/:bucket/files
GET  ${API_URL}/api/v1/sdk/storage/buckets/:bucket/files/:fileId
GET  ${API_URL}/api/v1/sdk/storage/buckets/:bucket/files/:fileId/download
POST ${API_URL}/api/v1/sdk/storage/buckets/:bucket/files/:fileId/sign
DELETE ${API_URL}/api/v1/sdk/storage/buckets/:bucket/files/:fileId
GET  ${API_URL}/api/v1/storage/public/:projectId/:bucket/:fileId`}
                language="bash"
              />
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
