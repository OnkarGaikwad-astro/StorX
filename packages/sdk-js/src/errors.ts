/**
 * Standardized error structure returned by StorX SDK operations.
 */
export interface StorXErrorObject {
  message: string;
  code: string;
  status: number;
  details?: unknown;
}

/**
 * Base error class thrown or wrapped by the StorX SDK.
 */
export class StorXSdkError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(
    message: string,
    code = "INTERNAL_ERROR",
    status = 500,
    details?: unknown
  ) {
    super(message);
    this.name = "StorXSdkError";
    this.code = code;
    this.status = status;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  public toJSON(): StorXErrorObject {
    return {
      message: this.message,
      code: this.code,
      status: this.status,
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

/**
 * Raised when createClient() receives invalid configuration.
 */
export class StorXConfigError extends StorXSdkError {
  constructor(message: string, details?: unknown) {
    super(message, "INVALID_CONFIG", 400, details);
    this.name = "StorXConfigError";
  }
}

/**
 * Raised when a network or transport-level failure occurs before a response is received.
 */
export class StorXNetworkError extends StorXSdkError {
  constructor(message: string, details?: unknown) {
    super(message, "NETWORK_ERROR", 0, details);
    this.name = "StorXNetworkError";
  }
}

/**
 * Raised when a request exceeds its configured timeout or is aborted by the caller.
 */
export class StorXTimeoutError extends StorXSdkError {
  constructor(message = "Request timed out", code = "REQUEST_TIMEOUT") {
    super(message, code, 408);
    this.name = "StorXTimeoutError";
  }
}

/**
 * Normalizes any unknown thrown value or API error payload into a StorXErrorObject.
 */
export function normalizeError(
  err: unknown,
  fallbackStatus = 500
): StorXErrorObject {
  if (err instanceof StorXSdkError) {
    return err.toJSON();
  }

  if (err && typeof err === "object") {
    const record = err as Record<string, unknown>;
    if (typeof record.message === "string" && typeof record.code === "string") {
      return {
        message: record.message,
        code: record.code,
        status:
          typeof record.status === "number" ? record.status : fallbackStatus,
        ...(record.details !== undefined ? { details: record.details } : {}),
      };
    }
    if (record instanceof Error) {
      if (record.name === "AbortError") {
        return {
          message: record.message || "Request aborted",
          code: "REQUEST_ABORTED",
          status: 499,
        };
      }
      return {
        message: record.message,
        code: "NETWORK_ERROR",
        status: fallbackStatus === 500 ? 0 : fallbackStatus,
      };
    }
  }

  return {
    message: typeof err === "string" ? err : "Unknown error",
    code: "INTERNAL_ERROR",
    status: fallbackStatus,
  };
}
