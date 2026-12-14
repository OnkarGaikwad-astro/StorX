"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CodeBlock } from "@/components/Shell";
import { API_URL } from "@/lib/api";

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-bg text-textPrimary">
      <header className="border-b border-border bg-sidebar/80 backdrop-blur px-6 h-14 flex items-center justify-between">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-xs text-textSecondary hover:text-textPrimary"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Console
        </Link>
        <span className="text-xs font-mono text-textSecondary">StorX Documentation</span>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-10 space-y-10">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">StorX Developer Documentation</h1>
          <p className="text-sm text-textSecondary mt-2">
            Connect Google Drive, create structured tables, and query your backend via REST or{" "}
            <code className="font-mono">@storx/sdk</code>.
          </p>
        </div>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">1. Install the SDK</h2>
          <CodeBlock code="npm install @storx/sdk" language="bash" />
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">2. Initialize Client</h2>
          <CodeBlock
            code={`import { createClient } from "@storx/sdk";

const storx = createClient({
  url: "${API_URL}",
  key: "pk_live_your_public_key"
});`}
            language="typescript"
          />
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">3. Database CRUD</h2>
          <CodeBlock
            code={`// Insert
await storx.from("users").insert({
  name: "Alex",
  email: "alex@example.com",
  age: 20
});

// Select with filter & limit
const { data, error } = await storx
  .from("users")
  .select("*")
  .eq("age", 20)
  .limit(10);

// Update
await storx.from("users").update({ age: 21 }).eq("email", "alex@example.com");

// Delete
await storx.from("users").delete().eq("email", "alex@example.com");`}
            language="typescript"
          />
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">4. Object Storage</h2>
          <CodeBlock
            code={`const { data, error } = await storx.storage
  .from("avatars")
  .upload("profile.png", fileBuffer, { contentType: "image/png" });

const files = await storx.storage.from("avatars").list();`}
            language="typescript"
          />
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">5. OpenAPI Specification</h2>
          <p className="text-xs text-textSecondary">
            Full OpenAPI 3.0 JSON is available at{" "}
            <a
              href={`${API_URL}/api/v1/openapi.json`}
              target="_blank"
              rel="noreferrer"
              className="text-accent font-mono hover:underline"
            >
              {API_URL}/api/v1/openapi.json
            </a>
          </p>
        </section>
      </main>
    </div>
  );
}
