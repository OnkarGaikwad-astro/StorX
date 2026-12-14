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
        "/health/ready": { get: { summary: "Control plane & coordinator readiness" } },
        "/api/v1/auth/register": { post: { summary: "Register developer account" } },
        "/api/v1/auth/login": { post: { summary: "Login and obtain JWT" } },
        "/api/v1/projects": {
          get: { summary: "List developer projects" },
          post: { summary: "Create project and provision Drive folders" },
        },
        "/api/v1/projects/{projectId}/database/tables": {
          get: { summary: "List tables in project" },
          post: { summary: "Create table" },
        },
        "/api/v1/projects/{projectId}/database/tables/{table}/records": {
          get: { summary: "Query records" },
          post: { summary: "Insert records" },
          patch: { summary: "Update records" },
          delete: { summary: "Delete records" },
        },
        "/api/v1/projects/{projectId}/storage/buckets": {
          get: { summary: "List storage buckets" },
          post: { summary: "Create storage bucket" },
        },
        "/api/v1/integrations/google/status": {
          get: { summary: "Google Drive OAuth connection status" },
        },
      },
    };
  });
}
