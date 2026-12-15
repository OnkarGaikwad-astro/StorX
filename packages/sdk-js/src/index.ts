import {
  ApiResponse,
  FilterCondition,
  OrderByClause,
  StorageBucket,
  StorageFileEntry,
} from "@storx/shared";

export interface StorXClientOptions {
  url: string;
  key: string;
  projectId?: string;
  fetch?: typeof globalThis.fetch;
}

export type StorXResult<T> = ApiResponse<T>;

class TableQueryBuilder<T extends Record<string, unknown> = Record<string, unknown>>
  implements PromiseLike<StorXResult<T[]>>
{
  private action: "select" | "insert" | "update" | "delete" = "select";
  private selectedColumns?: string[];
  private filters: FilterCondition[] = [];
  private orderClauses: OrderByClause[] = [];
  private limitCount?: number;
  private offsetCount?: number;
  private insertPayload?: Partial<T> | Partial<T>[];
  private updatePayload?: Partial<T>;
  private idempotencyKeyValue?: string;

  constructor(
    private readonly client: StorXClient,
    private readonly table: string
  ) {}

  select(columns = "*"): this {
    this.action = "select";
    if (columns !== "*") {
      this.selectedColumns = columns.split(",").map((c) => c.trim()).filter(Boolean);
    }
    return this;
  }

  insert(records: Partial<T> | Partial<T>[]): this {
    this.action = "insert";
    this.insertPayload = records;
    return this;
  }

  update(values: Partial<T>): this {
    this.action = "update";
    this.updatePayload = values;
    return this;
  }

  delete(): this {
    this.action = "delete";
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ column, op: "eq", value });
    return this;
  }

  neq(column: string, value: unknown): this {
    this.filters.push({ column, op: "neq", value });
    return this;
  }

  gt(column: string, value: unknown): this {
    this.filters.push({ column, op: "gt", value });
    return this;
  }

  gte(column: string, value: unknown): this {
    this.filters.push({ column, op: "gte", value });
    return this;
  }

  lt(column: string, value: unknown): this {
    this.filters.push({ column, op: "lt", value });
    return this;
  }

  lte(column: string, value: unknown): this {
    this.filters.push({ column, op: "lte", value });
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filters.push({ column, op: "in", value: values });
    return this;
  }

  isNull(column: string): this {
    this.filters.push({ column, op: "is_null" });
    return this;
  }

  ilike(column: string, pattern: string): this {
    this.filters.push({ column, op: "ilike", value: pattern });
    return this;
  }

  order(column: string, options: { ascending?: boolean } = {}): this {
    this.orderClauses.push({
      column,
      direction: options.ascending === false ? "desc" : "asc",
    });
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  offset(count: number): this {
    this.offsetCount = count;
    return this;
  }

  idempotencyKey(key: string): this {
    this.idempotencyKeyValue = key;
    return this;
  }

  async execute(): Promise<StorXResult<T[]>> {
    const endpoint = this.client.projectId
      ? `/api/v1/projects/${encodeURIComponent(this.client.projectId)}/database/query`
      : `/api/v1/sdk/database/query`;

    const res = await this.client.request<T[] | { records: T[] }>(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        table: this.table,
        action: this.action,
        columns: this.selectedColumns,
        where: this.filters.length > 0 ? this.filters : undefined,
        orderBy: this.orderClauses.length > 0 ? this.orderClauses : undefined,
        limit: this.limitCount,
        offset: this.offsetCount,
        records: this.insertPayload,
        values: this.updatePayload,
        idempotencyKey: this.idempotencyKeyValue,
      }),
    });

    if (res.error) return { data: null, error: res.error };
    const raw = res.data;
    if (raw && !Array.isArray(raw) && typeof raw === "object" && "records" in raw) {
      return { data: raw.records, error: null };
    }
    return { data: (raw as T[]) ?? [], error: null };
  }

  then<TResult1 = StorXResult<T[]>, TResult2 = never>(
    onfulfilled?: ((value: StorXResult<T[]>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

class StorageBucketClient {
  constructor(
    private readonly client: StorXClient,
    private readonly bucket: string
  ) {}

  private basePrefix(): string {
    return this.client.projectId
      ? `/api/v1/projects/${encodeURIComponent(this.client.projectId)}/storage/buckets/${encodeURIComponent(this.bucket)}`
      : `/api/v1/sdk/storage/buckets/${encodeURIComponent(this.bucket)}`;
  }

  async upload(
    filePath: string,
    body: Blob | ArrayBuffer | Uint8Array | string,
    options: { contentType?: string } = {}
  ): Promise<StorXResult<StorageFileEntry>> {
    const contentType = options.contentType ?? "application/octet-stream";
    let payload: ArrayBuffer;
    if (typeof body === "string") {
      payload = new TextEncoder().encode(body).buffer as ArrayBuffer;
    } else if (body instanceof Uint8Array) {
      payload = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer;
    } else if (body instanceof ArrayBuffer) {
      payload = body;
    } else {
      payload = await body.arrayBuffer();
    }

    const base64 =
      typeof Buffer !== "undefined"
        ? Buffer.from(payload).toString("base64")
        : btoa(String.fromCharCode(...new Uint8Array(payload)));

    return this.client.request<StorageFileEntry>(`${this.basePrefix()}/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: filePath,
        mimeType: contentType,
        contentBase64: base64,
      }),
    });
  }

  async list(): Promise<StorXResult<StorageFileEntry[]>> {
    return this.client.request<StorageFileEntry[]>(`${this.basePrefix()}/files`, {
      method: "GET",
    });
  }

  async download(fileId: string): Promise<StorXResult<ArrayBuffer>> {
    const url = `${this.client.baseUrl}${this.basePrefix()}/files/${encodeURIComponent(fileId)}/download`;
    try {
      const res = await this.client.fetchImpl(url, {
        method: "GET",
        headers: { "x-api-key": this.client.apiKey },
      });
      if (!res.ok) {
        const json = (await res.json()) as ApiResponse<never>;
        return {
          data: null,
          error: json.error ?? { code: "INTERNAL_ERROR", message: `HTTP ${res.status}` },
        };
      }
      return { data: await res.arrayBuffer(), error: null };
    } catch (err) {
      return {
        data: null,
        error: {
          code: "INTERNAL_ERROR",
          message: err instanceof Error ? err.message : "Network error",
        },
      };
    }
  }

  async remove(fileId: string): Promise<StorXResult<{ deleted: boolean }>> {
    return this.client.request<{ deleted: boolean }>(
      `${this.basePrefix()}/files/${encodeURIComponent(fileId)}`,
      { method: "DELETE" }
    );
  }

  getPublicUrl(projectId: string, fileId: string): string {
    return `${this.client.baseUrl}/api/v1/storage/public/${encodeURIComponent(projectId)}/${encodeURIComponent(this.bucket)}/${encodeURIComponent(fileId)}`;
  }

  async createSignedUrl(
    fileId: string,
    expiresInSeconds = 300
  ): Promise<StorXResult<{ signedUrl: string; expiresAt: string }>> {
    return this.client.request<{ signedUrl: string; expiresAt: string }>(
      `${this.basePrefix()}/files/${encodeURIComponent(fileId)}/sign`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresInSeconds }),
      }
    );
  }
}

export class StorXClient {
  public readonly baseUrl: string;
  public readonly apiKey: string;
  public readonly projectId?: string;
  public readonly fetchImpl: typeof globalThis.fetch;

  public readonly storage = {
    from: (bucket: string) => new StorageBucketClient(this, bucket),
    listBuckets: () => {
      const path = this.projectId
        ? `/api/v1/projects/${encodeURIComponent(this.projectId)}/storage/buckets`
        : `/api/v1/sdk/storage/buckets`;
      return this.request<StorageBucket[]>(path, { method: "GET" });
    },
    createBucket: (name: string, options: { public?: boolean } = {}) => {
      const path = this.projectId
        ? `/api/v1/projects/${encodeURIComponent(this.projectId)}/storage/buckets`
        : `/api/v1/sdk/storage/buckets`;
      return this.request<StorageBucket>(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, public: options.public ?? false }),
      });
    },
  };

  constructor(options: StorXClientOptions) {
    this.baseUrl = options.url.replace(/\/+$/, "");
    this.apiKey = options.key;
    this.projectId = options.projectId;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  from<T extends Record<string, unknown> = Record<string, unknown>>(
    table: string
  ): TableQueryBuilder<T> {
    return new TableQueryBuilder<T>(this, table);
  }

  async request<T>(path: string, init: RequestInit): Promise<StorXResult<T>> {
    try {
      const headers = new Headers(init.headers);
      headers.set("x-api-key", this.apiKey);
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, { ...init, headers });
      const json = (await res.json()) as ApiResponse<T>;
      return json;
    } catch (err) {
      return {
        data: null,
        error: {
          code: "INTERNAL_ERROR",
          message: err instanceof Error ? err.message : "Network request failed",
        },
      };
    }
  }
}

export function createClient(options: StorXClientOptions): StorXClient {
  return new StorXClient(options);
}
