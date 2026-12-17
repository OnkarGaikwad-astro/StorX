import { performance } from "node:perf_hooks";
import crypto from "node:crypto";
import { describe, it, expect } from "vitest";
import { DatabaseEngine } from "@storx/database-engine";
import { DriveAdapter, DriveFileMetadata, provisionProjectFolders } from "@storx/drive-adapter";
import { QueryEngine } from "@storx/query-engine";
import { InMemoryCoordinator, TransactionManager } from "@storx/transaction-manager";
import { StorXError } from "@storx/shared";

class BenchMemoryDriveAdapter implements DriveAdapter {
  public readonly mode = "local_sandbox" as const;
  private files = new Map<string, { meta: DriveFileMetadata; content: Buffer }>();
  private children = new Map<string, Set<string>>();
  public counts = {
    ensureFolder: 0,
    findFolder: 0,
    findFile: 0,
    listFiles: 0,
    uploadFile: 0,
    updateFile: 0,
    downloadFile: 0,
    deleteFile: 0,
    getFileMetadata: 0,
  };

  resetCounts() {
    for (const k of Object.keys(this.counts) as Array<keyof typeof this.counts>) {
      this.counts[k] = 0;
    }
  }

  totalCalls() {
    return Object.values(this.counts).reduce((a, b) => a + b, 0);
  }

  async ensureFolder(name: string, parentId = "root"): Promise<DriveFileMetadata> {
    this.counts.ensureFolder++;
    const existing = await this.findFolderInternal(name, parentId);
    if (existing) return existing;
    const id = `dir_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const meta: DriveFileMetadata = {
      id,
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parentId],
      size: 0,
      createdTime: now,
      modifiedTime: now,
    };
    this.files.set(id, { meta, content: Buffer.alloc(0) });
    if (!this.children.has(parentId)) this.children.set(parentId, new Set());
    this.children.get(parentId)!.add(id);
    return meta;
  }

  private async findFolderInternal(name: string, parentId = "root"): Promise<DriveFileMetadata | null> {
    const ids = this.children.get(parentId);
    if (!ids) return null;
    for (const id of ids) {
      const f = this.files.get(id);
      if (f && f.meta.mimeType === "application/vnd.google-apps.folder" && f.meta.name === name) {
        return f.meta;
      }
    }
    return null;
  }

  async findFolder(name: string, parentId = "root"): Promise<DriveFileMetadata | null> {
    this.counts.findFolder++;
    return this.findFolderInternal(name, parentId);
  }

  async findFile(name: string, parentId: string): Promise<DriveFileMetadata | null> {
    this.counts.findFile++;
    const ids = this.children.get(parentId);
    if (!ids) return null;
    for (const id of ids) {
      const f = this.files.get(id);
      if (f && f.meta.mimeType !== "application/vnd.google-apps.folder" && f.meta.name === name) {
        return f.meta;
      }
    }
    return null;
  }

  async listFiles(parentId: string): Promise<DriveFileMetadata[]> {
    this.counts.listFiles++;
    const ids = this.children.get(parentId);
    if (!ids) return [];
    const out: DriveFileMetadata[] = [];
    for (const id of ids) {
      const f = this.files.get(id);
      if (f) out.push(f.meta);
    }
    return out;
  }

  async uploadFile(
    name: string,
    parentId: string,
    content: Buffer | string,
    mimeType: string
  ): Promise<DriveFileMetadata> {
    this.counts.uploadFile++;
    const buf = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
    const id = `file_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const meta: DriveFileMetadata = {
      id,
      name,
      mimeType,
      parents: [parentId],
      size: buf.byteLength,
      createdTime: now,
      modifiedTime: now,
    };
    this.files.set(id, { meta, content: buf });
    if (!this.children.has(parentId)) this.children.set(parentId, new Set());
    this.children.get(parentId)!.add(id);
    return meta;
  }

  async updateFile(
    fileId: string,
    content: Buffer | string,
    mimeType: string
  ): Promise<DriveFileMetadata> {
    this.counts.updateFile++;
    const f = this.files.get(fileId);
    if (!f) throw new StorXError("FILE_NOT_FOUND", `File ${fileId} not found`, 404);
    const buf = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
    f.content = buf;
    f.meta.size = buf.byteLength;
    f.meta.mimeType = mimeType;
    f.meta.modifiedTime = new Date().toISOString();
    return f.meta;
  }

