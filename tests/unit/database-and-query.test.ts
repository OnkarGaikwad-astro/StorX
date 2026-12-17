import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  generateApiKey,
  hashApiKey,
  hashPassword,
  signDownloadToken,
  verifyDownloadToken,
  verifyPassword,
} from "@storx/auth-engine";
import { DatabaseEngine } from "@storx/database-engine";
import { FileSystemDriveAdapter, provisionProjectFolders } from "@storx/drive-adapter";
import { QueryEngine } from "@storx/query-engine";
import { StorageEngine } from "@storx/storage-engine";
import { BoundedLruCache, InMemoryCoordinator, TransactionManager } from "@storx/transaction-manager";

describe("Auth Engine", () => {
  it("hashes and verifies passwords with scrypt", async () => {
    const hash = await hashPassword("super-secret-password");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("super-secret-password", hash)).toBe(true);
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
  });

  it("encrypts and decrypts OAuth refresh tokens with AES-256-GCM", () => {
    const key = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const encrypted = encryptSecret("1//0gRefreshTokenExample", key);
    expect(encrypted).not.toContain("RefreshToken");
    expect(decryptSecret(encrypted, key)).toBe("1//0gRefreshTokenExample");
  });

  it("generates and hashes public and secret API keys", () => {
    const pub = generateApiKey("public");
    const sec = generateApiKey("secret");
    expect(pub.rawKey.startsWith("pk_live_")).toBe(true);
    expect(sec.rawKey.startsWith("sk_live_")).toBe(true);
    expect(hashApiKey(pub.rawKey)).toBe(pub.hash);
  });

  it("signs and verifies short-lived download tokens", () => {
    const secret = "test-jwt-secret-at-least-16-chars";
    const token = signDownloadToken(
      { projectId: "p1", bucket: "avatars", fileId: "f1", exp: Date.now() + 60_000 },
      secret
    );
    const decoded = verifyDownloadToken(token, secret);
    expect(decoded.fileId).toBe("f1");
  });
});

