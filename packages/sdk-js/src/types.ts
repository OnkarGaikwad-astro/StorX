import type { StorXErrorObject } from "./errors.js";

/**
 * Generic table definition matching Supabase-style Database interfaces.
 */
export interface GenericTable<
  Row extends Record<string, unknown> = Record<string, unknown>,
  Insert extends Record<string, unknown> = Partial<Row>,
  Update extends Record<string, unknown> = Partial<Row>,
> {
  Row: Row;
  Insert: Insert;
  Update: Update;
}

export interface GenericSchema {
  Tables: Record<string, GenericTable>;
}

/**
 * Default untyped Database fallback when no generic is supplied to createClient().
 */
export interface DefaultDatabase {
  public: {
    Tables: Record<
      string,
      GenericTable<
        Record<string, unknown>,
        Record<string, unknown>,
        Record<string, unknown>
      >
    >;
  };
}

export type PublicSchema<DB> = DB extends { public: infer P extends GenericSchema }
  ? P
  : DB extends GenericSchema
    ? DB
    : DefaultDatabase["public"];

export type TableName<DB> = keyof PublicSchema<DB>["Tables"] & string;

export type RowType<DB, T extends TableName<DB>> =
  PublicSchema<DB>["Tables"][T] extends GenericTable<infer R, any, any>
    ? R
    : Record<string, unknown>;

export type InsertType<DB, T extends TableName<DB>> =
  PublicSchema<DB>["Tables"][T] extends GenericTable<any, infer I, any>
    ? I
    : Record<string, unknown>;

export type UpdateType<DB, T extends TableName<DB>> =
  PublicSchema<DB>["Tables"][T] extends GenericTable<any, any, infer U>
    ? U
    : Record<string, unknown>;

/**
 * Retry configuration for safe idempotent requests.
 */
export interface RetryOptions {
  /** Maximum number of retry attempts after the initial request (default: 2). */
  maxRetries?: number;
  /** Initial backoff delay in milliseconds (default: 200). */
  baseDelayMs?: number;
  /** Maximum backoff delay in milliseconds (default: 3000). */
  maxDelayMs?: number;
}

/**
 * Configuration options for createClient() and StorXClient.
 */
export interface StorXClientOptions {
  /** Base URL of the StorX API (e.g. "https://storx-api.vercel.app"). */
  url: string;
  /** Project public (pk_live_...) or secret (sk_live_...) API key. */
  key: string;
  /** Optional explicit project ID if not inferred from API key. */
  projectId?: string;
  /** Additional default headers sent on every request. */
  headers?: Record<string, string>;
  /** Request timeout in milliseconds (default: 30000). */
  timeoutMs?: number;
  /** Custom fetch implementation (useful for testing or older runtimes). */
  fetch?: typeof fetch;
  /** Enable secret-redacted debug logging to console.debug (default: false). */
  debug?: boolean;
  /** Retry configuration for idempotent requests (set false to disable). */
  retry?: RetryOptions | false;
}

/**
 * Standard response envelope returned by all StorX SDK methods.
 */
export type StorXResult<T> =
  | { data: T; error: null; count?: number }
  | { data: null; error: StorXErrorObject; count?: number };

export type FilterOperator =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "like"
  | "ilike"
  | "in"
  | "is_null"
  | "is_not_null";

export interface FilterCondition {
  column: string;
  op: FilterOperator;
  value?: unknown;
}

export interface OrderByClause {
  column: string;
  direction: "asc" | "desc";
}

export interface StorageBucket {
  name: string;
  public: boolean;
  driveFolderId?: string;
  createdAt?: string;
}

export interface StorageFileEntry {
  id: string;
  name: string;
  path: string;
  bucket: string;
  size: number;
  mimeType: string;
  driveFileId: string;
  createdAt: string;
  updatedAt?: string;
}

export interface UploadOptions {
  contentType?: string;
  /** Optional AbortSignal to cancel the upload. */
  signal?: AbortSignal;
  /** Optional progress callback (loaded, total). */
  onProgress?: (progress: { loaded: number; total: number; percent: number }) => void;
}

export interface SignedUrlResult {
  signedUrl: string;
  expiresAt: string;
}
