import {
  DriveProjectFolderIds,
  FilterCondition,
  FilterGroup,
  OrderByClause,
  SelectQuery,
  StoredRecord,
  TableSchema,
} from "@storx/shared";
import { DriveAdapter } from "@storx/drive-adapter";
import { DatabaseEngine } from "@storx/database-engine";

function isFilterGroup(item: FilterCondition | FilterGroup): item is FilterGroup {
  return "logic" in item && "conditions" in item;
}

export function evaluateCondition(record: StoredRecord, cond: FilterCondition): boolean {
  const val = record[cond.column];
  const target = cond.value;

  switch (cond.op) {
    case "eq":
      return val === target;
    case "neq":
      return val !== target;
    case "is_null":
      return val === null || val === undefined;
    case "is_not_null":
      return val !== null && val !== undefined;
    case "in":
      return Array.isArray(target) && target.includes(val);
    case "gt":
      return val !== null && val !== undefined && (val as number | string) > (target as number | string);
    case "gte":
      return val !== null && val !== undefined && (val as number | string) >= (target as number | string);
    case "lt":
      return val !== null && val !== undefined && (val as number | string) < (target as number | string);
    case "lte":
      return val !== null && val !== undefined && (val as number | string) <= (target as number | string);
    case "ilike": {
      if (typeof val !== "string" || typeof target !== "string") return false;
      const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".");
      return new RegExp(`^${escaped}$`, "i").test(val);
    }
  }
}

export function compilePredicate(
  where?: FilterGroup | FilterCondition[]
): (record: StoredRecord) => boolean {
  if (!where) return () => true;

  if (Array.isArray(where)) {
    if (where.length === 0) return () => true;
    return (record) => where.every((c) => evaluateCondition(record, c));
  }

  const evalGroup = (group: FilterGroup, record: StoredRecord): boolean => {
    if (group.conditions.length === 0) return true;
    const fn = (item: FilterCondition | FilterGroup) =>
      isFilterGroup(item) ? evalGroup(item, record) : evaluateCondition(record, item);
    return group.logic === "AND" ? group.conditions.every(fn) : group.conditions.some(fn);
  };

  return (record) => evalGroup(where, record);
}

function compareRecords(a: StoredRecord, b: StoredRecord, orderBy: OrderByClause[]): number {
  for (const clause of orderBy) {
    const va = a[clause.column];
    const vb = b[clause.column];
    if (va === vb) continue;
    if (va === null || va === undefined) return clause.direction === "asc" ? -1 : 1;
    if (vb === null || vb === undefined) return clause.direction === "asc" ? 1 : -1;
    const cmp = va < vb ? -1 : 1;
    return clause.direction === "asc" ? cmp : -cmp;
  }
  return 0;
}

function projectRecord(
  record: StoredRecord,
  columns?: string[]
): Record<string, unknown> {
  if (!columns || columns.length === 0 || columns.includes("*")) {
    return record;
  }
  const out: Record<string, unknown> = {};
  for (const col of columns) {
    if (col in record) {
      out[col] = record[col];
    }
  }
  return out;
}

function extractSinglePkLookup(
  schema: TableSchema,
  where?: FilterGroup | FilterCondition[]
): string | null {
  if (!where) return null;
  const conditions = Array.isArray(where)
    ? where
    : where.logic === "AND"
      ? where.conditions
      : [];
  if (conditions.length !== 1) return null;
  const first = conditions[0];
  if (!first || isFilterGroup(first)) return null;
  if (first.column === schema.primaryKey && first.op === "eq" && first.value !== undefined) {
    return String(first.value);
  }
  return null;
}

export interface SelectResult {
  records: Record<string, unknown>[];
  total: number;
}

export class QueryEngine {
  constructor(private readonly db: DatabaseEngine) {}

  async select(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    query: SelectQuery = {}
  ): Promise<SelectResult> {
    const schema = await this.db.getSchema(drive, projectId, folders, tableName);
    const pkLookup = extractSinglePkLookup(schema, query.where);

    let matched: StoredRecord[];
    if (pkLookup !== null) {
      const rec = await this.db.readRecordByPk(drive, projectId, folders, tableName, pkLookup);
      matched = rec ? [rec] : [];
    } else {
      const all = await this.db.readAllRecords(drive, projectId, folders, tableName);
      const predicate = compilePredicate(query.where);
      matched = all.filter(predicate);
    }

    const total = matched.length;

    if (query.orderBy && query.orderBy.length > 0) {
      matched = [...matched].sort((a, b) => compareRecords(a, b, query.orderBy!));
    }

    const offset = query.offset ?? 0;
    const limit = query.limit ?? matched.length;
    const sliced = matched.slice(offset, offset + limit);

    return {
      records: sliced.map((r) => projectRecord(r, query.columns)),
      total,
    };
  }

  async insert(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    records: Record<string, unknown> | Record<string, unknown>[],
    idempotencyKey?: string
  ): Promise<StoredRecord[]> {
    const arr = Array.isArray(records) ? records : [records];
    return this.db.insertRecords(drive, projectId, folders, tableName, arr, idempotencyKey);
  }

  async update(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    values: Record<string, unknown>,
    where?: FilterGroup | FilterCondition[],
    idempotencyKey?: string
  ): Promise<StoredRecord[]> {
    const predicate = compilePredicate(where);
    return this.db.updateRecords(drive, projectId, folders, tableName, predicate, values, idempotencyKey);
  }

  async delete(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    where?: FilterGroup | FilterCondition[],
    idempotencyKey?: string
  ): Promise<StoredRecord[]> {
    const predicate = compilePredicate(where);
    return this.db.deleteRecords(drive, projectId, folders, tableName, predicate, idempotencyKey);
  }
}
