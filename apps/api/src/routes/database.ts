import { FastifyInstance } from "fastify";
import { ok, StorXError } from "@storx/shared";
import {
  alterTableSchema,
  createTableSchema,
  deleteRecordsSchema,
  executeQuerySchema,
  insertRecordsSchema,
  selectQuerySchema,
  updateRecordsSchema,
} from "@storx/validators";
import { AppContext, recordActivity } from "../context.js";
import { ProjectAccessContext, requireProjectAccess } from "../middleware/auth.js";
import { resolveDriveForDeveloper } from "../services/drive-resolver.js";

async function executeQueryForAccess(
  ctx: AppContext,
  access: ProjectAccessContext,
  body: ReturnType<typeof executeQuerySchema.parse>
) {
  const started = Date.now();
  const folders = access.project.drive_folder_ids;
  if (!folders) {
    throw new StorXError("PROJECT_NOT_FOUND", "Project storage folders not initialized", 500);
  }
  const { drive } = await resolveDriveForDeveloper(
    ctx,
    access.developerId,
    access.project.storage_mode
  );

  let data: unknown;
  switch (body.action) {
    case "select": {
      data = await ctx.queryEngine.select(drive, access.project.id, folders, body.table, {
        columns: body.columns,
        where: body.where,
        orderBy: body.orderBy,
        limit: body.limit,
        offset: body.offset,
      });
      break;
    }
    case "insert": {
      if (!body.records) {
        throw new StorXError("VALIDATION_ERROR", "Missing 'records' for insert", 400);
      }
      data = await ctx.queryEngine.insert(
        drive,
        access.project.id,
        folders,
        body.table,
        body.records,
        body.idempotencyKey
      );
      break;
    }
    case "update": {
      if (!body.values) {
        throw new StorXError("VALIDATION_ERROR", "Missing 'values' for update", 400);
      }
      data = await ctx.queryEngine.update(
        drive,
        access.project.id,
        folders,
        body.table,
        body.values,
        body.where,
        body.idempotencyKey
      );
      break;
    }
    case "delete": {
      data = await ctx.queryEngine.delete(
        drive,
        access.project.id,
        folders,
        body.table,
        body.where,
        body.idempotencyKey
      );
      break;
    }
  }

  await recordActivity(ctx, {
    projectId: access.project.id,
    developerId: access.developerId,
    actorType: access.actorType,
    operation: `DB_${body.action.toUpperCase()}`,
    resource: body.table,
    status: "success",
    durationMs: Date.now() - started,
  });

  return data;
}

