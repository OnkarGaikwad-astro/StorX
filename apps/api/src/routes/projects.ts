import crypto from "node:crypto";
import { FastifyInstance } from "fastify";
import { generateApiKey } from "@storx/auth-engine";
import { provisionProjectFolders } from "@storx/drive-adapter";
import { ApiKeySummary, ok, ProjectSummary, StorXError } from "@storx/shared";
import { createApiKeySchema, createProjectSchema, updateProjectSchema } from "@storx/validators";
import { AppContext, recordActivity } from "../context.js";
import { ProjectRow, requireDeveloper } from "../middleware/auth.js";
import { resolveDriveForDeveloper } from "../services/drive-resolver.js";

function mapProject(row: ProjectRow): ProjectSummary {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    environment: row.environment,
    storageMode: row.storage_mode,
    status: row.status,
    driveFolderIds: row.drive_folder_ids,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function registerProjectRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get("/api/v1/projects", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const res = await ctx.db.query<ProjectRow>(
      `SELECT * FROM projects WHERE developer_id = $1 ORDER BY created_at DESC`,
      [dev.id]
    );
    return ok(res.rows.map(mapProject));
  });

  app.post("/api/v1/projects", async (request, reply) => {
    const started = Date.now();
    const dev = await requireDeveloper(ctx, request);
    const body = createProjectSchema.parse(request.body);

    let workspaceId = body.workspaceId;
    if (!workspaceId) {
      const wsRes = await ctx.db.query<{ id: string }>(
        `SELECT id FROM workspaces WHERE owner_id = $1 ORDER BY created_at ASC LIMIT 1`,
        [dev.id]
      );
      if (!wsRes.rows[0]) {
        throw new StorXError("WORKSPACE_NOT_FOUND", "No workspace found for developer", 404);
      }
      workspaceId = wsRes.rows[0].id;
    } else {
      const wsRes = await ctx.db.query<{ id: string }>(
        `SELECT id FROM workspaces WHERE id = $1 AND owner_id = $2`,
        [workspaceId, dev.id]
      );
      if (!wsRes.rows[0]) {
        throw new StorXError("WORKSPACE_NOT_FOUND", "Workspace not found", 404);
      }
    }

    const projectId = crypto.randomUUID();
    const { drive, mode } = await resolveDriveForDeveloper(ctx, dev.id);
    const folderIds = await provisionProjectFolders(drive, projectId, body.name.trim());

    await ctx.db.query(
      `INSERT INTO projects (id, workspace_id, developer_id, name, environment, storage_mode, status, drive_folder_ids)
       VALUES ($1, $2, $3, $4, $5, $6, 'active', $7)`,
      [
        projectId,
        workspaceId,
        dev.id,
        body.name.trim(),
        body.environment,
        mode,
        JSON.stringify(folderIds),
      ]
    );

    // Provision default public & secret keys? Let's keep key creation explicit or create one default public key?
    // Keeping key creation explicit or creating initial keys is great; let's create no hidden keys so user generates them in API Keys, OR return project cleanly.
    const projRes = await ctx.db.query<ProjectRow>(`SELECT * FROM projects WHERE id = $1`, [
      projectId,
    ]);

    await recordActivity(ctx, {
      projectId,
      developerId: dev.id,
      actorType: "developer",
      operation: "PROJECT_CREATED",
      resource: body.name.trim(),
      status: "success",
      durationMs: Date.now() - started,
      metadata: { storageMode: mode },
    });

    reply.code(201);
    return ok(mapProject(projRes.rows[0]!));
  });

  app.get("/api/v1/projects/:projectId", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const { projectId } = request.params as { projectId: string };
    const res = await ctx.db.query<ProjectRow>(
      `SELECT * FROM projects WHERE id = $1 AND developer_id = $2`,
      [projectId, dev.id]
    );
    if (!res.rows[0]) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }
    return ok(mapProject(res.rows[0]));
  });

  app.patch("/api/v1/projects/:projectId", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const { projectId } = request.params as { projectId: string };
    const body = updateProjectSchema.parse(request.body);

    const existing = await ctx.db.query<ProjectRow>(
      `SELECT * FROM projects WHERE id = $1 AND developer_id = $2`,
      [projectId, dev.id]
    );
    if (!existing.rows[0]) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }

    const nextName = body.name?.trim() ?? existing.rows[0].name;
    const nextEnv = body.environment ?? existing.rows[0].environment;

    await ctx.db.query(
      `UPDATE projects SET name = $1, environment = $2, updated_at = NOW() WHERE id = $3`,
      [nextName, nextEnv, projectId]
    );

    const updated = await ctx.db.query<ProjectRow>(`SELECT * FROM projects WHERE id = $1`, [
      projectId,
    ]);
    return ok(mapProject(updated.rows[0]!));
  });

  app.delete("/api/v1/projects/:projectId", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const { projectId } = request.params as { projectId: string };

    const res = await ctx.db.query<ProjectRow>(
      `SELECT * FROM projects WHERE id = $1 AND developer_id = $2`,
      [projectId, dev.id]
    );
    const project = res.rows[0];
    if (!project) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }

    if (project.drive_folder_ids) {
      try {
        const { drive } = await resolveDriveForDeveloper(ctx, dev.id, project.storage_mode);
        await drive.deleteFile(project.drive_folder_ids.projectFolderId);
      } catch {
        // Proceed with control-plane deletion even if Drive folder was already removed
      }
    }

    await ctx.db.query(`DELETE FROM projects WHERE id = $1`, [projectId]);
    await ctx.coordinator.invalidatePrefix(`db:${projectId}:`);
    await ctx.coordinator.invalidatePrefix(`storage:${projectId}:`);
    return ok({ deleted: true });
  });

  // API Keys
  app.get("/api/v1/projects/:projectId/keys", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const { projectId } = request.params as { projectId: string };
    const proj = await ctx.db.query<{ id: string }>(
      `SELECT id FROM projects WHERE id = $1 AND developer_id = $2`,
      [projectId, dev.id]
    );
    if (!proj.rows[0]) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }

    const keys = await ctx.db.query<{
      id: string;
      project_id: string;
      name: string;
      type: "public" | "secret";
      prefix: string;
      created_at: string;
      last_used_at: string | null;
      revoked_at: string | null;
    }>(
      `SELECT id, project_id, name, type, prefix, created_at, last_used_at, revoked_at
       FROM api_keys WHERE project_id = $1 ORDER BY created_at DESC`,
      [projectId]
    );

    const summaries: ApiKeySummary[] = keys.rows.map((k) => ({
      id: k.id,
      projectId: k.project_id,
      name: k.name,
      type: k.type,
      prefix: k.prefix,
      createdAt: k.created_at,
      lastUsedAt: k.last_used_at,
      revokedAt: k.revoked_at,
    }));

    return ok(summaries);
  });

  app.post("/api/v1/projects/:projectId/keys", async (request, reply) => {
    const dev = await requireDeveloper(ctx, request);
    const { projectId } = request.params as { projectId: string };
    const body = createApiKeySchema.parse(request.body);

    const proj = await ctx.db.query<{ id: string }>(
      `SELECT id FROM projects WHERE id = $1 AND developer_id = $2`,
      [projectId, dev.id]
    );
    if (!proj.rows[0]) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }

    const generated = generateApiKey(body.type);
    const keyId = crypto.randomUUID();

    await ctx.db.query(
      `INSERT INTO api_keys (id, project_id, name, type, prefix, key_hash)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [keyId, projectId, body.name.trim(), body.type, generated.prefix, generated.hash]
    );

    await recordActivity(ctx, {
      projectId,
      developerId: dev.id,
      actorType: "developer",
      operation: "API_KEY_CREATED",
      resource: body.name.trim(),
      status: "success",
      durationMs: 0,
      metadata: { type: body.type, prefix: generated.prefix },
    });

    reply.code(201);
    return ok({
      id: keyId,
      projectId,
      name: body.name.trim(),
      type: body.type,
      prefix: generated.prefix,
      key: generated.rawKey, // Shown ONLY once at creation
      createdAt: new Date().toISOString(),
    });
  });

  app.post("/api/v1/projects/:projectId/keys/:keyId/rotate", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const { projectId, keyId } = request.params as { projectId: string; keyId: string };

    const proj = await ctx.db.query<{ id: string }>(
      `SELECT id FROM projects WHERE id = $1 AND developer_id = $2`,
      [projectId, dev.id]
    );
    if (!proj.rows[0]) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }

    const existing = await ctx.db.query<{ id: string; name: string; type: "public" | "secret" }>(
      `SELECT id, name, type FROM api_keys WHERE id = $1 AND project_id = $2 AND revoked_at IS NULL`,
      [keyId, projectId]
    );
    const oldKey = existing.rows[0];
    if (!oldKey) {
      throw new StorXError("NOT_FOUND", "Active API key not found", 404);
    }

    await ctx.db.query(`UPDATE api_keys SET revoked_at = NOW() WHERE id = $1`, [keyId]);

    const generated = generateApiKey(oldKey.type);
    const newId = crypto.randomUUID();
    await ctx.db.query(
      `INSERT INTO api_keys (id, project_id, name, type, prefix, key_hash)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [newId, projectId, oldKey.name, oldKey.type, generated.prefix, generated.hash]
    );

    return ok({
      id: newId,
      projectId,
      name: oldKey.name,
      type: oldKey.type,
      prefix: generated.prefix,
      key: generated.rawKey,
      createdAt: new Date().toISOString(),
    });
  });

  app.delete("/api/v1/projects/:projectId/keys/:keyId", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const { projectId, keyId } = request.params as { projectId: string; keyId: string };

    const proj = await ctx.db.query<{ id: string }>(
      `SELECT id FROM projects WHERE id = $1 AND developer_id = $2`,
      [projectId, dev.id]
    );
    if (!proj.rows[0]) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }

    await ctx.db.query(
      `UPDATE api_keys SET revoked_at = NOW() WHERE id = $1 AND project_id = $2`,
      [keyId, projectId]
    );

    await recordActivity(ctx, {
      projectId,
      developerId: dev.id,
      actorType: "developer",
      operation: "API_KEY_REVOKED",
      resource: keyId,
      status: "success",
      durationMs: 0,
    });

    return ok({ revoked: true });
  });

  // Usage & Activity
  app.get("/api/v1/projects/:projectId/usage", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const { projectId } = request.params as { projectId: string };
    const res = await ctx.db.query<ProjectRow>(
      `SELECT * FROM projects WHERE id = $1 AND developer_id = $2`,
      [projectId, dev.id]
    );
    const project = res.rows[0];
    if (!project || !project.drive_folder_ids) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }

    const { drive } = await resolveDriveForDeveloper(ctx, dev.id, project.storage_mode);
    const [tables, buckets, files] = await Promise.all([
      ctx.dbEngine.listTables(drive, projectId, project.drive_folder_ids),
      ctx.storageEngine.listBuckets(drive, projectId, project.drive_folder_ids),
      ctx.storageEngine.listFiles(drive, projectId, project.drive_folder_ids),
    ]);

    const totalRecords = tables.reduce((acc, t) => acc + t.manifest.totalRecords, 0);
    const dbBytes = tables.reduce(
      (acc, t) => acc + t.manifest.pages.reduce((pAcc, p) => pAcc + p.byteSize, 0),
      0
    );
    const storageBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);

    return ok({
      projectId,
      storageMode: project.storage_mode,
      tableCount: tables.length,
      totalRecords,
      bucketCount: buckets.length,
      fileCount: files.length,
      databaseBytes: dbBytes,
      storageBytes,
      totalBytes: dbBytes + storageBytes,
    });
  });

  app.get("/api/v1/projects/:projectId/activity", async (request) => {
    const dev = await requireDeveloper(ctx, request);
    const { projectId } = request.params as { projectId: string };
    const query = request.query as { limit?: string; operation?: string };
    const limit = Math.min(200, Math.max(1, Number(query.limit ?? 50)));

    const proj = await ctx.db.query<{ id: string }>(
      `SELECT id FROM projects WHERE id = $1 AND developer_id = $2`,
      [projectId, dev.id]
    );
    if (!proj.rows[0]) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }

    const logs = query.operation
      ? await ctx.db.query(
          `SELECT id, project_id, actor_type, operation, resource, status, duration_ms, metadata, created_at
           FROM activity_logs WHERE project_id = $1 AND operation = $2 ORDER BY created_at DESC LIMIT $3`,
          [projectId, query.operation, limit]
        )
      : await ctx.db.query(
          `SELECT id, project_id, actor_type, operation, resource, status, duration_ms, metadata, created_at
           FROM activity_logs WHERE project_id = $1 ORDER BY created_at DESC LIMIT $2`,
          [projectId, limit]
        );

    return ok(logs.rows);
  });
}
