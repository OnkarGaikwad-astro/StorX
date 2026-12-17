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
    case "like": {
      if (typeof val !== "string" || typeof target !== "string") return false;
      const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".");
      return new RegExp(`^${escaped}$`).test(val);
    }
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

function extractSingleEquality(
  where?: FilterGroup | FilterCondition[]
): { column: string; value: string } | null {
  if (!where) return null;
  const conditions = Array.isArray(where)
    ? where
    : where.logic === "AND"
      ? where.conditions
      : [];
  if (conditions.length !== 1) return null;
  const first = conditions[0];
  if (!first || isFilterGroup(first)) return null;
  if (first.op === "eq" && first.value !== undefined && first.value !== null) {
    return { column: first.column, value: String(first.value) };
  }
  return null;
}

function hasWhereConditions(where?: FilterGroup | FilterCondition[]): boolean {
  if (!where) return false;
  if (Array.isArray(where)) return where.length > 0;
  return where.conditions.length > 0;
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
    const singleEq = extractSingleEquality(query.where);

    // Fast-path 1: Primary Key index lookup
    if (singleEq && singleEq.column === schema.primaryKey) {
      const rec = await this.db.readRecordByPk(drive, projectId, folders, tableName, singleEq.value);
      const matched = rec ? [rec] : [];
      const offset = query.offset ?? 0;
      const limit = query.limit ?? matched.length;
      return {
        records: matched.slice(offset, offset + limit).map((r) => projectRecord(r, query.columns)),
        total: matched.length,
      };
    }

    // Fast-path 2: Unique column index lookup
    if (
      singleEq &&
      schema.columns.some((c) => c.name === singleEq.column && c.unique)
    ) {
      const rec = await this.db.readRecordByUnique(
        drive,
        projectId,
        folders,
        tableName,
        singleEq.column,
        singleEq.value
      );
      const matched = rec ? [rec] : [];
      const offset = query.offset ?? 0;
      const limit = query.limit ?? matched.length;
      return {
        records: matched.slice(offset, offset + limit).map((r) => projectRecord(r, query.columns)),
        total: matched.length,
      };
    }

    // Fast-path 3: Direct page slice when no WHERE and no ORDER BY
    const hasFilter = hasWhereConditions(query.where);
    const hasOrder = Boolean(query.orderBy && query.orderBy.length > 0);
    if (!hasFilter && !hasOrder && query.limit !== undefined) {
      const slice = await this.db.readPageSlice(
        drive,
        projectId,
        folders,
        tableName,
        query.offset ?? 0,
        query.limit
      );
      return {
        records: slice.records.map((r) => projectRecord(r, query.columns)),
        total: slice.total,
      };
    }

    // General path: bounded parallel page loading + filter + sort
    const all = await this.db.readAllRecords(drive, projectId, folders, tableName);
    const predicate = compilePredicate(query.where);
    let matched = hasFilter ? all.filter(predicate) : all;
    const total = matched.length;

    if (hasOrder) {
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

  private async resolveTargetPks(
    drive: DriveAdapter,
    projectId: string,
    folders: DriveProjectFolderIds,
    tableName: string,
    where?: FilterGroup | FilterCondition[]
  ): Promise<string[] | undefined> {
    const singleEq = extractSingleEquality(where);
    if (!singleEq) return undefined;

    const schema = await this.db.getSchema(drive, projectId, folders, tableName);
    if (singleEq.column === schema.primaryKey) {
      return [singleEq.value];
    }
    if (schema.columns.some((c) => c.name === singleEq.column && c.unique)) {
      const pks = await this.db.resolvePksByUnique(
        drive,
        projectId,
        folders,
        tableName,
        singleEq.column,
        singleEq.value
      );
      return pks ?? undefined;
    }
    return undefined;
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
    const targetPks = await this.resolveTargetPks(drive, projectId, folders, tableName, where);
    return this.db.updateRecords(
      drive,
      projectId,
      folders,
      tableName,
      predicate,
      values,
      idempotencyKey,
      targetPks
    );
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
    const targetPks = await this.resolveTargetPks(drive, projectId, folders, tableName, where);
    return this.db.deleteRecords(
      drive,
      projectId,
      folders,
      tableName,
      predicate,
      idempotencyKey,
      targetPks
    );
  }
}