describe("DatabaseEngine, QueryEngine & WAL Recovery", () => {
  let tmpDir: string;
  let drive: FileSystemDriveAdapter;
  let coordinator: InMemoryCoordinator;
  let txManager: TransactionManager;
  let dbEngine: DatabaseEngine;
  let queryEngine: QueryEngine;
  let storageEngine: StorageEngine;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "storx-unit-"));
    drive = new FileSystemDriveAdapter(tmpDir);
    coordinator = new InMemoryCoordinator();
    txManager = new TransactionManager(coordinator);
    dbEngine = new DatabaseEngine(coordinator, txManager, { maxRecordsPerPage: 2 });
    queryEngine = new QueryEngine(dbEngine);
    storageEngine = new StorageEngine(coordinator);
  });

  afterEach(async () => {
    await coordinator.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("provisions folders, creates tables, paginates across multiple pages, and queries", async () => {
    const folders = await provisionProjectFolders(drive, "proj1", "Test Project");
    await dbEngine.createTable(drive, "proj1", folders, {
      name: "users",
      primaryKey: "id",
      columns: [
        { name: "id", type: "uuid", nullable: false, unique: true },
        { name: "name", type: "string", nullable: false },
        { name: "email", type: "string", nullable: false, unique: true },
        { name: "age", type: "integer", nullable: true },
      ],
    });

    await queryEngine.insert(drive, "proj1", folders, "users", [
      { name: "Alex", email: "alex@example.com", age: 20 },
      { name: "Sam", email: "sam@example.com", age: 25 },
      { name: "Jordan", email: "jordan@example.com", age: 30 },
    ]);

    const details = await dbEngine.getTable(drive, "proj1", folders, "users");
    expect(details.manifest.totalRecords).toBe(3);
    expect(details.manifest.pages.length).toBe(2); // maxRecordsPerPage=2 -> 2 pages

    const filtered = await queryEngine.select(drive, "proj1", folders, "users", {
      where: [{ column: "age", op: "gte", value: 25 }],
      orderBy: [{ column: "age", direction: "desc" }],
    });
    expect(filtered.total).toBe(2);
    expect(filtered.records[0]?.name).toBe("Jordan");

    // Update & delete should clean up superseded page files so only active pages remain in Drive
    await queryEngine.update(drive, "proj1", folders, "users", { age: 26 }, [
      { column: "email", op: "eq", value: "sam@example.com" },
    ]);
    await queryEngine.delete(drive, "proj1", folders, "users", [
      { column: "email", op: "eq", value: "jordan@example.com" },
    ]);

    const catalogBuf = await drive.downloadFile(folders.catalogFileId);
    const catalog = JSON.parse(catalogBuf.toString("utf8"));
    const pageFilesInDrive = await drive.listFiles(catalog.tables.users.pagesFolderId);
    expect(pageFilesInDrive.length).toBe(1);
  });

  it("enforces bounded LRU eviction, version-guard, and exposes cache hit metrics", () => {
    const lru = new BoundedLruCache(2, 1024 * 1024);
    lru.set("k1", { v: 1 }, 60, 2);
    // Stale version 1 must not overwrite version 2
    lru.set("k1", { v: 999 }, 60, 1);
    expect(lru.get<{ v: number }>("k1")?.v).toBe(1);

    lru.set("k2", { v: 2 }, 60, 1);
    // Access k1 so k2 becomes LRU
    expect(lru.get<{ v: number }>("k1")?.v).toBe(1);
    // Insert k3 -> evicts k2
    lru.set("k3", { v: 3 }, 60, 1);
    expect(lru.get("k2")).toBeNull();
    expect(lru.stats().evictions).toBe(1);
  });

  it("detects corrupted page checksums on uncached load", async () => {
    const folders = await provisionProjectFolders(drive, "proj_chk", "Checksum Test");
    await dbEngine.createTable(drive, "proj_chk", folders, {
      name: "items",
      primaryKey: "id",
      columns: [
        { name: "id", type: "uuid", nullable: false, unique: true },
        { name: "title", type: "string", nullable: false },
      ],
    });
    await queryEngine.insert(drive, "proj_chk", folders, "items", { title: "Valid" });
    const details = await dbEngine.getTable(drive, "proj_chk", folders, "items");
    const pageFileId = details.manifest.pages[0]!.driveFileId;

    // Tamper with page content on Drive and clear cache
    await drive.updateFile(pageFileId, JSON.stringify({ tampered: true }), "application/json");
    await coordinator.invalidatePrefix("db:proj_chk:");

    await expect(
      queryEngine.select(drive, "proj_chk", folders, "items", { limit: 10, offset: 0 })
    ).rejects.toThrow(/checksum mismatch/);
  });

  it("enforces unique constraints and idempotency keys", async () => {
    const folders = await provisionProjectFolders(drive, "proj2", "Test Project 2");
    await dbEngine.createTable(drive, "proj2", folders, {
      name: "users",
      primaryKey: "id",
      columns: [
        { name: "id", type: "uuid", nullable: false, unique: true },
        { name: "email", type: "string", nullable: false, unique: true },
      ],
    });

    const first = await queryEngine.insert(
      drive,
      "proj2",
      folders,
      "users",
      { email: "dup@example.com" },
      "idem-123"
    );
    // Idempotent retry returns same result without duplicate error
    const retry = await queryEngine.insert(
      drive,
      "proj2",
      folders,
      "users",
      { email: "dup@example.com" },
      "idem-123"
    );
    expect(retry[0]?.id).toBe(first[0]?.id);

    // Different idempotency key with same email must fail
    await expect(
      queryEngine.insert(drive, "proj2", folders, "users", { email: "dup@example.com" })
    ).rejects.toThrow(/Duplicate value/);
  });

  it("recovers dangling PENDING WAL entries on next write", async () => {
    const folders = await provisionProjectFolders(drive, "proj3", "WAL Test");
    const orphanPage = await drive.uploadFile("orphan.json", folders.tablesFolderId, "{}", "application/json");
    await drive.uploadFile(
      "wal_interrupted.json",
      folders.journalFolderId,
      JSON.stringify({
        txId: "interrupted",
        projectId: "proj3",
        table: "users",
        operation: "INSERT",
        status: "PENDING",
        previousManifestVersion: 1,
        targetManifestVersion: 99,
        createdPageFileIds: [orphanPage.id],
        createdAt: new Date().toISOString(),
      }),
      "application/json"
    );

    const recovery = await txManager.recoverPendingWal(drive, "proj3", folders);
    expect(recovery.rolledBack).toBe(1);
    const remainingJournal = await drive.listFiles(folders.journalFolderId);
    expect(remainingJournal.length).toBe(0);
  });

  it("uploads, lists, downloads, and deletes files in StorageEngine", async () => {
    const folders = await provisionProjectFolders(drive, "proj4", "Storage Test");
    await storageEngine.createBucket(drive, "proj4", folders, {
      name: "avatars",
      public: false,
    });
    const uploaded = await storageEngine.uploadFile(
      drive,
      "proj4",
      folders,
      "avatars",
      "user/profile.txt",
      Buffer.from("hello storx", "utf8"),
      "text/plain"
    );
    const downloaded = await storageEngine.downloadFile(
      drive,
      "proj4",
      folders,
      "avatars",
      uploaded.id
    );
    expect(downloaded.buffer.toString("utf8")).toBe("hello storx");
    await storageEngine.deleteFile(drive, "proj4", folders, "avatars", uploaded.id);
    const files = await storageEngine.listFiles(drive, "proj4", folders, "avatars");
    expect(files.length).toBe(0);
  });
});
