import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { StorXError } from "@storx/shared";
import { DriveAdapter, DriveFileMetadata } from "./types.js";

const FOLDER_MIME = "application/vnd.google-apps.folder";

interface FsIndex {
  files: Record<string, DriveFileMetadata & { relPath: string }>;
}

export class FileSystemDriveAdapter implements DriveAdapter {
  public readonly mode = "local_sandbox" as const;
  private readonly rootDir: string;
  private readonly indexPath: string;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
    this.indexPath = path.join(this.rootDir, ".storx-fs-index.json");
  }

  private async withLock<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.writeQueue;
    this.writeQueue = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  private async loadIndex(): Promise<FsIndex> {
    await fs.mkdir(this.rootDir, { recursive: true });
    try {
      const raw = await fs.readFile(this.indexPath, "utf8");
      return JSON.parse(raw) as FsIndex;
    } catch {
      return { files: {} };
    }
  }

  private async saveIndex(index: FsIndex): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
    const tmp = `${this.indexPath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(index, null, 2), "utf8");
    await fs.rename(tmp, this.indexPath);
  }

  private parentKey(parentId?: string): string {
    return parentId ?? "root";
  }

  async findFolder(name: string, parentId?: string): Promise<DriveFileMetadata | null> {
    const index = await this.loadIndex();
    const pKey = this.parentKey(parentId);
    for (const item of Object.values(index.files)) {
      if (
        item.mimeType === FOLDER_MIME &&
        item.name === name &&
        item.parents.includes(pKey)
      ) {
        return { ...item };
      }
    }
    return null;
  }

  async ensureFolder(name: string, parentId?: string): Promise<DriveFileMetadata> {
    return this.withLock(async () => {
      const index = await this.loadIndex();
      const pKey = this.parentKey(parentId);
      for (const item of Object.values(index.files)) {
        if (
          item.mimeType === FOLDER_MIME &&
          item.name === name &&
          item.parents.includes(pKey)
        ) {
          return { ...item };
        }
      }

      const parentRel =
        parentId && index.files[parentId] ? index.files[parentId]!.relPath : "";
      const relPath = parentRel ? path.join(parentRel, name) : name;
      await fs.mkdir(path.join(this.rootDir, relPath), { recursive: true });

      const now = new Date().toISOString();
      const id = `fs_dir_${crypto.randomUUID().replace(/-/g, "")}`;
      const meta: DriveFileMetadata & { relPath: string } = {
        id,
        name,
        mimeType: FOLDER_MIME,
        parents: [pKey],
        size: 0,
        createdTime: now,
        modifiedTime: now,
        relPath,
      };
      index.files[id] = meta;
      await this.saveIndex(index);
      return { ...meta };
    });
  }

  async findFile(name: string, parentId: string): Promise<DriveFileMetadata | null> {
    const index = await this.loadIndex();
    for (const item of Object.values(index.files)) {
      if (
        item.mimeType !== FOLDER_MIME &&
        item.name === name &&
        item.parents.includes(parentId)
      ) {
        return { ...item };
      }
    }
    return null;
  }

  async listFiles(parentId: string): Promise<DriveFileMetadata[]> {
    const index = await this.loadIndex();
    return Object.values(index.files)
      .filter((f) => f.parents.includes(parentId))
      .map((f) => ({ ...f }));
  }

  async uploadFile(
    name: string,
    parentId: string,
    content: Buffer | string,
    mimeType: string
  ): Promise<DriveFileMetadata> {
    return this.withLock(async () => {
      const index = await this.loadIndex();
      const parent = index.files[parentId];
      if (!parent) {
        throw new StorXError("DRIVE_ERROR", `Parent folder ${parentId} not found`, 404);
      }

      const buf = typeof content === "string" ? Buffer.from(content, "utf8") : content;
      const safeName = name.replace(/[<>:"/\\|?*]/g, "_");
      const id = `fs_file_${crypto.randomUUID().replace(/-/g, "")}`;
      const relPath = path.join(parent.relPath, `${id}_${safeName}`);
      const fullPath = path.join(this.rootDir, relPath);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, buf);

      const now = new Date().toISOString();
      const meta: DriveFileMetadata & { relPath: string } = {
        id,
        name,
        mimeType,
        parents: [parentId],
        size: buf.byteLength,
        createdTime: now,
        modifiedTime: now,
        relPath,
      };
      index.files[id] = meta;
      await this.saveIndex(index);
      return { ...meta };
    });
  }

  async updateFile(
    fileId: string,
    content: Buffer | string,
    mimeType: string
  ): Promise<DriveFileMetadata> {
    return this.withLock(async () => {
      const index = await this.loadIndex();
      const entry = index.files[fileId];
      if (!entry) {
        throw new StorXError("FILE_NOT_FOUND", `Drive file ${fileId} not found`, 404);
      }
      const buf = typeof content === "string" ? Buffer.from(content, "utf8") : content;
      const fullPath = path.join(this.rootDir, entry.relPath);
      await fs.writeFile(fullPath, buf);
      entry.size = buf.byteLength;
      entry.mimeType = mimeType;
      entry.modifiedTime = new Date().toISOString();
      await this.saveIndex(index);
      return { ...entry };
    });
  }

  async downloadFile(fileId: string): Promise<Buffer> {
    const index = await this.loadIndex();
    const entry = index.files[fileId];
    if (!entry) {
      throw new StorXError("FILE_NOT_FOUND", `Drive file ${fileId} not found`, 404);
    }
    return fs.readFile(path.join(this.rootDir, entry.relPath));
  }

  async deleteFile(fileId: string): Promise<void> {
    await this.withLock(async () => {
      const index = await this.loadIndex();
      const entry = index.files[fileId];
      if (!entry) return;
      const fullPath = path.join(this.rootDir, entry.relPath);
      if (entry.mimeType === FOLDER_MIME) {
        await fs.rm(fullPath, { recursive: true, force: true });
        // Remove children
        for (const [k, v] of Object.entries(index.files)) {
          if (v.parents.includes(fileId)) {
            delete index.files[k];
          }
        }
      } else {
        await fs.rm(fullPath, { force: true });
      }
      delete index.files[fileId];
      await this.saveIndex(index);
    });
  }

  async getFileMetadata(fileId: string): Promise<DriveFileMetadata> {
    const index = await this.loadIndex();
    const entry = index.files[fileId];
    if (!entry) {
      throw new StorXError("FILE_NOT_FOUND", `Drive file ${fileId} not found`, 404);
    }
    return { ...entry };
  }
}
