import { DriveProjectFolderIds } from "@storx/shared";

export interface DriveFileMetadata {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  size: number;
  createdTime: string;
  modifiedTime: string;
}

export interface DriveAdapter {
  readonly mode: "google_drive" | "local_sandbox";
  ensureFolder(name: string, parentId?: string): Promise<DriveFileMetadata>;
  findFolder(name: string, parentId?: string): Promise<DriveFileMetadata | null>;
  findFile(name: string, parentId: string): Promise<DriveFileMetadata | null>;
  listFiles(parentId: string): Promise<DriveFileMetadata[]>;
  uploadFile(
    name: string,
    parentId: string,
    content: Buffer | string,
    mimeType: string
  ): Promise<DriveFileMetadata>;
  updateFile(
    fileId: string,
    content: Buffer | string,
    mimeType: string
  ): Promise<DriveFileMetadata>;
  downloadFile(fileId: string): Promise<Buffer>;
  deleteFile(fileId: string): Promise<void>;
  getFileMetadata(fileId: string): Promise<DriveFileMetadata>;
}

export async function provisionProjectFolders(
  adapter: DriveAdapter,
  projectId: string,
  projectName: string
): Promise<DriveProjectFolderIds> {
  const storxRoot = await adapter.ensureFolder("StorX");
  const projectsFolder = await adapter.ensureFolder("projects", storxRoot.id);
  const projectFolder = await adapter.ensureFolder(`project_${projectId}`, projectsFolder.id);

  const [databaseFolder, storageFolder, systemFolder] = await Promise.all([
    adapter.ensureFolder("database", projectFolder.id),
    adapter.ensureFolder("storage", projectFolder.id),
    adapter.ensureFolder("system", projectFolder.id),
  ]);

  const [tablesFolder, journalFolder] = await Promise.all([
    adapter.ensureFolder("tables", databaseFolder.id),
    adapter.ensureFolder("journal", databaseFolder.id),
  ]);

  const now = new Date().toISOString();

  const ensureJsonFile = async (name: string, parentId: string, initial: unknown) => {
    const existing = await adapter.findFile(name, parentId);
    if (existing) return existing;
    return adapter.uploadFile(
      name,
      parentId,
      JSON.stringify(initial, null, 2),
      "application/json"
    );
  };

  const [catalogFile, storageIndexFile, configFile, metadataFile] = await Promise.all([
    ensureJsonFile("catalog.json", databaseFolder.id, {
      projectId,
      version: 1,
      tables: {},
      updatedAt: now,
    }),
    ensureJsonFile("index.json", storageFolder.id, {
      version: 1,
      buckets: {},
      files: {},
      updatedAt: now,
    }),
    ensureJsonFile("config.json", systemFolder.id, {
      projectId,
      name: projectName,
      engineVersion: "1.0.0",
      createdAt: now,
    }),
    ensureJsonFile("metadata.json", systemFolder.id, {
      projectId,
      storageMode: adapter.mode,
      initializedAt: now,
    }),
  ]);

  return {
    rootFolderId: storxRoot.id,
    projectFolderId: projectFolder.id,
    databaseFolderId: databaseFolder.id,
    tablesFolderId: tablesFolder.id,
    journalFolderId: journalFolder.id,
    catalogFileId: catalogFile.id,
    storageFolderId: storageFolder.id,
    storageIndexFileId: storageIndexFile.id,
    systemFolderId: systemFolder.id,
    configFileId: configFile.id,
    metadataFileId: metadataFile.id,
  };
}
