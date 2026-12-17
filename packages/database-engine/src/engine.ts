import crypto from "node:crypto";
import {
  CatalogTableEntry,
  ColumnDefinition,
  DatabaseCatalog,
  DriveProjectFolderIds,
  ManifestPageEntry,
  PageFile,
  StoredRecord,
  StorXError,
  TableManifest,
  TableSchema,
} from "@storx/shared";
import { DriveAdapter } from "@storx/drive-adapter";
import { Coordinator, TransactionManager } from "@storx/transaction-manager";
import { applyRecordUpdate, buildInsertRecord } from "./schema-validator.js";

export interface DatabaseEngineOptions {
  maxRecordsPerPage?: number;
  maxPageBytes?: number;
  pageReadConcurrency?: number;
}

export interface TableDetails {
  schema: TableSchema;
  manifest: TableManifest;
}

export interface PrimaryKeyIndex {
  version: number;
  entries: Record<string, string>; // pkValue -> pageId
}

export interface UniqueIndex {
  column: string;
  entries: Record<string, string>; // serializedValue -> pkValue
}

function sha256(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

export class DatabaseEngine {
  private readonly maxRecordsPerPage: number;
  private readonly maxPageBytes: number;
  private readonly pageReadConcurrency: number;

  constructor(
    private readonly coordinator: Coordinator,
    private readonly txManager: TransactionManager,
    options: DatabaseEngineOptions = {}
  ) {
    this.maxRecordsPerPage = options.maxRecordsPerPage ?? 200;
    this.maxPageBytes = options.maxPageBytes ?? 256 * 1024;
    this.pageReadConcurrency = options.pageReadConcurrency ?? 6;
  }

  private async getCatalog(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds
  ): Promise<DatabaseCatalog> {
    const cacheKey = `db:${projectId}:catalog`;
    const cached = await this.coordinator.getCache<DatabaseCatalog>(cacheKey);
    if (cached) return cached;

    const buf = await drive.downloadFile(folders.catalogFileId);
    const catalog = JSON.parse(buf.toString("utf8")) as DatabaseCatalog;
    await this.coordinator.setCache(cacheKey, catalog, 300, catalog.version);
    return catalog;
  }

  private async saveCatalog(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    catalog: DatabaseCatalog
  ): Promise<void> {
    catalog.version += 1;
    catalog.updatedAt = new Date().toISOString();
    await drive.updateFile(
      folders.catalogFileId,
      JSON.stringify(catalog, null, 2),
      "application/json"
    );
    await this.coordinator.setCache(`db:${projectId}:catalog`, catalog, 300, catalog.version);
  }

  private async getTableEntry(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string
  ): Promise<CatalogTableEntry> {
    const catalog = await this.getCatalog(drive, projectId, folders);
    const entry = catalog.tables[tableName];
    if (!entry) {
      throw new StorXError("TABLE_NOT_FOUND", `Table '${tableName}' does not exist`, 404);
    }
    return entry;
  }

  async getSchema(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string
  ): Promise<TableSchema> {
    const cacheKey = `db:${projectId}:schema:${tableName}`;
    const cached = await this.coordinator.getCache<TableSchema>(cacheKey);
    if (cached) return cached;

    const entry = await this.getTableEntry(drive, projectId, folders, tableName);
    const buf = await drive.downloadFile(entry.schemaFileId);
    const schema = JSON.parse(buf.toString("utf8")) as TableSchema;
    await this.coordinator.setCache(cacheKey, schema, 300, schema.version);
    return schema;
  }

  async getManifest(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string
  ): Promise<TableManifest> {
    const cacheKey = `db:${projectId}:manifest:${tableName}`;
    const cached = await this.coordinator.getCache<TableManifest>(cacheKey);
    if (cached) return cached;

    const entry = await this.getTableEntry(drive, projectId, folders, tableName);
    const buf = await drive.downloadFile(entry.manifestFileId);
    const manifest = JSON.parse(buf.toString("utf8")) as TableManifest;
    await this.coordinator.setCache(cacheKey, manifest, 300, manifest.currentVersion);
    return manifest;
  }

  private async getPrimaryKeyIndex(
    drive: DriveAdapter,
    projectId: string,
    tableName: string,
    manifest: TableManifest
  ): Promise<PrimaryKeyIndex | null> {
    const pkIndexFileId = manifest.indexes.pk;
    if (!pkIndexFileId) return null;

    const cacheKey = `db:${projectId}:idx:${tableName}:pk`;
    const cached = await this.coordinator.getCache<PrimaryKeyIndex>(cacheKey);
    if (cached) return cached;

    const idx = JSON.parse(
      (await drive.downloadFile(pkIndexFileId)).toString("utf8")
    ) as PrimaryKeyIndex;
    await this.coordinator.setCache(cacheKey, idx, 300, manifest.currentVersion);
    return idx;
  }

  private async getUniqueIndex(
    drive: DriveAdapter,
    projectId: string,
    tableName: string,
    colName: string,
    manifest: TableManifest
  ): Promise<{ fileId: string; idx: UniqueIndex } | null> {
    const fileId = manifest.indexes[`unique:${colName}`];
    if (!fileId) return null;

    const cacheKey = `db:${projectId}:idx:${tableName}:unique:${colName}`;
    const cached = await this.coordinator.getCache<UniqueIndex>(cacheKey);
    if (cached) return { fileId, idx: cached };

    const idx = JSON.parse((await drive.downloadFile(fileId)).toString("utf8")) as UniqueIndex;
    await this.coordinator.setCache(cacheKey, idx, 300, manifest.currentVersion);
    return { fileId, idx };
  }

  async loadPage(
    drive: DriveAdapter,
    projectId: string,
    pageEntry: ManifestPageEntry
  ): Promise<PageFile> {
    const cacheKey = `db:${projectId}:page:${pageEntry.driveFileId}`;
    const cached = await this.coordinator.getCache<PageFile>(cacheKey);
    if (cached) return cached;

    const buf = await drive.downloadFile(pageEntry.driveFileId);
    const raw = buf.toString("utf8");
    if (pageEntry.checksum && sha256(raw) !== pageEntry.checksum) {
      throw new StorXError(
        "INTERNAL_ERROR",
        `Page integrity checksum mismatch for '${pageEntry.pageId}'`,
        500
      );
    }
    const page = JSON.parse(raw) as PageFile;
    await this.coordinator.setCache(cacheKey, page, 300, pageEntry.version);
    return page;
  }

  async loadPagesBounded(
    drive: DriveAdapter,
    projectId: string,
    pageEntries: ManifestPageEntry[]
  ): Promise<PageFile[]> {
    if (pageEntries.length === 0) return [];
    if (pageEntries.length <= this.pageReadConcurrency) {
      return Promise.all(pageEntries.map((p) => this.loadPage(drive, projectId, p)));
    }

    const results: PageFile[] = new Array(pageEntries.length);
    let nextIdx = 0;
    const workers = Array.from({ length: this.pageReadConcurrency }, async () => {
      while (nextIdx < pageEntries.length) {
        const idx = nextIdx++;
        results[idx] = await this.loadPage(drive, projectId, pageEntries[idx]!);
      }
    });
    await Promise.all(workers);
    return results;
  }

  async listTables(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds
  ): Promise<TableDetails[]> {
    const catalog = await this.getCatalog(drive, projectId, folders);
    return Promise.all(
      Object.keys(catalog.tables).map(async (tableName) => {
        const [schema, manifest] = await Promise.all([
          this.getSchema(drive, projectId, folders, tableName),
          this.getManifest(drive, projectId, folders, tableName),
        ]);
        return { schema, manifest };
      })
    );
  }

  async getTable(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string
  ): Promise<TableDetails> {
    const [schema, manifest] = await Promise.all([
      this.getSchema(drive, projectId, folders, tableName),
      this.getManifest(drive, projectId, folders, tableName),
    ]);
    return { schema, manifest };
  }

  async createTable(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    input: { name: string; primaryKey: string; columns: ColumnDefinition[] }
  ): Promise<TableDetails> {
    return this.txManager.runWrite(
      drive,
      projectId,
      folders,
      input.name,
      "CREATE_TABLE",
      undefined,
      async (ctx) => {
        const catalog = await this.getCatalog(drive, projectId, folders);
        if (catalog.tables[input.name]) {
          throw new StorXError("TABLE_ALREADY_EXISTS", `Table '${input.name}' already exists`, 409);
        }
        if (!input.columns.some((c) => c.name === input.primaryKey)) {
          throw new StorXError(
            "SCHEMA_VIOLATION",
            `Primary key '${input.primaryKey}' must be one of the table columns`,
            400
          );
        }

        const now = new Date().toISOString();
        const tableFolder = await drive.ensureFolder(input.name, folders.tablesFolderId);
        const [pagesFolder, indexesFolder] = await Promise.all([
          drive.ensureFolder("pages", tableFolder.id),
          drive.ensureFolder("indexes", tableFolder.id),
        ]);

        const schema: TableSchema = {
          name: input.name,
          version: 1,
          primaryKey: input.primaryKey,
          columns: input.columns.map((c) =>
            c.name === input.primaryKey ? { ...c, nullable: false, unique: true } : c
          ),
          createdAt: now,
          updatedAt: now,
        };

        const pkIndex: PrimaryKeyIndex = { version: 1, entries: {} };
        const pkIndexFile = await drive.uploadFile(
          "pk.json",
          indexesFolder.id,
          JSON.stringify(pkIndex),
          "application/json"
        );
        ctx.registerCreatedFile(pkIndexFile.id);

        const indexes: Record<string, string> = { pk: pkIndexFile.id };

        for (const col of schema.columns) {
          if (col.unique && col.name !== schema.primaryKey) {
            const uIdx: UniqueIndex = { column: col.name, entries: {} };
            const f = await drive.uploadFile(
              `unique_${col.name}.json`,
              indexesFolder.id,
              JSON.stringify(uIdx),
              "application/json"
            );
            ctx.registerCreatedFile(f.id);
            indexes[`unique:${col.name}`] = f.id;
          }
        }

        const manifest: TableManifest = {
          table: input.name,
          schemaVersion: 1,
          currentVersion: 1,
          totalRecords: 0,
          pages: [],
          indexes,
          updatedAt: now,
        };

        const [schemaFile, manifestFile] = await Promise.all([
          drive.uploadFile(
            "schema.json",
            tableFolder.id,
            JSON.stringify(schema, null, 2),
            "application/json"
          ),
          drive.uploadFile(
            "manifest.json",
            tableFolder.id,
            JSON.stringify(manifest, null, 2),
            "application/json"
          ),
        ]);
        ctx.registerCreatedFile(schemaFile.id);
        ctx.registerCreatedFile(manifestFile.id);

        catalog.tables[input.name] = {
          name: input.name,
          folderId: tableFolder.id,
          schemaFileId: schemaFile.id,
          manifestFileId: manifestFile.id,
          pagesFolderId: pagesFolder.id,
          indexesFolderId: indexesFolder.id,
          createdAt: now,
        };

        await this.saveCatalog(drive, projectId, folders, catalog);
        ctx.setTargetManifestVersion(1);

        return {
          result: { schema, manifest },
          previousVersion: 0,
          targetVersion: 1,
        };
      }
    );
  }

  async alterTable(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    changes: {
      renameTo?: string;
      addColumns?: ColumnDefinition[];
      removeColumns?: string[];
    }
  ): Promise<TableDetails> {
    return this.txManager.runWrite(
      drive,
      projectId,
      folders,
      tableName,
      "ALTER_TABLE",
      undefined,
      async (ctx) => {
        const catalog = await this.getCatalog(drive, projectId, folders);
        const entry = catalog.tables[tableName];
        if (!entry) {
          throw new StorXError("TABLE_NOT_FOUND", `Table '${tableName}' does not exist`, 404);
        }

        const [schema, manifest] = await Promise.all([
          this.getSchema(drive, projectId, folders, tableName),
          this.getManifest(drive, projectId, folders, tableName),
        ]);
        const prevVersion = manifest.currentVersion;

        if (changes.addColumns) {
          for (const col of changes.addColumns) {
            if (schema.columns.some((c) => c.name === col.name)) {
              throw new StorXError(
                "COLUMN_ALREADY_EXISTS",
                `Column '${col.name}' already exists`,
                409
              );
            }
            schema.columns.push(col);
            if (col.unique) {
              const uIdx: UniqueIndex = { column: col.name, entries: {} };
              const f = await drive.uploadFile(
                `unique_${col.name}.json`,
                entry.indexesFolderId,
                JSON.stringify(uIdx),
                "application/json"
              );
              ctx.registerCreatedFile(f.id);
              manifest.indexes[`unique:${col.name}`] = f.id;
            }
          }
        }

        if (changes.removeColumns) {
          for (const colName of changes.removeColumns) {
            if (colName === schema.primaryKey) {
              throw new StorXError("SCHEMA_VIOLATION", "Cannot remove primary key column", 400);
            }
            schema.columns = schema.columns.filter((c) => c.name !== colName);
            delete manifest.indexes[`unique:${colName}`];
          }
        }

        if (changes.renameTo && changes.renameTo !== tableName) {
          if (catalog.tables[changes.renameTo]) {
            throw new StorXError(
              "TABLE_ALREADY_EXISTS",
              `Table '${changes.renameTo}' already exists`,
              409
            );
          }
          schema.name = changes.renameTo;
          manifest.table = changes.renameTo;
          delete catalog.tables[tableName];
          catalog.tables[changes.renameTo] = { ...entry, name: changes.renameTo };
        }

        const now = new Date().toISOString();
        schema.version += 1;
        schema.updatedAt = now;
        manifest.schemaVersion = schema.version;
        manifest.currentVersion += 1;
        manifest.updatedAt = now;

        await Promise.all([
          drive.updateFile(entry.schemaFileId, JSON.stringify(schema, null, 2), "application/json"),
          drive.updateFile(
            entry.manifestFileId,
            JSON.stringify(manifest, null, 2),
            "application/json"
          ),
        ]);
        await this.saveCatalog(drive, projectId, folders, catalog);
        ctx.setTargetManifestVersion(manifest.currentVersion);

        return {
          result: { schema, manifest },
          previousVersion: prevVersion,
          targetVersion: manifest.currentVersion,
        };
      }
    );
  }

  async dropTable(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string
  ): Promise<void> {
    await this.txManager.runWrite(
      drive,
      projectId,
      folders,
      tableName,
      "DROP_TABLE",
      undefined,
      async () => {
        const catalog = await this.getCatalog(drive, projectId, folders);
        const entry = catalog.tables[tableName];
        if (!entry) {
          throw new StorXError("TABLE_NOT_FOUND", `Table '${tableName}' does not exist`, 404);
        }
        delete catalog.tables[tableName];
        await this.saveCatalog(drive, projectId, folders, catalog);
        await drive.deleteFile(entry.folderId);
        return { result: undefined, previousVersion: 0, targetVersion: 0 };
      }
    );
  }

  async readAllRecords(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string
  ): Promise<StoredRecord[]> {
    const manifest = await this.getManifest(drive, projectId, folders, tableName);
    if (manifest.pages.length === 0) return [];
    const pages = await this.loadPagesBounded(drive, projectId, manifest.pages);
    return pages.flatMap((p) => p.records);
  }

  async readPageSlice(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    offset: number,
    limit: number
  ): Promise<{ records: StoredRecord[]; total: number }> {
    const manifest = await this.getManifest(drive, projectId, folders, tableName);
    const total = manifest.totalRecords;
    if (manifest.pages.length === 0 || offset >= total || limit <= 0) {
      return { records: [], total };
    }

    const neededPages: Array<{ entry: ManifestPageEntry; skipInPage: number }> = [];
    let cursor = 0;
    const end = offset + limit;

    for (const pageEntry of manifest.pages) {
      const pageEnd = cursor + pageEntry.recordCount;
      if (pageEnd > offset && cursor < end) {
        neededPages.push({
          entry: pageEntry,
          skipInPage: Math.max(0, offset - cursor),
        });
      }
      cursor = pageEnd;
      if (cursor >= end) break;
    }

    const loaded = await this.loadPagesBounded(
      drive,
      projectId,
      neededPages.map((n) => n.entry)
    );

    const out: StoredRecord[] = [];
    for (let i = 0; i < loaded.length; i++) {
      const page = loaded[i]!;
      const skip = neededPages[i]!.skipInPage;
      for (let r = skip; r < page.records.length && out.length < limit; r++) {
        out.push(page.records[r]!);
      }
    }

    return { records: out, total };
  }

  async readRecordByPk(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    pkValue: string
  ): Promise<StoredRecord | null> {
    const [schema, manifest] = await Promise.all([
      this.getSchema(drive, projectId, folders, tableName),
      this.getManifest(drive, projectId, folders, tableName),
    ]);
    const pkIdx = await this.getPrimaryKeyIndex(drive, projectId, tableName, manifest);
    if (!pkIdx) {
      const all = await this.readAllRecords(drive, projectId, folders, tableName);
      return all.find((r) => String(r[schema.primaryKey]) === pkValue) ?? null;
    }

    const pageId = pkIdx.entries[pkValue];
    if (!pageId) return null;
    const pageEntry = manifest.pages.find((p) => p.pageId === pageId);
    if (!pageEntry) return null;
    const page = await this.loadPage(drive, projectId, pageEntry);
    return page.records.find((r) => String(r[schema.primaryKey]) === pkValue) ?? null;
  }

  async readRecordByUnique(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    colName: string,
    value: string
  ): Promise<StoredRecord | null> {
    const manifest = await this.getManifest(drive, projectId, folders, tableName);
    const uIdx = await this.getUniqueIndex(drive, projectId, tableName, colName, manifest);
    if (!uIdx) return null;

    const pkVal = uIdx.idx.entries[value];
    if (!pkVal) return null;
    return this.readRecordByPk(drive, projectId, folders, tableName, pkVal);
  }

  async resolvePksByUnique(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    colName: string,
    value: string
  ): Promise<string[] | null> {
    const manifest = await this.getManifest(drive, projectId, folders, tableName);
    const uIdx = await this.getUniqueIndex(drive, projectId, tableName, colName, manifest);
    if (!uIdx) return null;
    const pkVal = uIdx.idx.entries[value];
    return pkVal ? [pkVal] : [];
  }

  async insertRecords(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    inputs: Record<string, unknown>[],
    idempotencyKey?: string
  ): Promise<StoredRecord[]> {
    return this.txManager.runWrite(
      drive,
      projectId,
      folders,
      tableName,
      "INSERT",
      idempotencyKey,
      async (ctx) => {
        const [entry, schema, manifest] = await Promise.all([
          this.getTableEntry(drive, projectId, folders, tableName),
          this.getSchema(drive, projectId, folders, tableName),
          this.getManifest(drive, projectId, folders, tableName),
        ]);
        const prevVersion = manifest.currentVersion;

        const pkIdxFileId = manifest.indexes.pk!;
        const pkIdxRaw = await this.getPrimaryKeyIndex(drive, projectId, tableName, manifest);
        const pkIdx: PrimaryKeyIndex = pkIdxRaw
          ? { version: pkIdxRaw.version, entries: { ...pkIdxRaw.entries } }
          : { version: 1, entries: {} };

        const uniqueIndexes = new Map<string, { fileId: string; idx: UniqueIndex }>();
        await Promise.all(
          Object.entries(manifest.indexes)
            .filter(([k]) => k.startsWith("unique:"))
            .map(async ([k, fileId]) => {
              const colName = k.slice("unique:".length);
              const loaded = await this.getUniqueIndex(drive, projectId, tableName, colName, manifest);
              if (loaded) {
                uniqueIndexes.set(colName, {
                  fileId,
                  idx: { column: colName, entries: { ...loaded.idx.entries } },
                });
              }
            })
        );

        const newRecords = inputs.map((inp) => buildInsertRecord(schema, inp));

        for (const rec of newRecords) {
          const pkVal = String(rec[schema.primaryKey]);
          if (pkIdx.entries[pkVal]) {
            throw new StorXError(
              "UNIQUE_VIOLATION",
              `Duplicate primary key '${pkVal}' in table '${tableName}'`,
              409
            );
          }
          for (const [colName, { idx }] of uniqueIndexes.entries()) {
            const val = rec[colName];
            if (val !== null && val !== undefined) {
              const key = String(val);
              if (idx.entries[key]) {
                throw new StorXError(
                  "UNIQUE_VIOLATION",
                  `Duplicate value '${key}' for unique column '${colName}'`,
                  409
                );
              }
            }
          }
          pkIdx.entries[pkVal] = "__pending__";
          for (const [colName, { idx }] of uniqueIndexes.entries()) {
            const val = rec[colName];
            if (val !== null && val !== undefined) {
              idx.entries[String(val)] = pkVal;
            }
          }
        }

        const updatedPages = [...manifest.pages];
        const supersededPageFileIds: string[] = [];
        let remaining = [...newRecords];

        if (updatedPages.length > 0) {
          const lastEntry = updatedPages[updatedPages.length - 1]!;
          if (
            lastEntry.recordCount < this.maxRecordsPerPage &&
            lastEntry.byteSize < this.maxPageBytes
          ) {
            const lastPage = await this.loadPage(drive, projectId, lastEntry);
            const capacity = this.maxRecordsPerPage - lastPage.records.length;
            const batch = remaining.splice(0, capacity);
            const nextVersion = lastEntry.version + 1;
            const nextPage: PageFile = {
              pageId: lastPage.pageId,
              table: tableName,
              version: nextVersion,
              records: [...lastPage.records, ...batch],
              createdAt: new Date().toISOString(),
            };
            const json = JSON.stringify(nextPage);
            const uploaded = await drive.uploadFile(
              `${lastPage.pageId}_v${nextVersion}.json`,
              entry.pagesFolderId,
              json,
              "application/json"
            );
            ctx.registerCreatedFile(uploaded.id);
            supersededPageFileIds.push(lastEntry.driveFileId);
            for (const rec of batch) {
              pkIdx.entries[String(rec[schema.primaryKey])] = lastPage.pageId;
            }
            updatedPages[updatedPages.length - 1] = {
              pageId: lastPage.pageId,
              driveFileId: uploaded.id,
              version: nextVersion,
              recordCount: nextPage.records.length,
              byteSize: Buffer.byteLength(json, "utf8"),
              checksum: sha256(json),
            };
          }
        }

        let nextPageNum = updatedPages.length + 1;
        while (remaining.length > 0) {
          const batch = remaining.splice(0, this.maxRecordsPerPage);
          const pageId = `page_${String(nextPageNum).padStart(3, "0")}`;
          nextPageNum++;
          const page: PageFile = {
            pageId,
            table: tableName,
            version: 1,
            records: batch,
            createdAt: new Date().toISOString(),
          };
          const json = JSON.stringify(page);
          const uploaded = await drive.uploadFile(
            `${pageId}_v1.json`,
            entry.pagesFolderId,
            json,
            "application/json"
          );
          ctx.registerCreatedFile(uploaded.id);
          for (const rec of batch) {
            pkIdx.entries[String(rec[schema.primaryKey])] = pageId;
          }
          updatedPages.push({
            pageId,
            driveFileId: uploaded.id,
            version: 1,
            recordCount: batch.length,
            byteSize: Buffer.byteLength(json, "utf8"),
            checksum: sha256(json),
          });
        }

        manifest.pages = updatedPages;
        manifest.totalRecords += newRecords.length;
        manifest.currentVersion += 1;
        manifest.updatedAt = new Date().toISOString();
        ctx.setTargetManifestVersion(manifest.currentVersion);

        await Promise.all([
          drive.updateFile(pkIdxFileId, JSON.stringify(pkIdx), "application/json"),
          ...Array.from(uniqueIndexes.values()).map(({ fileId, idx }) =>
            drive.updateFile(fileId, JSON.stringify(idx), "application/json")
          ),
        ]);

        await drive.updateFile(
          entry.manifestFileId,
          JSON.stringify(manifest, null, 2),
          "application/json"
        );

        await Promise.all(
          supersededPageFileIds.map((oldId) => drive.deleteFile(oldId).catch(() => {}))
        );

        return {
          result: newRecords,
          previousVersion: prevVersion,
          targetVersion: manifest.currentVersion,
        };
      }
    );
  }

  async updateRecords(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    predicate: (record: StoredRecord) => boolean,
    patch: Record<string, unknown>,
    idempotencyKey?: string,
    targetPks?: string[]
  ): Promise<StoredRecord[]> {
    return this.txManager.runWrite(
      drive,
      projectId,
      folders,
      tableName,
      "UPDATE",
      idempotencyKey,
      async (ctx) => {
        const [entry, schema, manifest] = await Promise.all([
          this.getTableEntry(drive, projectId, folders, tableName),
          this.getSchema(drive, projectId, folders, tableName),
          this.getManifest(drive, projectId, folders, tableName),
        ]);
        const prevVersion = manifest.currentVersion;

        if (targetPks && targetPks.length === 0) {
          return { result: [], previousVersion: prevVersion, targetVersion: prevVersion };
        }

        // Only load unique indexes for columns actually being modified
        const uniqueIndexes = new Map<string, { fileId: string; idx: UniqueIndex }>();
        await Promise.all(
          Object.entries(manifest.indexes)
            .filter(([k]) => {
              if (!k.startsWith("unique:")) return false;
              const colName = k.slice("unique:".length);
              return colName in patch;
            })
            .map(async ([k, fileId]) => {
              const colName = k.slice("unique:".length);
              const loaded = await this.getUniqueIndex(drive, projectId, tableName, colName, manifest);
              if (loaded) {
                uniqueIndexes.set(colName, {
                  fileId,
                  idx: { column: colName, entries: { ...loaded.idx.entries } },
                });
              }
            })
        );

        let targetPageIds: Set<string> | null = null;
        if (targetPks && targetPks.length > 0) {
          const pkIdx = await this.getPrimaryKeyIndex(drive, projectId, tableName, manifest);
          if (pkIdx) {
            targetPageIds = new Set<string>();
            for (const pk of targetPks) {
              const pageId = pkIdx.entries[pk];
              if (pageId) targetPageIds.add(pageId);
            }
            if (targetPageIds.size === 0) {
              return { result: [], previousVersion: prevVersion, targetVersion: prevVersion };
            }
          }
        }

        const updatedRecords: StoredRecord[] = [];
        const nextPages: ManifestPageEntry[] = [];
        const supersededPageFileIds: string[] = [];

        const pagesToInspect = targetPageIds
          ? manifest.pages.filter((p) => targetPageIds!.has(p.pageId))
          : manifest.pages;
        const loadedPages = await this.loadPagesBounded(drive, projectId, pagesToInspect);
        const loadedByPageId = new Map<string, PageFile>();
        for (const p of loadedPages) loadedByPageId.set(p.pageId, p);

        for (const pageEntry of manifest.pages) {
          const page = loadedByPageId.get(pageEntry.pageId);
          if (!page) {
            nextPages.push(pageEntry);
            continue;
          }

          let modified = false;
          const nextRecords = page.records.map((rec) => {
            if (!predicate(rec)) return rec;
            modified = true;
            const nextRec = applyRecordUpdate(schema, rec, patch);
            const pkVal = String(nextRec[schema.primaryKey]);
            for (const [colName, { idx }] of uniqueIndexes.entries()) {
              const oldVal = rec[colName];
              const newVal = nextRec[colName];
              if (oldVal !== newVal) {
                if (oldVal !== null && oldVal !== undefined) {
                  delete idx.entries[String(oldVal)];
                }
                if (newVal !== null && newVal !== undefined) {
                  const key = String(newVal);
                  if (idx.entries[key] && idx.entries[key] !== pkVal) {
                    throw new StorXError(
                      "UNIQUE_VIOLATION",
                      `Duplicate value '${key}' for unique column '${colName}'`,
                      409
                    );
                  }
                  idx.entries[key] = pkVal;
                }
              }
            }
            updatedRecords.push(nextRec);
            return nextRec;
          });

          if (!modified) {
            nextPages.push(pageEntry);
            continue;
          }

          const nextVersion = pageEntry.version + 1;
          const nextPage: PageFile = {
            pageId: page.pageId,
            table: tableName,
            version: nextVersion,
            records: nextRecords,
            createdAt: new Date().toISOString(),
          };
          const json = JSON.stringify(nextPage);
          const uploaded = await drive.uploadFile(
            `${page.pageId}_v${nextVersion}.json`,
            entry.pagesFolderId,
            json,
            "application/json"
          );
          ctx.registerCreatedFile(uploaded.id);
          supersededPageFileIds.push(pageEntry.driveFileId);
          nextPages.push({
            pageId: page.pageId,
            driveFileId: uploaded.id,
            version: nextVersion,
            recordCount: nextRecords.length,
            byteSize: Buffer.byteLength(json, "utf8"),
            checksum: sha256(json),
          });
        }

        if (updatedRecords.length === 0) {
          return {
            result: [],
            previousVersion: prevVersion,
            targetVersion: prevVersion,
          };
        }

        manifest.pages = nextPages;
        manifest.currentVersion += 1;
        manifest.updatedAt = new Date().toISOString();
        ctx.setTargetManifestVersion(manifest.currentVersion);

        if (uniqueIndexes.size > 0) {
          await Promise.all(
            Array.from(uniqueIndexes.values()).map(({ fileId, idx }) =>
              drive.updateFile(fileId, JSON.stringify(idx), "application/json")
            )
          );
        }
        await drive.updateFile(
          entry.manifestFileId,
          JSON.stringify(manifest, null, 2),
          "application/json"
        );

        await Promise.all(
          supersededPageFileIds.map((oldId) => drive.deleteFile(oldId).catch(() => {}))
        );

        return {
          result: updatedRecords,
          previousVersion: prevVersion,
          targetVersion: manifest.currentVersion,
        };
      }
    );
  }

  async deleteRecords(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    predicate: (record: StoredRecord) => boolean,
    idempotencyKey?: string,
    targetPks?: string[]
  ): Promise<StoredRecord[]> {
    return this.txManager.runWrite(
      drive,
      projectId,
      folders,
      tableName,
      "DELETE",
      idempotencyKey,
      async (ctx) => {
        const [entry, schema, manifest] = await Promise.all([
          this.getTableEntry(drive, projectId, folders, tableName),
          this.getSchema(drive, projectId, folders, tableName),
          this.getManifest(drive, projectId, folders, tableName),
        ]);
        const prevVersion = manifest.currentVersion;

        if (targetPks && targetPks.length === 0) {
          return { result: [], previousVersion: prevVersion, targetVersion: prevVersion };
        }

        const pkIdxFileId = manifest.indexes.pk!;
        const pkIdxRaw = await this.getPrimaryKeyIndex(drive, projectId, tableName, manifest);
        const pkIdx: PrimaryKeyIndex = pkIdxRaw
          ? { version: pkIdxRaw.version, entries: { ...pkIdxRaw.entries } }
          : { version: 1, entries: {} };

        let targetPageIds: Set<string> | null = null;
        if (targetPks && targetPks.length > 0) {
          targetPageIds = new Set<string>();
          for (const pk of targetPks) {
            const pageId = pkIdx.entries[pk];
            if (pageId) targetPageIds.add(pageId);
          }
          if (targetPageIds.size === 0) {
            return { result: [], previousVersion: prevVersion, targetVersion: prevVersion };
          }
        }

        const uniqueIndexes = new Map<string, { fileId: string; idx: UniqueIndex }>();
        await Promise.all(
          Object.entries(manifest.indexes)
            .filter(([k]) => k.startsWith("unique:"))
            .map(async ([k, fileId]) => {
              const colName = k.slice("unique:".length);
              const loaded = await this.getUniqueIndex(drive, projectId, tableName, colName, manifest);
              if (loaded) {
                uniqueIndexes.set(colName, {
                  fileId,
                  idx: { column: colName, entries: { ...loaded.idx.entries } },
                });
              }
            })
        );

        const deletedRecords: StoredRecord[] = [];
        const nextPages: ManifestPageEntry[] = [];
        const supersededPageFileIds: string[] = [];

        const pagesToInspect = targetPageIds
          ? manifest.pages.filter((p) => targetPageIds!.has(p.pageId))
          : manifest.pages;
        const loadedPages = await this.loadPagesBounded(drive, projectId, pagesToInspect);
        const loadedByPageId = new Map<string, PageFile>();
        for (const p of loadedPages) loadedByPageId.set(p.pageId, p);

        for (const pageEntry of manifest.pages) {
          const page = loadedByPageId.get(pageEntry.pageId);
          if (!page) {
            nextPages.push(pageEntry);
            continue;
          }

          const kept: StoredRecord[] = [];
          let removedAny = false;

          for (const rec of page.records) {
            if (predicate(rec)) {
              removedAny = true;
              deletedRecords.push(rec);
              const pkVal = String(rec[schema.primaryKey]);
              delete pkIdx.entries[pkVal];
              for (const [colName, { idx }] of uniqueIndexes.entries()) {
                const val = rec[colName];
                if (val !== null && val !== undefined) {
                  delete idx.entries[String(val)];
                }
              }
            } else {
              kept.push(rec);
            }
          }

          if (!removedAny) {
            nextPages.push(pageEntry);
            continue;
          }

          if (kept.length === 0) {
            supersededPageFileIds.push(pageEntry.driveFileId);
            continue;
          }

          const nextVersion = pageEntry.version + 1;
          const nextPage: PageFile = {
            pageId: page.pageId,
            table: tableName,
            version: nextVersion,
            records: kept,
            createdAt: new Date().toISOString(),
          };
          const json = JSON.stringify(nextPage);
          const uploaded = await drive.uploadFile(
            `${page.pageId}_v${nextVersion}.json`,
            entry.pagesFolderId,
            json,
            "application/json"
          );
          ctx.registerCreatedFile(uploaded.id);
          supersededPageFileIds.push(pageEntry.driveFileId);
          nextPages.push({
            pageId: page.pageId,
            driveFileId: uploaded.id,
            version: nextVersion,
            recordCount: kept.length,
            byteSize: Buffer.byteLength(json, "utf8"),
            checksum: sha256(json),
          });
        }

        if (deletedRecords.length === 0) {
          return {
            result: [],
            previousVersion: prevVersion,
            targetVersion: prevVersion,
          };
        }

        manifest.pages = nextPages;
        manifest.totalRecords = Math.max(0, manifest.totalRecords - deletedRecords.length);
        manifest.currentVersion += 1;
        manifest.updatedAt = new Date().toISOString();
        ctx.setTargetManifestVersion(manifest.currentVersion);

        await Promise.all([
          drive.updateFile(pkIdxFileId, JSON.stringify(pkIdx), "application/json"),
          ...Array.from(uniqueIndexes.values()).map(({ fileId, idx }) =>
            drive.updateFile(fileId, JSON.stringify(idx), "application/json")
          ),
        ]);
        await drive.updateFile(
          entry.manifestFileId,
          JSON.stringify(manifest, null, 2),
          "application/json"
        );

        await Promise.all(
          supersededPageFileIds.map((oldId) => drive.deleteFile(oldId).catch(() => {}))
        );

        return {
          result: deletedRecords,
          previousVersion: prevVersion,
          targetVersion: manifest.currentVersion,
        };
      }
    );
  }
}
