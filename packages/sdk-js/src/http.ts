import { z } from "zod";
import {
  StorXConfigError,
  StorXNetworkError,
  StorXSdkError,
  StorXTimeoutError,
  normalizeError,
} from "./errors.js";
import type { RetryOptions, StorXClientOptions, StorXResult } from "./types.js";

const clientOptionsSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, "StorX url is required")
    .refine(
      (val) => {
        try {
          const parsed = new URL(val);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "StorX url must be a valid http:// or https:// URL" }
    ),
  key: z.string().trim().min(1, "StorX API key is required"),
  projectId: z.string().trim().min(1).optional(),
  headers: z.record(z.string()).optional(),
  timeoutMs: z.number().int().positive().max(300_000).optional(),
  debug: z.boolean().optional(),
});

const RETRYABLE_STATUS_CODES = new Set([408, 429, 502, 503, 504]);
const SENSITIVE_HEADER_KEYS = new Set(["x-api-key", "authorization", "cookie"]);

export interface HttpRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";
  body?: BodyInit | Record<string, unknown> | unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** True for GET/HEAD or POST requests carrying an idempotencyKey. */
  idempotent?: boolean;
}

export class StorXHttpClient {
  public readonly baseUrl: string;
  private readonly apiKey: string;
  public readonly projectId?: string;
  private readonly defaultHeaders: Record<string, string>;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly debug: boolean;
  private readonly retryConfig: Required<RetryOptions> | null;

  constructor(options: StorXClientOptions) {
    const parsed = clientOptionsSchema.safeParse(options);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      throw new StorXConfigError(
        firstIssue?.message ?? "Invalid StorX client configuration",
        parsed.error.flatten()
      );
    }

    const fetchFn = options.fetch ?? globalThis.fetch;
    if (typeof fetchFn !== "function") {
      throw new StorXConfigError(
        "No fetch implementation found. Provide options.fetch in environments without global fetch."
      );
    }

    this.baseUrl = parsed.data.url.replace(/\/+$/, "");
    this.apiKey = parsed.data.key;
    this.projectId = parsed.data.projectId;
    this.defaultHeaders = { ...(parsed.data.headers ?? {}) };
    this.timeoutMs = parsed.data.timeoutMs ?? 30_000;
    this.fetchImpl = fetchFn;
    this.debug = parsed.data.debug ?? false;

