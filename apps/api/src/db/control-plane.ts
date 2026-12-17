import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

export interface ControlPlaneDb {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number }>;
  exec(sql: string): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

const MIGRATIONS_SQL = `
CREATE TABLE IF NOT EXISTS developers (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE developers ADD COLUMN IF NOT EXISTS avatar_url TEXT;

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY,
  developer_id UUID NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS google_connections (
  id UUID PRIMARY KEY,
  developer_id UUID NOT NULL UNIQUE REFERENCES developers(id) ON DELETE CASCADE,
  google_account_id TEXT,
  google_email TEXT NOT NULL,
  google_name TEXT,
  google_avatar_url TEXT,
  encrypted_refresh_token TEXT NOT NULL,
  scope TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'connected',
  root_folder_id TEXT,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE google_connections ADD COLUMN IF NOT EXISTS google_account_id TEXT;
ALTER TABLE google_connections ADD COLUMN IF NOT EXISTS google_name TEXT;
ALTER TABLE google_connections ADD COLUMN IF NOT EXISTS google_avatar_url TEXT;
ALTER TABLE google_connections ADD COLUMN IF NOT EXISTS root_folder_id TEXT;

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  developer_id UUID NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'development',
  storage_mode TEXT NOT NULL DEFAULT 'local_sandbox',
  status TEXT NOT NULL DEFAULT 'active',
  drive_folder_ids JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS api_keys (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  developer_id UUID NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL,
  operation TEXT NOT NULL,
  resource TEXT NOT NULL,
  status TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_developer ON sessions(developer_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_projects_developer ON projects(developer_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_project ON api_keys(project_id);
CREATE INDEX IF NOT EXISTS idx_activity_project ON activity_logs(project_id, created_at DESC);
`;

export async function createControlPlaneDb(databaseUrl: string): Promise<ControlPlaneDb> {
  if (databaseUrl.startsWith("pglite://")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const rawPath = databaseUrl.slice("pglite://".length);
    let db: InstanceType<typeof PGlite>;
    if (rawPath === "memory" || rawPath === ":memory:") {
      db = new PGlite();
    } else {
      const baseDir = process.env.VERCEL ? "/tmp" : process.cwd();
      const resolved = path.isAbsolute(rawPath)
        ? rawPath
        : path.resolve(baseDir, rawPath);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      db = new PGlite(resolved);
    }
    await db.exec(MIGRATIONS_SQL);
    return {
      async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
        const res = await db.query<T>(sql, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
      async exec(sql: string) {
        await db.exec(sql);
      },
      async ping() {
        await db.query("SELECT 1");
        return true;
      },
      async close() {
        await db.close();
      },
    };
  }

  const useSsl =
    databaseUrl.includes("supabase.") ||
    databaseUrl.includes("sslmode=require") ||
    databaseUrl.includes("neon.tech");
  const pool = new Pool({
    connectionString: databaseUrl,
    max: process.env.VERCEL ? 1 : 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  const check = await pool.query<{ tbl: string | null }>(
    `SELECT to_regclass('public.developers') AS tbl`
  );
  if (!check.rows[0]?.tbl) {
    await pool.query(MIGRATIONS_SQL);
  }
  return {
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
      const res = await pool.query(sql, params);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    async ping() {
      await pool.query("SELECT 1");
      return true;
    },
    async close() {
      await pool.end();
    },
  };
}
