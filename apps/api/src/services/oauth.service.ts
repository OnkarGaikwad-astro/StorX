import crypto from "node:crypto";
import { AppConfig } from "@storx/config";
import { StorXError } from "@storx/shared";
import { Coordinator } from "@storx/transaction-manager";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const STORX_DRIVE_SCOPE =
  "https://www.googleapis.com/auth/drive.file openid email profile";
export const STORX_LOGIN_SCOPE = "openid email profile";

export interface OAuthStatePayload {
  developerId: string;
  operation: "connect" | "reconnect" | "login";
  codeVerifier: string;
  createdAt: number;
}

export interface ExchangedOAuthTokens {
  accessToken: string;
  refreshToken: string;
  scope: string;
  googleAccountId: string | null;
  googleEmail: string;
  googleName: string | null;
  googleAvatarUrl: string | null;
}

export class OAuthService {
  constructor(
    private readonly config: AppConfig,
    private readonly coordinator: Coordinator
  ) {}

  isConfigured(): boolean {
    return this.config.googleOAuthConfigured;
  }

  assertConfigured(): void {
    if (!this.config.googleOAuthConfigured) {
      throw new StorXError(
        "DRIVE_ERROR",
        "Google Drive OAuth is not configured on this StorX server. Contact the platform administrator.",
        503
      );
    }
  }

  async createAuthorizationUrl(
    developerId: string,
    operation: "connect" | "reconnect" = "connect"
  ): Promise<{ authUrl: string; state: string }> {
    this.assertConfigured();

    const state = crypto.randomBytes(32).toString("base64url");
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");

    const payload: OAuthStatePayload = {
      developerId,
      operation,
      codeVerifier,
      createdAt: Date.now(),
    };

    // Store single-use state bound to developerId with 10-minute TTL
    await this.coordinator.setCache(`oauth_state:${state}`, payload, 600);

    const params = new URLSearchParams({
      client_id: this.config.GOOGLE_CLIENT_ID,
      redirect_uri: this.config.GOOGLE_REDIRECT_URI,
      response_type: "code",
      scope: STORX_DRIVE_SCOPE,
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    });

    return {
      authUrl: `${GOOGLE_AUTH_URL}?${params.toString()}`,
      state,
    };
  }

  async createLoginAuthorizationUrl(): Promise<{ authUrl: string; state: string }> {
    this.assertConfigured();

    const state = crypto.randomBytes(32).toString("base64url");
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");

    const payload: OAuthStatePayload = {
      developerId: "pending_login",
      operation: "login",
      codeVerifier,
      createdAt: Date.now(),
    };

    await this.coordinator.setCache(`oauth_state:${state}`, payload, 600);

    const params = new URLSearchParams({
      client_id: this.config.GOOGLE_CLIENT_ID,
      redirect_uri: this.config.GOOGLE_REDIRECT_URI,
      response_type: "code",
      scope: STORX_LOGIN_SCOPE,
      prompt: "select_account",
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    });

    return {
      authUrl: `${GOOGLE_AUTH_URL}?${params.toString()}`,
      state,
    };
  }

  async consumeState(state: string): Promise<OAuthStatePayload> {
    const cacheKey = `oauth_state:${state}`;
    const payload = await this.coordinator.getCache<OAuthStatePayload>(cacheKey);
    if (!payload) {
      throw new StorXError("UNAUTHORIZED", "OAuth state is invalid, expired, or already used", 401);
    }
    // Single-use: immediately invalidate state so it cannot be replayed
    await this.coordinator.invalidatePrefix(cacheKey);
    return payload;
  }

  async exchangeCode(
    code: string,
    codeVerifier: string,
    options: { requireRefreshToken?: boolean } = {}
  ): Promise<ExchangedOAuthTokens> {
    this.assertConfigured();
    const requireRefreshToken = options.requireRefreshToken ?? true;

    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: this.config.GOOGLE_CLIENT_ID,
        client_secret: this.config.GOOGLE_CLIENT_SECRET,
        redirect_uri: this.config.GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
      }),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      throw new StorXError("DRIVE_ERROR", `Google OAuth token exchange failed: ${errText}`, 502);
    }

    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      scope?: string;
    };

    if (requireRefreshToken && !tokens.refresh_token) {
      throw new StorXError(
        "DRIVE_ERROR",
        "Google did not issue a refresh token. Please revoke StorX access in your Google Account and try connecting again.",
        400
      );
    }

    const userRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const userInfo = userRes.ok
      ? ((await userRes.json()) as { id?: string; email?: string; name?: string; picture?: string })
      : {};

    return {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? "",
      scope: tokens.scope ?? STORX_DRIVE_SCOPE,
      googleAccountId: userInfo.id ?? null,
      googleEmail: userInfo.email ?? "connected-google-user",
      googleName: userInfo.name ?? null,
      googleAvatarUrl: userInfo.picture ?? null,
    };
  }

  async revokeToken(refreshToken: string): Promise<void> {
    try {
      await fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(refreshToken)}`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      });
    } catch {
      // Best-effort remote revocation; local record is still deleted
    }
  }
}
