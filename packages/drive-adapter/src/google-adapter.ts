import { StorXError } from "@storx/shared";
import { DriveAdapter, DriveFileMetadata } from "./types.js";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";

export interface GoogleDriveAdapterOptions {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  accessToken?: string;
  accessTokenExpiresAt?: number;
  onTokenRefreshed?: (accessToken: string, expiresAt: number) => Promise<void> | void;
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
}

export interface DriveAdapterMetrics {
  requestsTotal: number;
  retriesTotal: number;
  errorsTotal: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  requestsByOp: Record<string, number>;
}

export class GoogleDriveAdapter implements DriveAdapter {
  public readonly mode = "google_drive" as const;
  private readonly opts: GoogleDriveAdapterOptions;
  private accessToken: string | undefined;
  private expiresAt: number;
  private readonly metrics = {
    requestsTotal: 0,
    retriesTotal: 0,
    errorsTotal: 0,
    totalLatencyMs: 0,
    requestsByOp: {} as Record<string, number>,
  };

  constructor(opts: GoogleDriveAdapterOptions) {
    this.opts = opts;
    this.accessToken = opts.accessToken;
    this.expiresAt = opts.accessTokenExpiresAt ?? 0;
  }

  getMetrics(): DriveAdapterMetrics {
    return {
      ...this.metrics,
      avgLatencyMs:
        this.metrics.requestsTotal > 0
          ? Number((this.metrics.totalLatencyMs / this.metrics.requestsTotal).toFixed(2))
          : 0,
    };
  }

  private async getAccessToken(): Promise<string> {
    if (this.accessToken && Date.now() < this.expiresAt - 60_000) {
      return this.accessToken;
    }

    const body = new URLSearchParams({
      client_id: this.opts.clientId,
      client_secret: this.opts.clientSecret,
      refresh_token: this.opts.refreshToken,
      grant_type: "refresh_token",
    });

    const res = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    if (!res.ok) {
      const text = await res.text();
      if (res.status === 400 || res.status === 401) {
        throw new StorXError(
          "DRIVE_AUTH_REVOKED",
          "Google Drive authorization was revoked or expired. Please reconnect.",
          401,
          text
        );
      }
      throw new StorXError("DRIVE_ERROR", `Failed to refresh Google token: ${text}`, 502);
    }

    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.accessToken = data.access_token;
    this.expiresAt = Date.now() + data.expires_in * 1000;
    await this.opts.onTokenRefreshed?.(this.accessToken, this.expiresAt);
    return this.accessToken;
  }

  private async requestWithRetry(
    url: string,
    init: RequestInit,
    attempt = 0,
    op = "drive_http"
  ): Promise<Response> {
    const token = await this.getAccessToken();
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);

    const t0 = Date.now();
    this.metrics.requestsTotal++;
    this.metrics.requestsByOp[op] = (this.metrics.requestsByOp[op] ?? 0) + 1;
    const res = await fetch(url, { ...init, headers });
    this.metrics.totalLatencyMs += Date.now() - t0;

    if (res.ok) return res;

    if (res.status === 401 && attempt === 0) {
      this.accessToken = undefined;
      this.metrics.retriesTotal++;
      return this.requestWithRetry(url, init, attempt + 1, op);
    }

    const retryable = res.status === 429 || (res.status >= 500 && res.status < 600);
    if (retryable && attempt < 4) {
      this.metrics.retriesTotal++;
      const baseMs = Math.min(8000, 300 * Math.pow(2, attempt));
      const jitter = Math.random() * baseMs * 0.5;
      await new Promise((r) => setTimeout(r, baseMs + jitter));
      return this.requestWithRetry(url, init, attempt + 1, op);
    }

    this.metrics.errorsTotal++;

