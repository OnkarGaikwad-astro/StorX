export type StorageMode = "google_drive" | "local_sandbox";

export interface DriveProjectFolderIds {
  rootFolderId: string;
  projectFolderId: string;
  databaseFolderId: string;
  tablesFolderId: string;
  journalFolderId: string;
  catalogFileId: string;
  storageFolderId: string;
  storageIndexFileId: string;
  systemFolderId: string;
  configFileId: string;
  metadataFileId: string;
}

export interface StorageBucket {
  name: string;
  public: boolean;
  folderId: string;
  createdAt: string;
  allowedMimeTypes?: string[];
  maxFileSizeBytes?: number;
}

export interface StorageFileEntry {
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

export interface StorageIndex {
  version: number;
  buckets: Record<string, StorageBucket>;
  files: Record<string, StorageFileEntry>;
  updatedAt: string;
}

export type ApiKeyType = "public" | "secret";

export interface ApiKeySummary {
  id: string;
  projectId: string;
  name: string;
  type: ApiKeyType;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface ProjectSummary {
  id: string;
  workspaceId: string;
  name: string;
  environment: "development" | "staging" | "production";
  storageMode: StorageMode;
  status: "active" | "provisioning" | "error";
  driveFolderIds: DriveProjectFolderIds | null;
  createdAt: string;
  updatedAt: string;
}
