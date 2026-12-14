import crypto from "node:crypto";
import { ColumnDefinition, StoredRecord, StorXError, TableSchema } from "@storx/shared";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function coerceAndValidateValue(col: ColumnDefinition, value: unknown): unknown {
  if (value === undefined || value === null) {
    if (!col.nullable) {
      throw new StorXError(
        "SCHEMA_VIOLATION",
        `Column '${col.name}' cannot be null`,
        400
      );
    }
    return null;
  }

  switch (col.type) {
    case "string":
    case "text": {
      if (typeof value !== "string") {
        throw new StorXError("SCHEMA_VIOLATION", `Column '${col.name}' must be a string`, 400);
      }
      return value;
    }
    case "uuid": {
      if (typeof value !== "string" || !UUID_RE.test(value)) {
        throw new StorXError("SCHEMA_VIOLATION", `Column '${col.name}' must be a valid UUID`, 400);
      }
      return value;
    }
    case "integer": {
      const n = typeof value === "number" ? value : Number(value);
      if (!Number.isInteger(n)) {
        throw new StorXError("SCHEMA_VIOLATION", `Column '${col.name}' must be an integer`, 400);
      }
      return n;
    }
    case "float": {
      const n = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(n)) {
        throw new StorXError("SCHEMA_VIOLATION", `Column '${col.name}' must be a finite number`, 400);
      }
      return n;
    }
    case "boolean": {
      if (typeof value !== "boolean") {
        throw new StorXError("SCHEMA_VIOLATION", `Column '${col.name}' must be a boolean`, 400);
      }
      return value;
    }
    case "timestamp":
    case "date": {
      if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
        throw new StorXError(
          "SCHEMA_VIOLATION",
          `Column '${col.name}' must be a valid ISO date/timestamp string`,
          400
        );
      }
      return col.type === "date" ? value.slice(0, 10) : new Date(value).toISOString();
    }
    case "json": {
      if (typeof value === "object") return value;
      if (typeof value === "string") {
        try {
          return JSON.parse(value);
        } catch {
          throw new StorXError("SCHEMA_VIOLATION", `Column '${col.name}' must be valid JSON`, 400);
        }
      }
      throw new StorXError("SCHEMA_VIOLATION", `Column '${col.name}' must be valid JSON`, 400);
    }
  }
}

export function buildInsertRecord(
  schema: TableSchema,
  input: Record<string, unknown>
): StoredRecord {
  const now = new Date().toISOString();
  const out: Record<string, unknown> = {};

  for (const col of schema.columns) {
    let val = input[col.name];

    if (val === undefined) {
      if (col.name === schema.primaryKey && col.type === "uuid") {
        val = crypto.randomUUID();
      } else if (col.defaultValue !== undefined) {
        val = col.defaultValue;
      } else if ((col.name === "created_at" || col.name === "updated_at") && col.type === "timestamp") {
        val = now;
      } else if (col.nullable) {
        val = null;
      }
    }

    out[col.name] = coerceAndValidateValue(col, val);
  }

  return {
    ...out,
    _created_at: now,
    _updated_at: now,
    _version: 1,
  };
}

export function applyRecordUpdate(
  schema: TableSchema,
  existing: StoredRecord,
  patch: Record<string, unknown>
): StoredRecord {
  const now = new Date().toISOString();
  const updated: Record<string, unknown> = { ...existing };

  for (const [key, val] of Object.entries(patch)) {
    if (key.startsWith("_")) continue;
    if (key === schema.primaryKey) {
      throw new StorXError("SCHEMA_VIOLATION", "Primary key cannot be modified", 400);
    }
    const col = schema.columns.find((c) => c.name === key);
    if (!col) {
      throw new StorXError("COLUMN_NOT_FOUND", `Column '${key}' does not exist on '${schema.name}'`, 400);
    }
    updated[key] = coerceAndValidateValue(col, val);
  }

  if (schema.columns.some((c) => c.name === "updated_at" && c.type === "timestamp") && patch.updated_at === undefined) {
    updated.updated_at = now;
  }

  return {
    ...updated,
    _created_at: existing._created_at,
    _updated_at: now,
    _version: (existing._version ?? 1) + 1,
  };
}
