export const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ||
  (process.env.NODE_ENV === "production"
    ? "https://storx-api.vercel.app"
    : "http://localhost:4000");

const TOKEN_KEY = "storx_dev_token";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export interface ApiEnvelope<T> {
  data: T | null;
  error: { code: string; message: string; details?: unknown } | null;
}

const memCache = new Map<string, { data: unknown; ts: number }>();

export function getCached<T>(path: string, maxAgeMs = 30 * 60 * 1000): T | null {
  const mem = memCache.get(path);
  if (mem && Date.now() - mem.ts < maxAgeMs) {
    return mem.data as T;
  }
  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`storx_cache:${path}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { data: T; ts: number };
        if (Date.now() - parsed.ts < maxAgeMs) {
          memCache.set(path, parsed);
          return parsed.data;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return null;
}

export function setCached<T>(path: string, data: T): void {
  const entry = { data, ts: Date.now() };
  memCache.set(path, entry);
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(`storx_cache:${path}`, JSON.stringify(entry));
    } catch {
      // Ignore quota errors
    }
  }
}

export function invalidateApiCache(prefix?: string): void {
  for (const k of memCache.keys()) {
    if (!prefix || k.startsWith(prefix)) memCache.delete(k);
  }
  if (typeof window !== "undefined") {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k?.startsWith("storx_cache:") && (!prefix || k.slice("storx_cache:".length).startsWith(prefix))) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch {
      // Ignore storage errors
    }
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const method = (init.method ?? "GET").toUpperCase();
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  const rawText = await res.text();
  let json: ApiEnvelope<T> | null = null;
  if (rawText) {
    try {
      json = JSON.parse(rawText) as ApiEnvelope<T>;
    } catch {
      json = null;
    }
  }

  if (res.status === 401 && typeof window !== "undefined") {
    const p = window.location.pathname;
    if (p !== "/login" && p !== "/register") {
      setAuthToken(null);
      invalidateApiCache();
      window.location.href = "/login";
    }
  }
  if (!res.ok || json?.error) {
    throw new Error(json?.error?.message || `Request failed (${res.status})`);
  }
  if (!json) {
    return undefined as T;
  }
  if (method === "GET") {
    setCached(path, json.data as T);
  } else {
    // Invalidate cached GETs for the same project/resource (and projects list if project mutated)
    const projectMatch = path.match(/^(\/api\/v1\/projects\/[^/]+)/);
    if (projectMatch) {
      invalidateApiCache(projectMatch[1]);
      if (path === projectMatch[1]) {
        memCache.delete("/api/v1/projects");
        if (typeof window !== "undefined") {
          try {
            sessionStorage.removeItem("storx_cache:/api/v1/projects");
          } catch {
            // ignore
          }
        }
      }
    } else {
      invalidateApiCache();
    }
  }
  return json.data as T;
}

export interface DeveloperProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  googleAvatarUrl?: string | null;
  googleEmail?: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  created_at: string;
}

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  environment: "development" | "staging" | "production";
  storageMode: "google_drive" | "local_sandbox";
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface ColumnDef {
  name: string;
  type: "string" | "integer" | "float" | "boolean" | "text" | "timestamp" | "date" | "json" | "uuid";
  nullable: boolean;
  unique?: boolean;
  defaultValue?: unknown;
}

export interface TableInfo {
  schema: {
    name: string;
    version: number;
    primaryKey: string;
    columns: ColumnDef[];
    createdAt: string;
    updatedAt: string;
  };
  manifest: {
    table: string;
    schemaVersion: number;
    currentVersion: number;
    totalRecords: number;
    pages: Array<{ pageId: string; driveFileId: string; version: number; recordCount: number; byteSize: number }>;
    updatedAt: string;
  };
}

export interface StorageBucket {
  name: string;
  public: boolean;
  folderId: string;
  createdAt: string;
}

export interface StorageFile {
  id: string;
  bucket: string;
  path: string;
  name: string;
  driveFileId: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApiKeyInfo {
  id: string;
  projectId: string;
  name: string;
  type: "public" | "secret";
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface GoogleStatus {
  oauthConfigured: boolean;
  connected: boolean;
  status: string;
  googleEmail: string | null;
  googleName?: string | null;
  googleAvatarUrl?: string | null;
  scope: string | null;
  rootFolderId?: string | null;
  lastVerifiedAt: string | null;
  activeStorageMode: "google_drive" | "local_sandbox";
}