export function registerDatabaseRoutes(app: FastifyInstance, ctx: AppContext): void {
  // List tables
  app.get("/api/v1/projects/:projectId/database/tables", async (request) => {
    const { projectId } = request.params as { projectId: string };
    const access = await requireProjectAccess(ctx, request, projectId);
    const folders = access.project.drive_folder_ids!;
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const tables = await ctx.dbEngine.listTables(drive, projectId, folders);
    return ok(tables);
  });

  // Create table (Developer or Secret Key only)
  app.post("/api/v1/projects/:projectId/database/tables", async (request, reply) => {
    const started = Date.now();
    const { projectId } = request.params as { projectId: string };
    const access = await requireProjectAccess(ctx, request, projectId, {
      requireSecretOrDeveloper: true,
    });
    const body = createTableSchema.parse(request.body);
    const folders = access.project.drive_folder_ids!;
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );

    const created = await ctx.dbEngine.createTable(drive, projectId, folders, body);

    await recordActivity(ctx, {
      projectId,
      developerId: access.developerId,
      actorType: access.actorType,
      operation: "DB_CREATE_TABLE",
      resource: body.name,
      status: "success",
      durationMs: Date.now() - started,
    });

    reply.code(201);
    return ok(created);
  });

  // Get single table
  app.get("/api/v1/projects/:projectId/database/tables/:table", async (request) => {
    const { projectId, table } = request.params as { projectId: string; table: string };
    const access = await requireProjectAccess(ctx, request, projectId);
    const folders = access.project.drive_folder_ids!;
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const details = await ctx.dbEngine.getTable(drive, projectId, folders, table);
    return ok(details);
  });

  // Alter table
  app.patch("/api/v1/projects/:projectId/database/tables/:table", async (request) => {
    const { projectId, table } = request.params as { projectId: string; table: string };
    const access = await requireProjectAccess(ctx, request, projectId, {
      requireSecretOrDeveloper: true,
    });
    const body = alterTableSchema.parse(request.body);
    const folders = access.project.drive_folder_ids!;
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const updated = await ctx.dbEngine.alterTable(drive, projectId, folders, table, body);
    return ok(updated);
  });

  // Drop table
  app.delete("/api/v1/projects/:projectId/database/tables/:table", async (request) => {
    const { projectId, table } = request.params as { projectId: string; table: string };
    const access = await requireProjectAccess(ctx, request, projectId, {
      requireSecretOrDeveloper: true,
    });
    const folders = access.project.drive_folder_ids!;
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    await ctx.dbEngine.dropTable(drive, projectId, folders, table);
    return ok({ deleted: true });
  });

  // Records GET (select)
  app.get("/api/v1/projects/:projectId/database/tables/:table/records", async (request) => {
    const { projectId, table } = request.params as { projectId: string; table: string };
    const access = await requireProjectAccess(ctx, request, projectId);
    const q = request.query as {
      limit?: string;
      offset?: string;
      orderBy?: string;
      orderDir?: "asc" | "desc";
      filterCol?: string;
      filterOp?: string;
      filterVal?: string;
    };

    const parsed = selectQuerySchema.parse({
      limit: q.limit,
      offset: q.offset,
      orderBy: q.orderBy ? [{ column: q.orderBy, direction: q.orderDir ?? "asc" }] : undefined,
      where:
        q.filterCol && q.filterOp
          ? [{ column: q.filterCol, op: q.filterOp, value: q.filterVal }]
          : undefined,
    });

    const folders = access.project.drive_folder_ids!;
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const res = await ctx.queryEngine.select(drive, projectId, folders, table, parsed);
    return ok(res);
  });

  // Records POST (insert)
  app.post("/api/v1/projects/:projectId/database/tables/:table/records", async (request, reply) => {
    const { projectId, table } = request.params as { projectId: string; table: string };
    const access = await requireProjectAccess(ctx, request, projectId);
    const body = insertRecordsSchema.parse(request.body);
    const folders = access.project.drive_folder_ids!;
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const inserted = await ctx.queryEngine.insert(
      drive,
      projectId,
      folders,
      table,
      body.records,
      body.idempotencyKey
    );
    reply.code(201);
    return ok(inserted);
  });

  // Records PATCH (update)
  app.patch("/api/v1/projects/:projectId/database/tables/:table/records", async (request) => {
    const { projectId, table } = request.params as { projectId: string; table: string };
    const access = await requireProjectAccess(ctx, request, projectId);
    const body = updateRecordsSchema.parse(request.body);
    const folders = access.project.drive_folder_ids!;
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const updated = await ctx.queryEngine.update(
      drive,
      projectId,
      folders,
      table,
      body.values,
      body.where,
      body.idempotencyKey
    );
    return ok(updated);
  });

  // Records DELETE
  app.delete("/api/v1/projects/:projectId/database/tables/:table/records", async (request) => {
    const { projectId, table } = request.params as { projectId: string; table: string };
    const access = await requireProjectAccess(ctx, request, projectId);
    const body = deleteRecordsSchema.parse(request.body ?? {});
    const folders = access.project.drive_folder_ids!;
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const deleted = await ctx.queryEngine.delete(
      drive,
      projectId,
      folders,
      table,
      body.where,
      body.idempotencyKey
    );
    return ok(deleted);
  });

  // Structured Query Endpoint (project-scoped)
  app.post("/api/v1/projects/:projectId/database/query", async (request) => {
    const { projectId } = request.params as { projectId: string };
    const access = await requireProjectAccess(ctx, request, projectId);
    const body = executeQuerySchema.parse(request.body);
    const data = await executeQueryForAccess(ctx, access, body);
    return ok(data);
  });

  // Structured Query Endpoint (SDK API-key auto-resolved project)
  app.post("/api/v1/sdk/database/query", async (request) => {
    const access = await requireProjectAccess(ctx, request);
    const body = executeQuerySchema.parse(request.body);
    const data = await executeQueryForAccess(ctx, access, body);
    return ok(data);
  });
}
