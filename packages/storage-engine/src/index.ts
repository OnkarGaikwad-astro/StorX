import crypto from "node:crypto";
import path from "node:path";
import { DriveAdapter } from "@storx/drive-adapter";
import {
  DriveProjectFolderIds,
  StorageBucket,
  StorageFileEntry,
  StorageIndex,
  StorXError,
} from "@storx/shared";
import { Coordinator } from "@storx/transaction-manager";

const DEFAULT_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export class StorageEngine {
  constructor(private readonly coordinator: Coordinator) {}

  private async getIndex(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds
  ): Promise<StorageIndex> {
    const cacheKey = `storage:${projectId}:index`;
    const cached = await this.coordinator.getCache<StorageIndex>(cacheKey);
    if (cached) return cached;

    const buf = await drive.downloadFile(folders.storageIndexFileId);
    const index = JSON.parse(buf.toString("utf8")) as StorageIndex;
    await this.coordinator.setCache(cacheKey, index, 120);
    return index;
  }

  private async saveIndex(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    index: StorageIndex
  ): Promise<void> {
    index.version += 1;
    index.updatedAt = new Date().toISOString();
    await drive.updateFile(
      folders.storageIndexFileId,
      JSON.stringify(index, null, 2),
      "application/json"
    );
    await this.coordinator.setCache(`storage:${projectId}:index`, index, 120);
  }

  async listBuckets(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds
  ): Promise<StorageBucket[]> {
    const index = await this.getIndex(drive, projectId, folders);
    return Object.values(index.buckets);
  }

  async createBucket(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    input: {
      name: string;
      public: boolean;
      allowedMimeTypes?: string[];
      maxFileSizeBytes?: number;
    }
  ): Promise<StorageBucket> {
    const lease = await this.coordinator.acquireLease(`storage:${projectId}`);
    try {
      const index = await this.getIndex(drive, projectId, folders);
      if (index.buckets[input.name]) {
        throw new StorXError("BUCKET_ALREADY_EXISTS", `Bucket '${input.name}' already exists`, 409);
      }

      const folder = await drive.ensureFolder(input.name, folders.storageFolderId);
      const bucket: StorageBucket = {
        name: input.name,
        public: input.public,
        folderId: folder.id,
        createdAt: new Date().toISOString(),
        allowedMimeTypes: input.allowedMimeTypes,
        maxFileSizeBytes: input.maxFileSizeBytes,
      };
      index.buckets[input.name] = bucket;
      await this.saveIndex(drive, projectId, folders, index);
      return bucket;
    } finally {
      await lease.release();
    }
  }

  async updateBucket(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    bucketName: string,
    patch: { public?: boolean }
  ): Promise<StorageBucket> {
    const lease = await this.coordinator.acquireLease(`storage:${projectId}`);
    try {
      const index = await this.getIndex(drive, projectId, folders);
      const bucket = index.buckets[bucketName];
      if (!bucket) {
        throw new StorXError("BUCKET_NOT_FOUND", `Bucket '${bucketName}' not found`, 404);
      }
      if (patch.public !== undefined) {
        bucket.public = patch.public;
      }
      await this.saveIndex(drive, projectId, folders, index);
      return bucket;
    } finally {
      await lease.release();
    }
  }

  async deleteBucket(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    bucketName: string
  ): Promise<void> {
    const lease = await this.coordinator.acquireLease(`storage:${projectId}`);
    try {
      const index = await this.getIndex(drive, projectId, folders);
      const bucket = index.buckets[bucketName];
      if (!bucket) {
        throw new StorXError("BUCKET_NOT_FOUND", `Bucket '${bucketName}' not found`, 404);
      }
      for (const [fileId, file] of Object.entries(index.files)) {
        if (file.bucket === bucketName) {
          delete index.files[fileId];
        }
      }
      delete index.buckets[bucketName];
      await this.saveIndex(drive, projectId, folders, index);
      await drive.deleteFile(bucket.folderId);
    } finally {
      await lease.release();
    }
  }

  async listFiles(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    bucketName?: string
  ): Promise<StorageFileEntry[]> {
    const index = await this.getIndex(drive, projectId, folders);
    const all = Object.values(index.files);
    return bucketName ? all.filter((f) => f.bucket === bucketName) : all;
  }

  async getFile(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    bucketName: string,
    fileId: string
  ): Promise<{ entry: StorageFileEntry; bucket: StorageBucket }> {
    const index = await this.getIndex(drive, projectId, folders);
    const bucket = index.buckets[bucketName];
    if (!bucket) {
      throw new StorXError("BUCKET_NOT_FOUND", `Bucket '${bucketName}' not found`, 404);
    }
    const entry = index.files[fileId];
    if (!entry || entry.bucket !== bucketName) {
      throw new StorXError("FILE_NOT_FOUND", `File '${fileId}' not found in bucket '${bucketName}'`, 404);
    }
    return { entry, bucket };
  }

  async uploadFile(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    bucketName: string,
    filePath: string,
    content: Buffer,
    mimeType: string
  ): Promise<StorageFileEntry> {
    const lease = await this.coordinator.acquireLease(`storage:${projectId}`);
    try {
      const index = await this.getIndex(drive, projectId, folders);
      const bucket = index.buckets[bucketName];
      if (!bucket) {
        throw new StorXError("BUCKET_NOT_FOUND", `Bucket '${bucketName}' not found`, 404);
      }

      const maxBytes = bucket.maxFileSizeBytes ?? DEFAULT_MAX_FILE_BYTES;
      if (content.byteLength > maxBytes) {
        throw new StorXError(
          "VALIDATION_ERROR",
          `File size (${content.byteLength} bytes) exceeds bucket limit (${maxBytes} bytes)`,
          413
        );
      }

      if (bucket.allowedMimeTypes && bucket.allowedMimeTypes.length > 0) {
        const allowed = bucket.allowedMimeTypes.some((pattern) =>
          pattern.endsWith("/*")
            ? mimeType.startsWith(pattern.slice(0, -1))
            : mimeType === pattern
        );
        if (!allowed) {
          throw new StorXError(
            "VALIDATION_ERROR",
            `MIME type '${mimeType}' is not allowed in bucket '${bucketName}'`,
            415
          );
        }
      }

      const normalizedPath = filePath.replace(/^\/+/, "").replace(/\.\./g, "");
      const fileName = path.posix.basename(normalizedPath) || `file_${Date.now()}`;
      const existing = Object.values(index.files).find(
        (f) => f.bucket === bucketName && f.path === normalizedPath
      );

      const now = new Date().toISOString();
      if (existing) {
        const updatedMeta = await drive.updateFile(existing.driveFileId, content, mimeType);
        existing.mimeType = mimeType;
        existing.sizeBytes = updatedMeta.size || content.byteLength;
        existing.updatedAt = now;
        await this.saveIndex(drive, projectId, folders, index);
        return existing;
      }

      const uploaded = await drive.uploadFile(fileName, bucket.folderId, content, mimeType);
      const id = crypto.randomUUID();
      const entry: StorageFileEntry = {
        id,
        bucket: bucketName,
        path: normalizedPath,
        name: fileName,
        driveFileId: uploaded.id,
        mimeType,
        sizeBytes: uploaded.size || content.byteLength,
        createdAt: now,
        updatedAt: now,
      };
      index.files[id] = entry;
      await this.saveIndex(drive, projectId, folders, index);
      return entry;
    } finally {
      await lease.release();
    }
  }

  async downloadFile(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    bucketName: string,
    fileId: string
  ): Promise<{ entry: StorageFileEntry; bucket: StorageBucket; buffer: Buffer }> {
    const { entry, bucket } = await this.getFile(drive, projectId, folders, bucketName, fileId);
    const buffer = await drive.downloadFile(entry.driveFileId);
    return { entry, bucket, buffer };
  }

  async renameFile(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    bucketName: string,
    fileId: string,
    newPath: string
  ): Promise<StorageFileEntry> {
    const lease = await this.coordinator.acquireLease(`storage:${projectId}`);
    try {
      const index = await this.getIndex(drive, projectId, folders);
      const entry = index.files[fileId];
      if (!entry || entry.bucket !== bucketName) {
        throw new StorXError("FILE_NOT_FOUND", `File '${fileId}' not found`, 404);
      }
      const normalized = newPath.replace(/^\/+/, "").replace(/\.\./g, "");
      entry.path = normalized;
      entry.name = path.posix.basename(normalized);
      entry.updatedAt = new Date().toISOString();
      await this.saveIndex(drive, projectId, folders, index);
      return entry;
    } finally {
      await lease.release();
    }
  }

  async deleteFile(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    bucketName: string,
    fileId: string
  ): Promise<void> {
    const lease = await this.coordinator.acquireLease(`storage:${projectId}`);
    try {
      const index = await this.getIndex(drive, projectId, folders);
      const entry = index.files[fileId];
      if (!entry || entry.bucket !== bucketName) {
        throw new StorXError("FILE_NOT_FOUND", `File '${fileId}' not found`, 404);
      }
      delete index.files[fileId];
      await this.saveIndex(drive, projectId, folders, index);
      await drive.deleteFile(entry.driveFileId);
    } finally {
      await lease.release();
    }
  }
}