  async downloadFile(fileId: string): Promise<Buffer> {
    this.counts.downloadFile++;
    const f = this.files.get(fileId);
    if (!f) throw new StorXError("FILE_NOT_FOUND", `File ${fileId} not found`, 404);
    return f.content;
  }

  async deleteFile(fileId: string): Promise<void> {
    this.counts.deleteFile++;
    const f = this.files.get(fileId);
    if (!f) return;
    for (const p of f.meta.parents) {
      this.children.get(p)?.delete(fileId);
    }
    this.files.delete(fileId);
  }

  async getFileMetadata(fileId: string): Promise<DriveFileMetadata> {
    this.counts.getFileMetadata++;
    const f = this.files.get(fileId);
    if (!f) throw new StorXError("FILE_NOT_FOUND", `File ${fileId} not found`, 404);
    return f.meta;
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx]!.toFixed(2));
}

async function measureLatencies(iterations: number, fn: (i: number) => Promise<void>) {
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    await fn(i);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return {
    p50: percentile(times, 50),
    p95: percentile(times, 95),
    p99: percentile(times, 99),
    avg: Number((times.reduce((a, b) => a + b, 0) / times.length).toFixed(2)),
  };
}

async function runDatasetBenchmark(recordCount: number) {
  const drive = new BenchMemoryDriveAdapter();
  const coordinator = new InMemoryCoordinator();
  const txManager = new TransactionManager(coordinator);
  const dbEngine = new DatabaseEngine(coordinator, txManager, {
    maxRecordsPerPage: 200,
    maxPageBytes: 512 * 1024,
  });
  const queryEngine = new QueryEngine(dbEngine);

  const projectId = `bench_${recordCount}`;
  const folders = await provisionProjectFolders(drive, projectId, `Bench ${recordCount}`);
  await dbEngine.createTable(drive, projectId, folders, {
    name: "users",
    primaryKey: "id",
    columns: [
      { name: "id", type: "uuid", nullable: false, unique: true },
      { name: "name", type: "string", nullable: false },
      { name: "email", type: "string", nullable: false, unique: true },
      { name: "age", type: "integer", nullable: false },
    ],
  });

  const insertedIds: string[] = [];
  const insertedEmails: string[] = [];
  const tBulk0 = performance.now();
  drive.resetCounts();
  for (let offset = 0; offset < recordCount; offset += 500) {
    const batchSize = Math.min(500, recordCount - offset);
    const batch = Array.from({ length: batchSize }, (_, j) => {
      const idx = offset + j;
      const email = `user_${idx}@storx.dev`;
      insertedEmails.push(email);
      return {
        name: `User ${idx}`,
        email,
        age: 18 + (idx % 60),
      };
    });
    const res = await queryEngine.insert(drive, projectId, folders, "users", batch);
    for (const r of res) insertedIds.push(String(r.id));
  }
  const bulkDurationMs = Number((performance.now() - tBulk0).toFixed(2));
  const bulkDriveCalls = drive.totalCalls();

  // Single insert
  drive.resetCounts();
  const singleIns = await measureLatencies(10, (i) =>
    queryEngine
      .insert(drive, projectId, folders, "users", {
        name: `Single ${i}`,
        email: `single_${recordCount}_${i}@storx.dev`,
        age: 25,
      })
      .then(() => {})
  );
  const singleInsDrivePerOp = Number((drive.totalCalls() / 10).toFixed(2));

  // Cold-cache PK read
  drive.resetCounts();
  const coldPk = await measureLatencies(10, async (i) => {
    await coordinator.invalidatePrefix(`db:${projectId}:`);
    await queryEngine.select(drive, projectId, folders, "users", {
      where: [{ column: "id", op: "eq", value: insertedIds[i * 10]! }],
    });
  });
  const coldPkDrivePerOp = Number((drive.totalCalls() / 10).toFixed(2));

  // Warm-cache PK read
  await queryEngine.select(drive, projectId, folders, "users", {
    where: [{ column: "id", op: "eq", value: insertedIds[0]! }],
  });
  drive.resetCounts();
  const warmPk = await measureLatencies(50, () =>
    queryEngine
      .select(drive, projectId, folders, "users", {
        where: [{ column: "id", op: "eq", value: insertedIds[0]! }],
      })
      .then(() => {})
  );
  const warmPkDrivePerOp = Number((drive.totalCalls() / 50).toFixed(2));

  // Warm-cache Unique-index read (email)
  drive.resetCounts();
  const warmUnique = await measureLatencies(20, (i) =>
    queryEngine
      .select(drive, projectId, folders, "users", {
        where: [{ column: "email", op: "eq", value: insertedEmails[i]! }],
      })
      .then(() => {})
  );
  const warmUniqueDrivePerOp = Number((drive.totalCalls() / 20).toFixed(2));

  // Paginated select (no filter, limit 25, offset 0)
  drive.resetCounts();
  const paginated = await measureLatencies(10, () =>
    queryEngine
      .select(drive, projectId, folders, "users", { limit: 25, offset: 0 })
      .then(() => {})
  );
  const paginatedDrivePerOp = Number((drive.totalCalls() / 10).toFixed(2));

  // Full-table scan (age >= 70)
  drive.resetCounts();
  const fullScan = await measureLatencies(5, () =>
    queryEngine
      .select(drive, projectId, folders, "users", {
        where: [{ column: "age", op: "gte", value: 70 }],
      })
      .then(() => {})
  );
  const fullScanDrivePerOp = Number((drive.totalCalls() / 5).toFixed(2));

  // Update by PK
  drive.resetCounts();
  const updPk = await measureLatencies(5, (i) =>
    queryEngine
      .update(drive, projectId, folders, "users", { age: 99 }, [
        { column: "id", op: "eq", value: insertedIds[i]! },
      ])
      .then(() => {})
  );
  const updPkDrivePerOp = Number((drive.totalCalls() / 5).toFixed(2));

  // Delete by PK
  drive.resetCounts();
  const delPk = await measureLatencies(5, (i) =>
    queryEngine
      .delete(drive, projectId, folders, "users", [
        { column: "id", op: "eq", value: insertedIds[i]! },
      ])
      .then(() => {})
  );
  const delPkDrivePerOp = Number((drive.totalCalls() / 5).toFixed(2));

  // Concurrent reads + writes
  drive.resetCounts();
  const tConc0 = performance.now();
  await Promise.all([
    queryEngine.select(drive, projectId, folders, "users", { limit: 25, offset: 0 }),
    queryEngine.select(drive, projectId, folders, "users", {
      where: [{ column: "id", op: "eq", value: insertedIds[50]! }],
    }),
    queryEngine.insert(drive, projectId, folders, "users", {
      name: "Concurrent",
      email: `conc_${recordCount}@storx.dev`,
      age: 33,
    }),
  ]);
  const concurrentMs = Number((performance.now() - tConc0).toFixed(2));

  const memMb = Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2));
  const coordMetrics =
    typeof (coordinator as any).getMetrics === "function"
      ? (coordinator as any).getMetrics()
      : null;

  await coordinator.close();

  return {
    recordCount,
    bulkInsertMs: bulkDurationMs,
    bulkDriveCalls,
    singleInsert: { ...singleIns, driveCallsPerOp: singleInsDrivePerOp },
    coldPkRead: { ...coldPk, driveCallsPerOp: coldPkDrivePerOp },
    warmPkRead: { ...warmPk, driveCallsPerOp: warmPkDrivePerOp },
    warmUniqueRead: { ...warmUnique, driveCallsPerOp: warmUniqueDrivePerOp },
    paginatedRead: { ...paginated, driveCallsPerOp: paginatedDrivePerOp },
    fullScan: { ...fullScan, driveCallsPerOp: fullScanDrivePerOp },
    updateByPk: { ...updPk, driveCallsPerOp: updPkDrivePerOp },
    deleteByPk: { ...delPk, driveCallsPerOp: delPkDrivePerOp },
    concurrentMs,
    heapUsedMb: memMb,
    cacheMetrics: coordMetrics,
  };
}

describe("StorX Performance Benchmarks", () => {
  it("measures 1k, 10k, and 100k dataset performance", async () => {
    const results = [];
    for (const count of [1000, 10000, 100000]) {
      results.push(await runDatasetBenchmark(count));
    }
    console.log("BENCHMARK_RESULTS:", JSON.stringify(results, null, 2));
    expect(results.length).toBe(3);
  }, 120000);
});
