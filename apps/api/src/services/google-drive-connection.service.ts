import { GoogleDriveAdapter } from "@storx/drive-adapter";
import { StorXError } from "@storx/shared";
import { AppContext, recordActivity } from "../context.js";
import { DriveConnectionRepository } from "./drive-connection.repository.js";
import { OAuthService } from "./oauth.service.js";
import { TokenEncryptionService } from "./token-encryption.service.js";

export class GoogleDriveConnectionService {
  private readonly repo: DriveConnectionRepository;
  private readonly crypto: TokenEncryptionService;
  private readonly oauth: OAuthService;

  constructor(private readonly ctx: AppContext) {
    this.repo = new DriveConnectionRepository(ctx.db);
    this.crypto = new TokenEncryptionService(ctx.config.TOKEN_ENCRYPTION_KEY);
    this.oauth = new OAuthService(ctx.config, ctx.coordinator);
  }

  async getStatus(developerId: string) {
    const conn = await this.repo.findByDeveloperId(developerId);
    const connected = Boolean(conn && conn.status === "connected");
    return {
      oauthConfigured: this.oauth.isConfigured(),
      connected,
      status: conn?.status ?? "disconnected",
      googleEmail: conn?.google_email ?? null,
      googleName: conn?.google_name ?? null,
      googleAvatarUrl: conn?.google_avatar_url ?? null,
      scope: conn?.scope ?? null,
      rootFolderId: conn?.root_folder_id ?? null,
      lastVerifiedAt: conn?.last_verified_at ?? null,
      activeStorageMode:
        connected && this.oauth.isConfigured() ? ("google_drive" as const) : ("local_sandbox" as const),
    };
  }

  async startConnection(developerId: string, operation: "connect" | "reconnect" = "connect") {
    return this.oauth.createAuthorizationUrl(developerId, operation);
  }

  async completeCallback(code: string, state: string) {
    const statePayload = await this.oauth.consumeState(state);
    return this.completeCallbackWithState(code, statePayload);
  }

  async completeCallbackWithState(
    code: string,
    statePayload: { developerId: string; operation: "connect" | "reconnect" | "login"; codeVerifier: string }
  ) {
    const exchanged = await this.oauth.exchangeCode(code, statePayload.codeVerifier);

    // Verify Drive access immediately & initialize StorX root folder idempotently
    const drive = new GoogleDriveAdapter({
      clientId: this.ctx.config.GOOGLE_CLIENT_ID,
      clientSecret: this.ctx.config.GOOGLE_CLIENT_SECRET,
      refreshToken: exchanged.refreshToken,
      accessToken: exchanged.accessToken,
      accessTokenExpiresAt: Date.now() + 3000 * 1000,
    });

    const rootFolder = await drive.ensureFolder("StorX");
    const encryptedRefresh = this.crypto.encrypt(exchanged.refreshToken);

    await this.repo.upsert({
      developerId: statePayload.developerId,
      googleAccountId: exchanged.googleAccountId,
      googleEmail: exchanged.googleEmail,
      googleName: exchanged.googleName,
      googleAvatarUrl: exchanged.googleAvatarUrl,
      encryptedRefreshToken: encryptedRefresh,
      scope: exchanged.scope,
      rootFolderId: rootFolder.id,
    });

    await recordActivity(this.ctx, {
      projectId: null,
      developerId: statePayload.developerId,
      actorType: "developer",
      operation:
        statePayload.operation === "reconnect"
          ? "GOOGLE_DRIVE_RECONNECTED"
          : "GOOGLE_DRIVE_CONNECTED",
      resource: exchanged.googleEmail,
      status: "success",
      durationMs: 0,
    });

    return {
      developerId: statePayload.developerId,
      googleEmail: exchanged.googleEmail,
      rootFolderId: rootFolder.id,
    };
  }

  async verifyConnection(developerId: string) {
    this.oauth.assertConfigured();
    const conn = await this.repo.findByDeveloperId(developerId);
    if (!conn || conn.status === "disconnected") {
      throw new StorXError("DRIVE_NOT_CONNECTED", "Google Drive is not connected", 400);
    }

    const refreshToken = this.crypto.decrypt(conn.encrypted_refresh_token);
    const drive = new GoogleDriveAdapter({
      clientId: this.ctx.config.GOOGLE_CLIENT_ID,
      clientSecret: this.ctx.config.GOOGLE_CLIENT_SECRET,
      refreshToken,
    });

    try {
      const rootFolder = await drive.ensureFolder("StorX");
      await this.repo.markVerified(developerId, rootFolder.id);
      return { verified: true, rootFolderId: rootFolder.id };
    } catch (err) {
      if (err instanceof StorXError && err.code === "DRIVE_AUTH_REVOKED") {
        await this.repo.updateStatus(developerId, "revoked");
      }
      throw err;
    }
  }

  async disconnect(developerId: string) {
    const conn = await this.repo.findByDeveloperId(developerId);
    if (conn) {
      try {
        const refreshToken = this.crypto.decrypt(conn.encrypted_refresh_token);
        await this.oauth.revokeToken(refreshToken);
      } catch {
        // Proceed with local deletion even if remote revoke fails
      }
      await this.repo.deleteByDeveloperId(developerId);
    }

    await recordActivity(this.ctx, {
      projectId: null,
      developerId,
      actorType: "developer",
      operation: "GOOGLE_DRIVE_DISCONNECTED",
      resource: "google_drive",
      status: "success",
      durationMs: 0,
    });

    return { disconnected: true };
  }
}
