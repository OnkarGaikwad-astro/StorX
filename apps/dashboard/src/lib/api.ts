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

  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  const json = (await res.json()) as ApiEnvelope<T>;
  if (res.status === 401 && typeof window !== "undefined") {
    const p = window.location.pathname;
    if (p !== "/login" && p !== "/register") {
      setAuthToken(null);
      window.location.href = "/login";
    }
  }
  if (!res.ok || json.error) {
    throw new Error(json.error?.message || `Request failed (${res.status})`);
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
