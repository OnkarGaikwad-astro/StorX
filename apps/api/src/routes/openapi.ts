import { FastifyInstance } from "fastify";

export function registerOpenApiRoutes(app: FastifyInstance, apiBaseUrl: string): void {
  app.get("/api/v1/openapi.json", async () => {
    return {
      openapi: "3.0.3",
      info: {
        title: "StorX BaaS API",
        version: "1.0.0",
        description: "Google Drive-Powered Backend-as-a-Service REST API",
      },
      servers: [{ url: apiBaseUrl }],
      paths: {
        "/health": { get: { summary: "API liveness check" } },
        "/health/ready": { get: { summary: "Control plane, coordinator & cache metrics readiness" } },
        "/api/v1/auth/register": { post: { summary: "Register developer account" } },
        "/api/v1/auth/login": { post: { summary: "Login and obtain JWT" } },
        "/api/v1/auth/me": { get: { summary: "Get developer profile and workspaces" } },
        "/api/v1/auth/profile": { patch: { summary: "Update developer name or avatar" } },
        "/api/v1/projects": {
          get: { summary: "List developer projects" },
          post: { summary: "Create project and provision Drive folders" },
        },
        "/api/v1/projects/{projectId}/database/tables": {
          get: { summary: "List tables in project" },
          post: { summary: "Create table" },
        },
        "/api/v1/projects/{projectId}/database/tables/{table}": {
          get: { summary: "Get table schema and manifest" },
          patch: { summary: "Alter table (rename, add/remove columns)" },
          delete: { summary: "Drop table" },
        },
        "/api/v1/projects/{projectId}/database/tables/{table}/records": {
          get: { summary: "Query records" },
          post: { summary: "Insert records" },
          patch: { summary: "Update records" },
          delete: { summary: "Delete records" },
        },
        "/api/v1/projects/{projectId}/database/query": {
          post: { summary: "Execute structured database query (select/insert/update/delete)" },
        },
        "/api/v1/sdk/database/query": {
          post: { summary: "Execute structured database query using API key project binding" },
        },
        "/api/v1/projects/{projectId}/storage/buckets": {
          get: { summary: "List storage buckets" },
          post: { summary: "Create storage bucket" },
        },
        "/api/v1/sdk/storage/buckets": {
          get: { summary: "List storage buckets (API key scoped)" },
          post: { summary: "Create storage bucket (API key scoped)" },
        },
        "/api/v1/sdk/storage/buckets/{bucket}/upload": {
          post: { summary: "Upload file to bucket (multipart or base64 JSON)" },
        },
        "/api/v1/sdk/storage/buckets/{bucket}/files": {
          get: { summary: "List files in bucket" },
        },
        "/api/v1/sdk/storage/buckets/{bucket}/files/{fileId}": {
          get: { summary: "Get file metadata" },
          delete: { summary: "Delete file" },
        },
        "/api/v1/sdk/storage/buckets/{bucket}/files/{fileId}/download": {
          get: { summary: "Download file" },
        },
        "/api/v1/sdk/storage/buckets/{bucket}/files/{fileId}/sign": {
          post: { summary: "Create short-lived signed download URL" },
        },
        "/api/v1/storage/public/{projectId}/{bucket}/{fileId}": {
          get: { summary: "Constant unauthenticated download URL for public buckets" },
        },
        "/api/v1/storage/signed": {
          get: { summary: "Download private file via HMAC-signed token" },
        },
        "/api/v1/integrations/google/status": {
          get: { summary: "Google Drive OAuth connection status" },
        },
      },
    };
  });
}
