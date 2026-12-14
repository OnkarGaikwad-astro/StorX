import crypto from "node:crypto";
import { ControlPlaneDb } from "../db/control-plane.js";

export type GoogleConnectionStatus = "connected" | "revoked" | "error" | "disconnected";

export interface GoogleConnectionRecord {
  id: string;
  developer_id: string;
  google_account_id: string | null;
  google_email: string;
  encrypted_refresh_token: string;
  scope: string;
  status: GoogleConnectionStatus;
  root_folder_id: string | null;
  last_verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export class DriveConnectionRepository {
  constructor(private readonly db: ControlPlaneDb) {}

  async findByDeveloperId(developerId: string): Promise<GoogleConnectionRecord | null> {
    const res = await this.db.query<GoogleConnectionRecord>(
      `SELECT id, developer_id, google_account_id, google_email, encrypted_refresh_token,
              scope, status, root_folder_id, last_verified_at, created_at, updated_at
       FROM google_connections WHERE developer_id = $1`,
      [developerId]
    );
    return res.rows[0] ?? null;
  }

  async upsert(input: {
    developerId: string;
    googleAccountId: string | null;
    googleEmail: string;
    encryptedRefreshToken: string;
    scope: string;
    rootFolderId: string | null;
  }): Promise<void> {
    const existing = await this.findByDeveloperId(input.developerId);
    if (existing) {
      await this.db.query(
        `UPDATE google_connections
         SET google_account_id = $1,
             google_email = $2,
             encrypted_refresh_token = $3,
             scope = $4,
             status = 'connected',
             root_folder_id = COALESCE($5, root_folder_id),
             last_verified_at = NOW(),
             updated_at = NOW()
         WHERE developer_id = $6`,
        [
          input.googleAccountId,
          input.googleEmail,
          input.encryptedRefreshToken,
          input.scope,
          input.rootFolderId,
          input.developerId,
        ]
      );
      return;
    }

    await this.db.query(
      `INSERT INTO google_connections (
         id, developer_id, google_account_id, google_email, encrypted_refresh_token,
         scope, status, root_folder_id, last_verified_at
       ) VALUES ($1, $2, $3, $4, $5, $6, 'connected', $7, NOW())`,
      [
        crypto.randomUUID(),
        input.developerId,
        input.googleAccountId,
        input.googleEmail,
        input.encryptedRefreshToken,
        input.scope,
        input.rootFolderId,
      ]
    );
  }

  async markVerified(developerId: string, rootFolderId?: string): Promise<void> {
    await this.db.query(
      `UPDATE google_connections
       SET status = 'connected',
           root_folder_id = COALESCE($1, root_folder_id),
           last_verified_at = NOW(),
           updated_at = NOW()
       WHERE developer_id = $2`,
      [rootFolderId ?? null, developerId]
    );
  }

  async updateStatus(developerId: string, status: GoogleConnectionStatus): Promise<void> {
    await this.db.query(
      `UPDATE google_connections SET status = $1, updated_at = NOW() WHERE developer_id = $2`,
      [status, developerId]
    );
  }

  async deleteByDeveloperId(developerId: string): Promise<void> {
    await this.db.query(`DELETE FROM google_connections WHERE developer_id = $1`, [developerId]);
  }
}