    if (options.retry === false) {
      this.retryConfig = null;
    } else {
      this.retryConfig = {
        maxRetries: options.retry?.maxRetries ?? 2,
        baseDelayMs: options.retry?.baseDelayMs ?? 200,
        maxDelayMs: options.retry?.maxDelayMs ?? 3000,
      };
    }
  }

  public buildUrl(path: string): string {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    return `${this.baseUrl}${normalizedPath}`;
  }

  public async requestJson<T>(
    path: string,
    opts: HttpRequestOptions = {}
  ): Promise<StorXResult<T>> {
    try {
      const response = await this.executeWithRetry(path, opts);
      const text = await response.text();
      let payload: Record<string, unknown> | null = null;
      if (text) {
        try {
          payload = JSON.parse(text) as Record<string, unknown>;
        } catch {
          payload = null;
        }
      }

      if (!response.ok) {
        const apiError = payload?.error as Record<string, unknown> | undefined;
        const message =
          (typeof apiError?.message === "string" && apiError.message) ||
          (typeof payload?.message === "string" && payload.message) ||
          `HTTP ${response.status} ${response.statusText || "Request failed"}`;
        const code =
          (typeof apiError?.code === "string" && apiError.code) ||
          this.mapStatusToCode(response.status);
        return {
          data: null,
          error: {
            message,
            code,
            status: response.status,
            ...(apiError?.details !== undefined
              ? { details: apiError.details }
              : {}),
          },
        };
      }

      if (payload && "data" in payload) {
        if (payload.error && typeof payload.error === "object") {
          return {
            data: null,
            error: normalizeError(payload.error, response.status),
          };
        }
        return { data: payload.data as T, error: null };
      }

      return { data: (payload as unknown as T) ?? (null as unknown as T), error: null };
    } catch (err) {
      return {
        data: null,
        error: normalizeError(err),
      };
    }
  }

  public async requestBinary(
    path: string,
    opts: HttpRequestOptions = {}
  ): Promise<StorXResult<ArrayBuffer>> {
    try {
      const response = await this.executeWithRetry(path, {
        ...opts,
        idempotent: opts.idempotent ?? true,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        let parsed: Record<string, unknown> | null = null;
        try {
          parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
        } catch {
          parsed = null;
        }
        const apiError = parsed?.error as Record<string, unknown> | undefined;
        return {
          data: null,
          error: {
            message:
              (typeof apiError?.message === "string" && apiError.message) ||
              `HTTP ${response.status} ${response.statusText || "Request failed"}`,
            code:
              (typeof apiError?.code === "string" && apiError.code) ||
              this.mapStatusToCode(response.status),
            status: response.status,
            ...(apiError?.details !== undefined
              ? { details: apiError.details }
              : {}),
          },
        };
      }

      const buffer = await response.arrayBuffer();
      return { data: buffer, error: null };
    } catch (err) {
      return {
        data: null,
        error: normalizeError(err),
      };
    }
  }

  private async executeWithRetry(
    path: string,
    opts: HttpRequestOptions
  ): Promise<Response> {
    const method = opts.method ?? "GET";
    const isIdempotent =
      opts.idempotent ?? (method === "GET" || method === "HEAD");
    const maxAttempts =
      isIdempotent && this.retryConfig ? this.retryConfig.maxRetries + 1 : 1;

    let lastError: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (opts.signal?.aborted) {
        throw new StorXSdkError("Request aborted", "REQUEST_ABORTED", 499);
      }

      try {
        const response = await this.executeSingle(path, method, opts);
        if (
          attempt < maxAttempts - 1 &&
          RETRYABLE_STATUS_CODES.has(response.status)
        ) {
          await this.sleepWithJitter(attempt, opts.signal);
          continue;
        }
        return response;
      } catch (err) {
        lastError = err;
        const isAbort =
          err instanceof StorXSdkError && err.code === "REQUEST_ABORTED";
        if (isAbort || attempt >= maxAttempts - 1) {
          throw err;
        }
        await this.sleepWithJitter(attempt, opts.signal);
      }
    }

    throw lastError;
  }

  private async executeSingle(
    path: string,
    method: string,
    opts: HttpRequestOptions
  ): Promise<Response> {
    const url = this.buildUrl(path);
    const timeoutMs = opts.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => {
      controller.abort();
    };
    opts.signal?.addEventListener("abort", onExternalAbort, { once: true });

    const headers: Record<string, string> = {
      ...this.defaultHeaders,
      ...(opts.headers ?? {}),
      "x-api-key": this.apiKey,
    };

    let body: BodyInit | undefined;
    if (opts.body !== undefined) {
      if (this.isRawBodyInit(opts.body)) {
        body = opts.body;
      } else {
        if (!headers["content-type"] && !headers["Content-Type"]) {
          headers["content-type"] = "application/json";
        }
        body = JSON.stringify(opts.body);
      }
    }

    this.logDebug(`${method} ${url}`, { headers: this.redactHeaders(headers) });

    try {
      const response = await this.fetchImpl(url, {
        method,
        headers,
        body,
        signal: controller.signal,
      });
      this.logDebug(`${method} ${url} -> ${response.status}`);
      return response;
    } catch (err) {
      if (timedOut) {
        throw new StorXTimeoutError(
          `Request timed out after ${timeoutMs}ms`,
          "REQUEST_TIMEOUT"
        );
      }
      if (opts.signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
        throw new StorXSdkError("Request aborted", "REQUEST_ABORTED", 499);
      }
      throw new StorXNetworkError(
        err instanceof Error ? err.message : "Network request failed",
        err
      );
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onExternalAbort);
    }
  }

  private isRawBodyInit(value: unknown): value is BodyInit {
    if (typeof value === "string") return true;
    if (typeof FormData !== "undefined" && value instanceof FormData) return true;
    if (typeof Blob !== "undefined" && value instanceof Blob) return true;
    if (typeof URLSearchParams !== "undefined" && value instanceof URLSearchParams)
      return true;
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return true;
    if (typeof ReadableStream !== "undefined" && value instanceof ReadableStream)
      return true;
    return false;
  }

  private redactHeaders(headers: Record<string, string>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      out[k] = SENSITIVE_HEADER_KEYS.has(k.toLowerCase()) ? "[REDACTED]" : v;
    }
    return out;
  }

  private mapStatusToCode(status: number): string {
    if (status === 401) return "UNAUTHORIZED";
    if (status === 403) return "FORBIDDEN";
    if (status === 404) return "NOT_FOUND";
    if (status === 409) return "CONFLICT";
    if (status === 422 || status === 400) return "VALIDATION_ERROR";
    if (status === 429) return "RATE_LIMITED";
    if (status >= 500) return "INTERNAL_ERROR";
    return "REQUEST_FAILED";
  }

  private async sleepWithJitter(
    attempt: number,
    signal?: AbortSignal
  ): Promise<void> {
    if (!this.retryConfig) return;
    const exp = Math.min(
      this.retryConfig.maxDelayMs,
      this.retryConfig.baseDelayMs * Math.pow(2, attempt)
    );
    const jitter = Math.floor(Math.random() * Math.max(1, exp * 0.3));
    const delay = exp + jitter;

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, delay);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new StorXSdkError("Request aborted", "REQUEST_ABORTED", 499));
      };
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }

  private logDebug(message: string, meta?: unknown): void {
    if (!this.debug) return;
    if (meta !== undefined) {
      console.debug(`[StorX SDK] ${message}`, meta);
    } else {
      console.debug(`[StorX SDK] ${message}`);
    }
  }
}
