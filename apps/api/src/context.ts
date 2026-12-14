import crypto from "node:crypto";
import { AppConfig } from "@storx/config";
import { DatabaseEngine } from "@storx/database-engine";
import { DriveAdapter, FileSystemDriveAdapter } from "@storx/drive-adapter";
import { QueryEngine } from "@storx/query-engine";
import { StorageEngine } from "@storx/storage-engine";
import { Coordinator, TransactionManager } from "@storx/transaction-manager";
import { ControlPlaneDb } from "./db/control-plane.js";

export interface AppContext {
  config: AppConfig;
  db: ControlPlaneDb;
  coordinator: Coordinator;
  txManager: TransactionManager;
  dbEngine: DatabaseEngine;
  queryEngine: QueryEngine;
  storageEngine: StorageEngine;
  sandboxDrive: DriveAdapter;
}

export async function recordActivity(
  ctx: AppContext,
  input: {
    projectId: string | null;
    developerId: string;
    actorType: "developer" | "api_key";
    operation: string;
    resource: string;
    status: "success" | "error";
    durationMs: number;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await ctx.db.query(
      `INSERT INTO activity_logs (id, project_id, developer_id, actor_type, operation, resource, status, duration_ms, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        crypto.randomUUID(),
        input.projectId,
        input.developerId,
        input.actorType,
        input.operation,
        input.resource,
        input.status,
        input.durationMs,
        input.metadata ? JSON.stringify(input.metadata) : null,
      ]
    );
  } catch {
    // Activity logging should never break the primary request
  }
}

import path from "node:path";

export function createSandboxDrive(config: AppConfig): DriveAdapter {
  const root =
    process.env.VERCEL && !path.isAbsolute(config.LOCAL_DRIVE_ROOT)
      ? path.resolve("/tmp", config.LOCAL_DRIVE_ROOT)
      : config.LOCAL_DRIVE_ROOT;
  return new FileSystemDriveAdapter(root);
}
