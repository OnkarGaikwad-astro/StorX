import { FastifyRequest } from "fastify";
import { hashApiKey, verifyDeveloperJwt } from "@storx/auth-engine";
import { ApiKeyType, DriveProjectFolderIds, StorageMode, StorXError } from "@storx/shared";
import { AppContext } from "../context.js";

export interface AuthenticatedDeveloper {
  id: string;
  email: string;
  name: string;
  sessionId: string;
}

export interface ProjectRow {
  id: string;
  workspace_id: string;
  developer_id: string;
  name: string;
  environment: "development" | "staging" | "production";
  storage_mode: StorageMode;
  status: "active" | "provisioning" | "error";
  drive_folder_ids: DriveProjectFolderIds | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectAccessContext {
  project: ProjectRow;
  actorType: "developer" | "api_key";
  developerId: string;
  apiKeyType?: ApiKeyType;
}

const sessionCache = new Map<string, { expiresAtMs: number; cachedUntil: number }>();

export async function requireDeveloper(
  ctx: AppContext,
  request: FastifyRequest
): Promise<AuthenticatedDeveloper> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new StorXError("UNAUTHORIZED", "Missing or invalid Authorization header", 401);
  }
  const token = authHeader.slice("Bearer ".length).trim();
  const payload = await verifyDeveloperJwt(token, ctx.config.JWT_SECRET);

  const cached = sessionCache.get(payload.sessionId);
  if (cached && cached.cachedUntil > Date.now() && cached.expiresAtMs > Date.now()) {
    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      sessionId: payload.sessionId,
    };
  }

  const sessionRes = await ctx.db.query<{ id: string; expires_at: string }>(
    `SELECT id, expires_at FROM sessions WHERE id = $1 AND developer_id = $2`,
    [payload.sessionId, payload.sub]
  );
  const session = sessionRes.rows[0];
  const expiresAtMs = session ? new Date(session.expires_at).getTime() : 0;
  if (!session || expiresAtMs < Date.now()) {
    sessionCache.delete(payload.sessionId);
    throw new StorXError("UNAUTHORIZED", "Session expired or revoked", 401);
  }

  sessionCache.set(payload.sessionId, {
    expiresAtMs,
    cachedUntil: Date.now() + 15_000,
  });

  return {
    id: payload.sub,
    email: payload.email,
    name: payload.name,
    sessionId: payload.sessionId,
  };
}

export async function requireProjectAccess(
  ctx: AppContext,
  request: FastifyRequest,
  projectId?: string,
  options: { requireSecretOrDeveloper?: boolean } = {}
): Promise<ProjectAccessContext> {
  const rawApiKey = request.headers["x-api-key"];
  if (typeof rawApiKey === "string" && rawApiKey.length > 0) {
    const keyHash = hashApiKey(rawApiKey);
    const keyRes = await ctx.db.query<{
      id: string;
      project_id: string;
      type: ApiKeyType;
      revoked_at: string | null;
    }>(
      `SELECT id, project_id, type, revoked_at FROM api_keys WHERE key_hash = $1`,
      [keyHash]
    );
    const keyRow = keyRes.rows[0];
    if (!keyRow) {
      throw new StorXError("API_KEY_INVALID", "Invalid API key", 401);
    }
    if (keyRow.revoked_at) {
      throw new StorXError("API_KEY_REVOKED", "API key has been revoked", 401);
    }
    if (projectId && keyRow.project_id !== projectId) {
      throw new StorXError("FORBIDDEN", "API key does not belong to this project", 403);
    }
    if (options.requireSecretOrDeveloper && keyRow.type === "public") {
      throw new StorXError(
        "FORBIDDEN",
        "This operation requires a secret API key or developer session",
        403
      );
    }

    const projRes = await ctx.db.query<ProjectRow>(
      `SELECT * FROM projects WHERE id = $1`,
      [keyRow.project_id]
    );
    const project = projRes.rows[0];
    if (!project) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }

    // Update last_used_at asynchronously
    ctx.db
      .query(`UPDATE api_keys SET last_used_at = NOW() WHERE id = $1`, [keyRow.id])
      .catch(() => {});

    return {
      project,
      actorType: "api_key",
      developerId: project.developer_id,
      apiKeyType: keyRow.type,
    };
  }

  if (!projectId) {
    throw new StorXError("UNAUTHORIZED", "Project ID or API key required", 401);
  }

  const dev = await requireDeveloper(ctx, request);
  const projRes = await ctx.db.query<ProjectRow>(
    `SELECT * FROM projects WHERE id = $1 AND developer_id = $2`,
    [projectId, dev.id]
  );
  const project = projRes.rows[0];
  if (!project) {
    throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
  }

  return {
    project,
    actorType: "developer",
    developerId: dev.id,
  };
}
