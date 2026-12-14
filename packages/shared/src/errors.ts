export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "INVALID_CREDENTIALS"
  | "EMAIL_ALREADY_EXISTS"
  | "PROJECT_NOT_FOUND"
  | "WORKSPACE_NOT_FOUND"
  | "TABLE_NOT_FOUND"
  | "TABLE_ALREADY_EXISTS"
  | "COLUMN_NOT_FOUND"
  | "COLUMN_ALREADY_EXISTS"
  | "UNIQUE_VIOLATION"
  | "SCHEMA_VIOLATION"
  | "BUCKET_NOT_FOUND"
  | "BUCKET_ALREADY_EXISTS"
  | "FILE_NOT_FOUND"
  | "DRIVE_NOT_CONNECTED"
  | "DRIVE_AUTH_REVOKED"
  | "DRIVE_RATE_LIMITED"
  | "DRIVE_QUOTA_EXCEEDED"
  | "DRIVE_ERROR"
  | "WRITE_LEASE_TIMEOUT"
  | "TRANSACTION_CONFLICT"
  | "API_KEY_INVALID"
  | "API_KEY_REVOKED";

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

export interface ApiResponse<T> {
  data: T | null;
  error: ApiErrorBody | null;
}

export class StorXError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(code: ErrorCode, message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = "StorXError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function ok<T>(data: T): ApiResponse<T> {
  return { data, error: null };
}

export function fail(code: ErrorCode, message: string, details?: unknown): ApiResponse<never> {
  return { data: null, error: { code, message, ...(details !== undefined ? { details } : {}) } };
}
