import { StorXConfigError } from "./errors.js";
import type { StorXHttpClient } from "./http.js";
import type {
  SignedUrlResult,
  StorageBucket,
  StorageFileEntry,
  StorXResult,
  UploadOptions,
} from "./types.js";

export type UploadInput =
  | Blob
  | ArrayBuffer
  | ArrayBufferView
  | string;

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getInputByteLength(data: UploadInput): number {
  if (typeof data === "string") {
    return new TextEncoder().encode(data).byteLength;
  }
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    return data.size;
  }
  if (data instanceof ArrayBuffer) {
    return data.byteLength;
  }
  if (ArrayBuffer.isView(data)) {
    return data.byteLength;
  }
  return 0;
}

export class StorageBucketClient {
  constructor(
    private readonly http: StorXHttpClient,
    private readonly bucket: string
  ) {}

  /**
   * Upload a file to this storage bucket using multipart FormData when supported
   * (avoiding base64 expansion in both Browser and Node.js 18+).
   */
  public async upload(
    filePath: string,
    data: UploadInput,
    options: UploadOptions = {}
  ): Promise<StorXResult<StorageFileEntry>> {
    const cleanPath = filePath.replace(/^\/+/, "");
    const mimeType =
      options.contentType ??
      (typeof Blob !== "undefined" && data instanceof Blob && data.type
        ? data.type
        : "application/octet-stream");
    const totalBytes = getInputByteLength(data);

    options.onProgress?.({ loaded: 0, total: totalBytes, percent: 0 });

    const endpoint = `/api/v1/sdk/storage/buckets/${encodeURIComponent(
      this.bucket
    )}/upload`;

    let result: StorXResult<StorageFileEntry>;

    if (typeof FormData !== "undefined" && typeof Blob !== "undefined") {
      const blob =
        data instanceof Blob
          ? data
          : data instanceof ArrayBuffer
            ? new Blob([new Uint8Array(data)], { type: mimeType })
            : ArrayBuffer.isView(data)
              ? new Blob(
                  [
                    Uint8Array.from(
                      new Uint8Array(
                        data.buffer,
                        data.byteOffset,
                        data.byteLength
                      )
                    ),
                  ],
                  { type: mimeType }
                )
              : new Blob([data], { type: mimeType });

      const form = new FormData();
      form.append("file", blob, cleanPath);

      result = await this.http.requestJson<StorageFileEntry>(endpoint, {
        method: "POST",
        body: form,
        signal: options.signal,
        idempotent: false,
      });
    } else {
      let bytes: Uint8Array;
      if (typeof data === "string") {
        bytes = new TextEncoder().encode(data);
      } else if (data instanceof ArrayBuffer) {
        bytes = new Uint8Array(data);
      } else if (ArrayBuffer.isView(data)) {
        bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      } else {
        bytes = new Uint8Array(await (data as Blob).arrayBuffer());
      }

      result = await this.http.requestJson<StorageFileEntry>(endpoint, {
        method: "POST",
        body: {
          path: cleanPath,
          mimeType,
          contentBase64: toBase64(bytes),
        },
        signal: options.signal,
        idempotent: false,
      });
    }

    if (!result.error) {
      options.onProgress?.({
        loaded: totalBytes,
        total: totalBytes,
        percent: 100,
      });
    }

    return result;
  }

  /**
   * Download a file's raw binary bytes by fileId.
   */
  public async download(
    fileId: string,
    options: { signal?: AbortSignal } = {}
  ): Promise<StorXResult<ArrayBuffer>> {
    return this.http.requestBinary(
      `/api/v1/sdk/storage/buckets/${encodeURIComponent(
        this.bucket
      )}/files/${encodeURIComponent(fileId)}/download`,
      {
        method: "GET",
        signal: options.signal,
      }
    );
  }

  /**
   * List all files in this bucket.
   */
  public async list(
    options: { signal?: AbortSignal } = {}
  ): Promise<StorXResult<StorageFileEntry[]>> {
    return this.http.requestJson<StorageFileEntry[]>(
      `/api/v1/sdk/storage/buckets/${encodeURIComponent(this.bucket)}/files`,
      {
        method: "GET",
        signal: options.signal,
      }
    );
  }

  /**
   * Retrieve metadata for a single file by fileId.
   */
  public async getMetadata(
    fileId: string,
    options: { signal?: AbortSignal } = {}
  ): Promise<StorXResult<StorageFileEntry>> {
    return this.http.requestJson<StorageFileEntry>(
      `/api/v1/sdk/storage/buckets/${encodeURIComponent(
        this.bucket
      )}/files/${encodeURIComponent(fileId)}`,
      {
        method: "GET",
        signal: options.signal,
      }
    );
  }

  /**
   * Delete one or more files by fileId.
   */
  public async remove(
    fileIds: string | string[],
    options: { signal?: AbortSignal } = {}
  ): Promise<StorXResult<{ deleted: string[] }>> {
    const ids = Array.isArray(fileIds) ? fileIds : [fileIds];
    const deleted: string[] = [];

    for (const fileId of ids) {
      const res = await this.http.requestJson<{ deleted: boolean }>(
        `/api/v1/sdk/storage/buckets/${encodeURIComponent(
          this.bucket
        )}/files/${encodeURIComponent(fileId)}`,
        {
          method: "DELETE",
          signal: options.signal,
          idempotent: false,
        }
      );
      if (res.error) {
        return { data: null, error: res.error };
      }
      deleted.push(fileId);
    }

    return { data: { deleted }, error: null };
  }

  /**
   * Construct the public URL for a file in a public bucket.
   * Requires `projectId` either on `createClient({ projectId })` or as the second argument.
   */
  public getPublicUrl(fileId: string, projectId?: string): string {
    const pid = projectId ?? this.http.projectId;
    if (!pid) {
      throw new StorXConfigError(
        "projectId is required to construct a public URL. Pass projectId to createClient() or getPublicUrl(fileId, projectId)."
      );
    }
    return this.http.buildUrl(
      `/api/v1/storage/public/${encodeURIComponent(pid)}/${encodeURIComponent(
        this.bucket
      )}/${encodeURIComponent(fileId)}`
    );
  }

  /**
   * Create a time-limited signed URL for private or public files.
   */
  public async createSignedUrl(
    fileId: string,
    expiresInSeconds = 3600,
    options: { signal?: AbortSignal } = {}
  ): Promise<StorXResult<SignedUrlResult>> {
    return this.http.requestJson<SignedUrlResult>(
      `/api/v1/sdk/storage/buckets/${encodeURIComponent(
        this.bucket
      )}/files/${encodeURIComponent(fileId)}/sign`,
      {
        method: "POST",
        body: { expiresInSeconds },
        signal: options.signal,
        idempotent: false,
      }
    );
  }
}

export class StorageClient {
  constructor(private readonly http: StorXHttpClient) {}

  public from(bucket: string): StorageBucketClient {
    return new StorageBucketClient(this.http, bucket);
  }

  public async listBuckets(
    options: { signal?: AbortSignal } = {}
  ): Promise<StorXResult<StorageBucket[]>> {
    return this.http.requestJson<StorageBucket[]>("/api/v1/sdk/storage/buckets", {
      method: "GET",
      signal: options.signal,
    });
  }

  public async createBucket(
    name: string,
    options: { public?: boolean; signal?: AbortSignal } = {}
  ): Promise<StorXResult<StorageBucket>> {
    return this.http.requestJson<StorageBucket>("/api/v1/sdk/storage/buckets", {
      method: "POST",
      body: { name, public: options.public ?? false },
      signal: options.signal,
      idempotent: false,
    });
  }
}
