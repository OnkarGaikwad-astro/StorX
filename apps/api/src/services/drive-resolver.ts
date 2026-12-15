import { DriveAdapter, GoogleDriveAdapter } from "@storx/drive-adapter";
import { StorageMode, StorXError } from "@storx/shared";
import { AppContext } from "../context.js";
import { DriveConnectionRepository } from "./drive-connection.repository.js";
import { TokenEncryptionService } from "./token-encryption.service.js";

// Cache short-lived Google OAuth access tokens in memory per developer to avoid
// calling oauth2.googleapis.com/token on every request.
const accessTokenCache = new Map<string, { accessToken: string; expiresAt: number }>();

export async function resolveDriveForDeveloper(
  ctx: AppContext,
  developerId: string,
  preferredMode?: StorageMode
): Promise<{ drive: DriveAdapter; mode: StorageMode }> {
  if (preferredMode === "local_sandbox") {
    return { drive: ctx.sandboxDrive, mode: "local_sandbox" };
  }

  const repo = new DriveConnectionRepository(ctx.db);
  const crypto = new TokenEncryptionService(ctx.config.TOKEN_ENCRYPTION_KEY);
  const conn = await repo.findByDeveloperId(developerId);

  if (conn && conn.status === "revoked") {
    accessTokenCache.delete(developerId);
    throw new StorXError(
      "DRIVE_AUTH_REVOKED",
      "Your Google Drive authorization was revoked. Please reconnect in Integrations.",
      401
    );
  }

  if (conn && conn.status === "connected" && ctx.config.googleOAuthConfigured) {
    const refreshToken = crypto.decrypt(conn.encrypted_refresh_token);
    const cached = accessTokenCache.get(developerId);
    const drive = new GoogleDriveAdapter({
      clientId: ctx.config.GOOGLE_CLIENT_ID,
      clientSecret: ctx.config.GOOGLE_CLIENT_SECRET,
      refreshToken,
      accessToken: cached?.accessToken,
      accessTokenExpiresAt: cached?.expiresAt,
      onTokenRefreshed: (accessToken, expiresAt) => {
        accessTokenCache.set(developerId, { accessToken, expiresAt });
      },
    });
    return { drive, mode: "google_drive" };
  }

  if (preferredMode === "google_drive") {
    throw new StorXError(
      "DRIVE_NOT_CONNECTED",
      "Google Drive is not connected for this project. Connect Google Drive in Integrations.",
      400
    );
  }

  return { drive: ctx.sandboxDrive, mode: "local_sandbox" };
}
