import { z } from "zod";

export const identifierRegex = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

export const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(120),
});

export const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(128),
});

export const createWorkspaceSchema = z.object({
  name: z.string().min(1).max(100),
});

export const createProjectSchema = z.object({
  name: z.string().min(1).max(100),
  workspaceId: z.string().uuid().optional(),
  environment: z.enum(["development", "staging", "production"]).default("development"),
});

export const updateProjectSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  environment: z.enum(["development", "staging", "production"]).optional(),
});

export const columnTypeSchema = z.enum([
  "string",
  "integer",
  "float",
  "boolean",
  "text",
  "timestamp",
  "date",
  "json",
  "uuid",
]);

export const columnDefinitionSchema = z.object({
  name: z.string().regex(identifierRegex, "Invalid column name"),
  type: columnTypeSchema,
  nullable: z.boolean().default(true),
  unique: z.boolean().optional().default(false),
  defaultValue: z.unknown().optional(),
});

export const createTableSchema = z.object({
  name: z.string().regex(identifierRegex, "Invalid table name"),
  primaryKey: z.string().regex(identifierRegex).default("id"),
  columns: z.array(columnDefinitionSchema).min(1).max(100),
});

export const alterTableSchema = z.object({
  renameTo: z.string().regex(identifierRegex).optional(),
  addColumns: z.array(columnDefinitionSchema).optional(),
  removeColumns: z.array(z.string().regex(identifierRegex)).optional(),
});

export const filterOperatorSchema = z.enum([
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "is_null",
  "is_not_null",
  "like",
  "ilike",
]);

export const filterConditionSchema = z.object({
  column: z.string().regex(identifierRegex),
  op: filterOperatorSchema,
  value: z.unknown().optional(),
});

export interface FilterGroupInput {
  logic: "AND" | "OR";
  conditions: Array<z.infer<typeof filterConditionSchema> | FilterGroupInput>;
}

export const filterGroupSchema: z.ZodType<FilterGroupInput> = z.lazy(() =>
  z.object({
    logic: z.enum(["AND", "OR"]),
    conditions: z.array(z.union([filterConditionSchema, filterGroupSchema])),
  })
);

export const orderBySchema = z.object({
  column: z.string().regex(identifierRegex),
  direction: z.enum(["asc", "desc"]).default("asc"),
});

export const selectQuerySchema = z.object({
  columns: z.array(z.string()).optional(),
  where: z.union([filterGroupSchema, z.array(filterConditionSchema)]).optional(),
  orderBy: z.array(orderBySchema).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const insertRecordsSchema = z.object({
  records: z.union([
    z.record(z.unknown()),
    z.array(z.record(z.unknown())).min(1).max(500),
  ]),
  idempotencyKey: z.string().max(128).optional(),
});

export const updateRecordsSchema = z.object({
  values: z.record(z.unknown()),
  where: z.union([filterGroupSchema, z.array(filterConditionSchema)]).optional(),
  idempotencyKey: z.string().max(128).optional(),
});

export const deleteRecordsSchema = z.object({
  where: z.union([filterGroupSchema, z.array(filterConditionSchema)]).optional(),
  idempotencyKey: z.string().max(128).optional(),
});

export const executeQuerySchema = z.object({
  table: z.string().regex(identifierRegex),
  action: z.enum(["select", "insert", "update", "delete"]),
  columns: z.array(z.string()).optional(),
  where: z.union([filterGroupSchema, z.array(filterConditionSchema)]).optional(),
  orderBy: z.array(orderBySchema).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  records: z.union([z.record(z.unknown()), z.array(z.record(z.unknown()))]).optional(),
  values: z.record(z.unknown()).optional(),
  idempotencyKey: z.string().max(128).optional(),
});

export const createBucketSchema = z.object({
  name: z
    .string()
    .regex(/^[a-z0-9][a-z0-9_-]{1,62}$/, "Bucket name must be lowercase alphanumeric with - or _"),
  public: z.boolean().default(false),
  allowedMimeTypes: z.array(z.string()).optional(),
  maxFileSizeBytes: z.number().int().positive().max(50 * 1024 * 1024).optional(),
});

export const createApiKeySchema = z.object({
  name: z.string().min(1).max(80),
  type: z.enum(["public", "secret"]),
});
