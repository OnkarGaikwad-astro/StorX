import { FastifyInstance } from "fastify";
import { signDownloadToken, verifyDownloadToken } from "@storx/auth-engine";
import { ok, StorXError } from "@storx/shared";
import { createBucketSchema } from "@storx/validators";
import { z } from "zod";
import { AppContext, recordActivity } from "../context.js";
import { ProjectRow, requireProjectAccess } from "../middleware/auth.js";
import { resolveDriveForDeveloper } from "../services/drive-resolver.js";

const base64UploadSchema = z.object({
  path: z.string().min(1).max(512),
  mimeType: z.string().default("application/octet-stream"),
  contentBase64: z.string().min(1),
});

const renameSchema = z.object({
  path: z.string().min(1).max(512),
});

const signSchema = z.object({
  expiresInSeconds: z.coerce.number().int().min(10).max(86400).default(300),
});

export function registerStorageRoutes(app: FastifyInstance, ctx: AppContext): void {
  const handleListBuckets = async (projectId?: string, request?: any) => {
    const access = await requireProjectAccess(ctx, request, projectId);
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    return ok(
      await ctx.storageEngine.listBuckets(drive, access.project.id, access.project.drive_folder_ids!)
    );
  };

  app.get("/api/v1/projects/:projectId/storage/buckets", async (request) => {
    const { projectId } = request.params as { projectId: string };
    return handleListBuckets(projectId, request);
  });

  app.get("/api/v1/sdk/storage/buckets", async (request) => {
    return handleListBuckets(undefined, request);
  });

  const handleCreateBucket = async (projectId: string | undefined, request: any, reply: any) => {
    const access = await requireProjectAccess(ctx, request, projectId);
    const body = createBucketSchema.parse(request.body);
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const bucket = await ctx.storageEngine.createBucket(
      drive,
      access.project.id,
      access.project.drive_folder_ids!,
      body
    );
    await recordActivity(ctx, {
      projectId: access.project.id,
      developerId: access.developerId,
      actorType: access.actorType,
      operation: "STORAGE_BUCKET_CREATED",
      resource: body.name,
      status: "success",
      durationMs: 0,
    });
    reply.code(201);
    return ok(bucket);
  };

  app.post("/api/v1/projects/:projectId/storage/buckets", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    return handleCreateBucket(projectId, request, reply);
  });

  app.post("/api/v1/sdk/storage/buckets", async (request, reply) => {
    return handleCreateBucket(undefined, request, reply);
  });

  app.delete("/api/v1/projects/:projectId/storage/buckets/:bucket", async (request) => {
    const { projectId, bucket } = request.params as { projectId: string; bucket: string };
    const access = await requireProjectAccess(ctx, request, projectId);
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    await ctx.storageEngine.deleteBucket(drive, projectId, access.project.drive_folder_ids!, bucket);
    return ok({ deleted: true });
  });

  app.patch("/api/v1/projects/:projectId/storage/buckets/:bucket", async (request) => {
    const { projectId, bucket } = request.params as { projectId: string; bucket: string };
    const access = await requireProjectAccess(ctx, request, projectId);
    const body = z.object({ public: z.boolean() }).parse(request.body);
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const updated = await ctx.storageEngine.updateBucket(
      drive,
      projectId,
      access.project.drive_folder_ids!,
      bucket,
      { public: body.public }
    );
    return ok(updated);
  });

  const handleListFiles = async (
    projectId: string | undefined,
    bucket: string,
    request: any
  ) => {
    const access = await requireProjectAccess(ctx, request, projectId);
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const files = await ctx.storageEngine.listFiles(
      drive,
      access.project.id,
      access.project.drive_folder_ids!,
      bucket
    );
    return ok(files);
  };

  app.get("/api/v1/projects/:projectId/storage/buckets/:bucket/files", async (request) => {
    const { projectId, bucket } = request.params as { projectId: string; bucket: string };
    return handleListFiles(projectId, bucket, request);
  });

  app.get("/api/v1/sdk/storage/buckets/:bucket/files", async (request) => {
    const { bucket } = request.params as { bucket: string };
    return handleListFiles(undefined, bucket, request);
  });

  const handleGetFileMeta = async (
    projectId: string | undefined,
    bucket: string,
    fileId: string,
    request: any
  ) => {
    const access = await requireProjectAccess(ctx, request, projectId);
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const { entry } = await ctx.storageEngine.getFile(
      drive,
      access.project.id,
      access.project.drive_folder_ids!,
      bucket,
      fileId
    );
    return ok(entry);
  };

  app.get(
    "/api/v1/projects/:projectId/storage/buckets/:bucket/files/:fileId",
    async (request) => {
      const { projectId, bucket, fileId } = request.params as {
        projectId: string;
        bucket: string;
        fileId: string;
      };
      return handleGetFileMeta(projectId, bucket, fileId, request);
    }
  );

  app.get("/api/v1/sdk/storage/buckets/:bucket/files/:fileId", async (request) => {
    const { bucket, fileId } = request.params as { bucket: string; fileId: string };
    return handleGetFileMeta(undefined, bucket, fileId, request);
  });

  const handleUpload = async (
    projectId: string | undefined,
    bucket: string,
    request: any,
    reply: any
  ) => {
    const started = Date.now();
    const access = await requireProjectAccess(ctx, request, projectId);
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );

    let filePath: string;
    let mimeType: string;
    let buffer: Buffer;

    if (request.isMultipart()) {
      const part = await request.file();
      if (!part) {
        throw new StorXError("VALIDATION_ERROR", "Missing multipart file", 400);
      }
      buffer = await part.toBuffer();
      filePath = part.filename || `upload_${Date.now()}`;
      mimeType = part.mimetype || "application/octet-stream";
    } else {
      const parsed = base64UploadSchema.parse(request.body);
      filePath = parsed.path;
      mimeType = parsed.mimeType;
      buffer = Buffer.from(parsed.contentBase64, "base64");
    }

    const entry = await ctx.storageEngine.uploadFile(
      drive,
      access.project.id,
      access.project.drive_folder_ids!,
      bucket,
      filePath,
      buffer,
      mimeType
    );

    await recordActivity(ctx, {
      projectId: access.project.id,
      developerId: access.developerId,
      actorType: access.actorType,
      operation: "STORAGE_FILE_UPLOADED",
      resource: `${bucket}/${entry.path}`,
      status: "success",
      durationMs: Date.now() - started,
      metadata: { sizeBytes: entry.sizeBytes },
    });

    reply.code(201);
    return ok(entry);
  };

  app.post("/api/v1/projects/:projectId/storage/buckets/:bucket/upload", async (request, reply) => {
    const { projectId, bucket } = request.params as { projectId: string; bucket: string };
    return handleUpload(projectId, bucket, request, reply);
  });

  app.post("/api/v1/sdk/storage/buckets/:bucket/upload", async (request, reply) => {
    const { bucket } = request.params as { bucket: string };
    return handleUpload(undefined, bucket, request, reply);
  });

  const handleDownload = async (
    projectId: string | undefined,
    bucket: string,
    fileId: string,
    request: any,
    reply: any
  ) => {
    const access = await requireProjectAccess(ctx, request, projectId);
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    const { entry, buffer } = await ctx.storageEngine.downloadFile(
      drive,
      access.project.id,
      access.project.drive_folder_ids!,
      bucket,
      fileId
    );
    reply.header("Content-Type", entry.mimeType);
    reply.header("Content-Disposition", `inline; filename="${entry.name}"`);
    return reply.send(buffer);
  };

  app.get(
    "/api/v1/projects/:projectId/storage/buckets/:bucket/files/:fileId/download",
    async (request, reply) => {
      const { projectId, bucket, fileId } = request.params as {
        projectId: string;
        bucket: string;
        fileId: string;
      };
      return handleDownload(projectId, bucket, fileId, request, reply);
    }
  );

  app.get(
    "/api/v1/sdk/storage/buckets/:bucket/files/:fileId/download",
    async (request, reply) => {
      const { bucket, fileId } = request.params as { bucket: string; fileId: string };
      return handleDownload(undefined, bucket, fileId, request, reply);
    }
  );

  // Create signed download URL
  const handleSign = async (
    projectId: string | undefined,
    bucket: string,
    fileId: string,
    request: any
  ) => {
    const access = await requireProjectAccess(ctx, request, projectId);
    const body = signSchema.parse(request.body ?? {});
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    // Verify file exists
    await ctx.storageEngine.getFile(
      drive,
      access.project.id,
      access.project.drive_folder_ids!,
      bucket,
      fileId
    );

    const exp = Date.now() + body.expiresInSeconds * 1000;
    const token = signDownloadToken(
      { projectId: access.project.id, bucket, fileId, exp },
      ctx.config.JWT_SECRET
    );
    return ok({
      signedUrl: `${ctx.config.API_BASE_URL}/api/v1/storage/signed?token=${encodeURIComponent(token)}`,
      expiresAt: new Date(exp).toISOString(),
    });
  };

  app.post(
    "/api/v1/projects/:projectId/storage/buckets/:bucket/files/:fileId/sign",
    async (request) => {
      const { projectId, bucket, fileId } = request.params as {
        projectId: string;
        bucket: string;
        fileId: string;
      };
      return handleSign(projectId, bucket, fileId, request);
    }
  );

  app.post("/api/v1/sdk/storage/buckets/:bucket/files/:fileId/sign", async (request) => {
    const { bucket, fileId } = request.params as { bucket: string; fileId: string };
    return handleSign(undefined, bucket, fileId, request);
  });

  // Constant unauthenticated public download endpoint (only for public buckets)
  app.get("/api/v1/storage/public/:projectId/:bucket/:fileId", async (request, reply) => {
    const { projectId, bucket, fileId } = request.params as {
      projectId: string;
      bucket: string;
      fileId: string;
    };
    const projRes = await ctx.db.query<ProjectRow>(
      `SELECT * FROM projects WHERE id = $1`,
      [projectId]
    );
    const project = projRes.rows[0];
    if (!project || !project.drive_folder_ids) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      project.developer_id,
      project.storage_mode
    );
    const { entry, bucket: bucketInfo, buffer } = await ctx.storageEngine.downloadFile(
      drive,
      project.id,
      project.drive_folder_ids,
      bucket,
      fileId
    );
    if (!bucketInfo.public) {
      throw new StorXError(
        "FORBIDDEN",
        "This bucket is private. Switch the bucket to Public or use a signed URL.",
        403
      );
    }
    reply.header("Content-Type", entry.mimeType);
    reply.header("Content-Disposition", `inline; filename="${entry.name}"`);
    reply.header("Cache-Control", "public, max-age=3600");
    return reply.send(buffer);
  });

  // Public signed download endpoint
  app.get("/api/v1/storage/signed", async (request, reply) => {
    const { token } = request.query as { token?: string };
    if (!token) {
      throw new StorXError("VALIDATION_ERROR", "Missing signed token", 400);
    }
    const payload = verifyDownloadToken(token, ctx.config.JWT_SECRET);
    const projRes = await ctx.db.query<ProjectRow>(
      `SELECT * FROM projects WHERE id = $1`,
      [payload.projectId]
    );
    const project = projRes.rows[0];
    if (!project || !project.drive_folder_ids) {
      throw new StorXError("PROJECT_NOT_FOUND", "Project not found", 404);
    }
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      project.developer_id,
      project.storage_mode
    );
    const { entry, buffer } = await ctx.storageEngine.downloadFile(
      drive,
      project.id,
      project.drive_folder_ids,
      payload.bucket,
      payload.fileId
    );
    reply.header("Content-Type", entry.mimeType);
    reply.header("Content-Disposition", `inline; filename="${entry.name}"`);
    return reply.send(buffer);
  });

  app.patch(
    "/api/v1/projects/:projectId/storage/buckets/:bucket/files/:fileId",
    async (request) => {
      const { projectId, bucket, fileId } = request.params as {
        projectId: string;
        bucket: string;
        fileId: string;
      };
      const access = await requireProjectAccess(ctx, request, projectId);
      const body = renameSchema.parse(request.body);
      const { drive } = await resolveDriveForDeveloper(
        ctx,
        access.developerId,
        access.project.storage_mode
      );
      const renamed = await ctx.storageEngine.renameFile(
        drive,
        projectId,
        access.project.drive_folder_ids!,
        bucket,
        fileId,
        body.path
      );
      return ok(renamed);
    }
  );

  const handleDeleteFile = async (
    projectId: string | undefined,
    bucket: string,
    fileId: string,
    request: any
  ) => {
    const access = await requireProjectAccess(ctx, request, projectId);
    const { drive } = await resolveDriveForDeveloper(
      ctx,
      access.developerId,
      access.project.storage_mode
    );
    await ctx.storageEngine.deleteFile(
      drive,
      access.project.id,
      access.project.drive_folder_ids!,
      bucket,
      fileId
    );
    await recordActivity(ctx, {
      projectId: access.project.id,
      developerId: access.developerId,
      actorType: access.actorType,
      operation: "STORAGE_FILE_DELETED",
      resource: `${bucket}/${fileId}`,
      status: "success",
      durationMs: 0,
    });
    return ok({ deleted: true });
  };

  app.delete(
    "/api/v1/projects/:projectId/storage/buckets/:bucket/files/:fileId",
    async (request) => {
      const { projectId, bucket, fileId } = request.params as {
        projectId: string;
        bucket: string;
        fileId: string;
      };
      return handleDeleteFile(projectId, bucket, fileId, request);
    }
  );

  app.delete("/api/v1/sdk/storage/buckets/:bucket/files/:fileId", async (request) => {
    const { bucket, fileId } = request.params as { bucket: string; fileId: string };
    return handleDeleteFile(undefined, bucket, fileId, request);
  });
}