    const errText = await res.text();
    if (res.status === 429) {
      throw new StorXError("DRIVE_RATE_LIMITED", "Google Drive API rate limit exceeded", 429, errText);
    }
    if (res.status === 403 && errText.includes("storageQuotaExceeded")) {
      throw new StorXError("DRIVE_QUOTA_EXCEEDED", "Google Drive storage quota exceeded", 507, errText);
    }
    if (res.status === 404) {
      throw new StorXError("FILE_NOT_FOUND", "Google Drive file or folder not found", 404, errText);
    }
    throw new StorXError("DRIVE_ERROR", `Google Drive API error (${res.status}): ${errText}`, 502);
  }

  private mapMeta(raw: RawDriveFile): DriveFileMetadata {
    return {
      id: raw.id,
      name: raw.name,
      mimeType: raw.mimeType,
      parents: raw.parents ?? [],
      size: Number(raw.size ?? 0),
      createdTime: raw.createdTime ?? new Date().toISOString(),
      modifiedTime: raw.modifiedTime ?? new Date().toISOString(),
    };
  }

  private escapeQuery(val: string): string {
    return val.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }

  async findFolder(name: string, parentId?: string): Promise<DriveFileMetadata | null> {
    const parentClause = parentId ? `'${this.escapeQuery(parentId)}' in parents and ` : "";
    const q = `${parentClause}name = '${this.escapeQuery(name)}' and mimeType = '${FOLDER_MIME}' and trashed = false`;
    const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,parents,size,createdTime,modifiedTime)&pageSize=1`;
    const res = await this.requestWithRetry(url, { method: "GET" });
    const data = (await res.json()) as { files: RawDriveFile[] };
    return data.files[0] ? this.mapMeta(data.files[0]) : null;
  }

  async ensureFolder(name: string, parentId?: string): Promise<DriveFileMetadata> {
    const existing = await this.findFolder(name, parentId);
    if (existing) return existing;

    const url = `${DRIVE_API_BASE}/files?fields=id,name,mimeType,parents,size,createdTime,modifiedTime`;
    const res = await this.requestWithRetry(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    return this.mapMeta((await res.json()) as RawDriveFile);
  }

  async findFile(name: string, parentId: string): Promise<DriveFileMetadata | null> {
    const q = `'${this.escapeQuery(parentId)}' in parents and name = '${this.escapeQuery(name)}' and mimeType != '${FOLDER_MIME}' and trashed = false`;
    const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,parents,size,createdTime,modifiedTime)&pageSize=1`;
    const res = await this.requestWithRetry(url, { method: "GET" });
    const data = (await res.json()) as { files: RawDriveFile[] };
    return data.files[0] ? this.mapMeta(data.files[0]) : null;
  }

  async listFiles(parentId: string): Promise<DriveFileMetadata[]> {
    const q = `'${this.escapeQuery(parentId)}' in parents and trashed = false`;
    const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,parents,size,createdTime,modifiedTime)&pageSize=1000`;
    const res = await this.requestWithRetry(url, { method: "GET" });
    const data = (await res.json()) as { files: RawDriveFile[] };
    return data.files.map((f) => this.mapMeta(f));
  }

  async uploadFile(
    name: string,
    parentId: string,
    content: Buffer | string,
    mimeType: string
  ): Promise<DriveFileMetadata> {
    const bodyBuf = typeof content === "string" ? Buffer.from(content, "utf8") : content;

    // Use resumable upload for payloads > 1 MB
    if (bodyBuf.byteLength > 1_048_576) {
      const initUrl = `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,mimeType,parents,size,createdTime,modifiedTime`;
      const initRes = await this.requestWithRetry(
        initUrl,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Type": mimeType,
            "X-Upload-Content-Length": String(bodyBuf.byteLength),
          },
          body: JSON.stringify({ name, parents: [parentId] }),
        },
        0,
        "upload_resumable_init"
      );
      const sessionUri = initRes.headers.get("location");
      if (sessionUri) {
        const putRes = await this.requestWithRetry(
          sessionUri,
          {
            method: "PUT",
            headers: { "Content-Type": mimeType },
            body: bodyBuf,
          },
          0,
          "upload_resumable_put"
        );
        return this.mapMeta((await putRes.json()) as RawDriveFile);
      }
    }

    const boundary = `storx_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const metadataPart = JSON.stringify({ name, parents: [parentId] });

    const preamble = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataPart}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      "utf8"
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--`, "utf8");
    const multipartBody = Buffer.concat([preamble, bodyBuf, epilogue]);

    const url = `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,parents,size,createdTime,modifiedTime`;
    const res = await this.requestWithRetry(url, {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body: multipartBody,
    });
    return this.mapMeta((await res.json()) as RawDriveFile);
  }

  async updateFile(
    fileId: string,
    content: Buffer | string,
    mimeType: string
  ): Promise<DriveFileMetadata> {
    const bodyBuf = typeof content === "string" ? Buffer.from(content, "utf8") : content;
    const url = `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,mimeType,parents,size,createdTime,modifiedTime`;
    const res = await this.requestWithRetry(url, {
      method: "PATCH",
      headers: { "Content-Type": mimeType },
      body: bodyBuf,
    });
    return this.mapMeta((await res.json()) as RawDriveFile);
  }

  async downloadFile(fileId: string): Promise<Buffer> {
    const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`;
    const res = await this.requestWithRetry(url, { method: "GET" });
    return Buffer.from(await res.arrayBuffer());
  }

  async deleteFile(fileId: string): Promise<void> {
    const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`;
    await this.requestWithRetry(url, { method: "DELETE" });
  }

  async getFileMetadata(fileId: string): Promise<DriveFileMetadata> {
    const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,parents,size,createdTime,modifiedTime`;
    const res = await this.requestWithRetry(url, { method: "GET" });
    return this.mapMeta((await res.json()) as RawDriveFile);
  }
}
