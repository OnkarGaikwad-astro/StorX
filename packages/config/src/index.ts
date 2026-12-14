import { config as loadDotenv } from "dotenv";
import path from "node:path";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1).default("pglite://./.storx-data/control-plane"),
  REDIS_URL: z.string().optional().default(""),
  GOOGLE_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
  GOOGLE_REDIRECT_URI: z
    .string()
    .url()
    .default("http://localhost:4000/api/v1/integrations/google/callback"),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)")
    .default("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
  JWT_SECRET: z
    .string()
    .min(16, "JWT_SECRET must be at least 16 characters")
    .default("storx-dev-jwt-secret-change-in-production-min-32-chars"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_BASE_URL: z.string().url().default("http://localhost:4000"),
  DASHBOARD_URL: z.string().url().default("http://localhost:3000"),
  LOCAL_DRIVE_ROOT: z.string().default("./.storx-data/drive"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export type AppConfig = z.infer<typeof envSchema> & {
  googleOAuthConfigured: boolean;
};

let cachedConfig: AppConfig | null = null;

export function loadConfig(envOverrides?: Record<string, string | undefined>): AppConfig {
  if (cachedConfig && !envOverrides) {
    return cachedConfig;
  }

  // Load .env from repo root or cwd
  loadDotenv({ path: path.resolve(process.cwd(), ".env") });
  loadDotenv({ path: path.resolve(process.cwd(), "../../.env") });

  const merged = { ...process.env, ...envOverrides };
  const parsed = envSchema.safeParse(merged);

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid StorX environment configuration:\n${formatted}`);
  }

  if (parsed.data.NODE_ENV === "production") {
    if (
      parsed.data.TOKEN_ENCRYPTION_KEY ===
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    ) {
      throw new Error("Production requires a non-default TOKEN_ENCRYPTION_KEY.");
    }
    if (parsed.data.JWT_SECRET.includes("change-in-production")) {
      throw new Error("Production requires a non-default JWT_SECRET.");
    }
    if (
      parsed.data.GOOGLE_CLIENT_ID &&
      !parsed.data.GOOGLE_REDIRECT_URI.startsWith("https://")
    ) {
      throw new Error("Production GOOGLE_REDIRECT_URI must use HTTPS.");
    }
  }

  const config: AppConfig = {
    ...parsed.data,
    googleOAuthConfigured: Boolean(
      parsed.data.GOOGLE_CLIENT_ID && parsed.data.GOOGLE_CLIENT_SECRET
    ),
  };

  if (!envOverrides) {
    cachedConfig = config;
  }

  return config;
}
