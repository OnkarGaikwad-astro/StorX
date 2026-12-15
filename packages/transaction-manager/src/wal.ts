import crypto from "node:crypto";
import { DriveAdapter } from "@storx/drive-adapter";
import { DriveProjectFolderIds, TableManifest, WalEntry } from "@storx/shared";
import { Coordinator } from "./coordinator.js";

export interface WalContext {
  txId: string;
  registerCreatedFile(fileId: string): void;
  setTargetManifestVersion(version: number): void;
}

export class TransactionManager {
  private readonly recoveredProjects = new Set<string>();

  constructor(private readonly coordinator: Coordinator) {}

  async runWrite<T>(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    table: string,
    operation: WalEntry["operation"],
    idempotencyKey: string | undefined,
    fn: (ctx: WalContext) => Promise<{ result: T; previousVersion: number; targetVersion: number }>
  ): Promise<T> {
    if (idempotencyKey) {
      const cached = await this.coordinator.getCache<T>(
        `idem:${projectId}:${table}:${idempotencyKey}`
      );
      if (cached !== null) {
        return cached;
      }
    }

    const lease = await this.coordinator.acquireLease(`project:${projectId}`);
    try {
      if (!this.recoveredProjects.has(projectId)) {
        await this.recoverPendingWal(drive, projectId, folders);
        this.recoveredProjects.add(projectId);
      }

      const txId = crypto.randomUUID();
      const createdPageFileIds: string[] = [];
      let targetManifestVersion = 0;

      const walEntry: WalEntry = {
        txId,
        projectId,
        table,
        operation,
        status: "PENDING",
        idempotencyKey,
        previousManifestVersion: 0,
        targetManifestVersion: 0,
        createdPageFileIds,
        createdAt: new Date().toISOString(),
      };

      const walFile = await drive.uploadFile(
        `wal_${txId}.json`,
        folders.journalFolderId,
        JSON.stringify(walEntry, null, 2),
        "application/json"
      );
      walEntry.driveFileId = walFile.id;

      try {
        const { result, previousVersion, targetVersion } = await fn({
          txId,
          registerCreatedFile: (fileId: string) => {
            createdPageFileIds.push(fileId);
          },
          setTargetManifestVersion: (v: number) => {
            targetManifestVersion = v;
          },
        });

        walEntry.previousManifestVersion = previousVersion;
        walEntry.targetManifestVersion = targetVersion || targetManifestVersion;
        walEntry.status = "COMMITTED";
        walEntry.committedAt = new Date().toISOString();

        await this.coordinator.invalidatePrefix(`db:${projectId}:`);

        if (idempotencyKey) {
          await this.coordinator.setCache(
            `idem:${projectId}:${table}:${idempotencyKey}`,
            result,
            3600
          );
        }

        // Delete WAL entry directly after commit (saves an extra Drive updateFile round-trip)
        await drive.deleteFile(walFile.id).catch(() => {});

        return result;
      } catch (err) {
        // Rollback uncommitted page files created during this failed transaction
        for (const fileId of createdPageFileIds) {
          await drive.deleteFile(fileId).catch(() => {});
        }
        walEntry.status = "ROLLED_BACK";
        await drive
          .updateFile(walFile.id, JSON.stringify(walEntry, null, 2), "application/json")
          .catch(() => {});
        throw err;
      }
    } finally {
      await lease.release();
    }
  }

  async recoverPendingWal(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds
  ): Promise<{ recovered: number; rolledBack: number }> {
    const journalFiles = await drive.listFiles(folders.journalFolderId);
    let recovered = 0;
    let rolledBack = 0;

    for (const file of journalFiles) {
      if (!file.name.startsWith("wal_") || !file.name.endsWith(".json")) continue;
      let entry: WalEntry;
      try {
        const buf = await drive.downloadFile(file.id);
        entry = JSON.parse(buf.toString("utf8")) as WalEntry;
      } catch {
        continue;
      }

      if (entry.status !== "PENDING") {
        // Clean up old committed/rolled-back entries
        await drive.deleteFile(file.id).catch(() => {});
        continue;
      }

      // Check if manifest already advanced to targetManifestVersion
      let committed = false;
      if (entry.targetManifestVersion > 0 && entry.table !== "_catalog") {
        try {
          const tableFolder = await drive.findFolder(entry.table, folders.tablesFolderId);
          if (tableFolder) {
            const manifestFile = await drive.findFile("manifest.json", tableFolder.id);
            if (manifestFile) {
              const manifest = JSON.parse(
                (await drive.downloadFile(manifestFile.id)).toString("utf8")
              ) as TableManifest;
              if (manifest.currentVersion >= entry.targetManifestVersion) {
                committed = true;
              }
            }
          }
        } catch {
          committed = false;
        }
      }

      if (committed) {
        entry.status = "COMMITTED";
        entry.committedAt = new Date().toISOString();
        await drive.deleteFile(file.id).catch(() => {});
        recovered++;
      } else {
        for (const pageFileId of entry.createdPageFileIds) {
          await drive.deleteFile(pageFileId).catch(() => {});
        }
        entry.status = "ROLLED_BACK";
        await drive.deleteFile(file.id).catch(() => {});
        rolledBack++;
      }

      await this.coordinator.invalidatePrefix(`db:${projectId}:`);
    }

    return { recovered, rolledBack };
  }
}
