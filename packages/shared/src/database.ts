export type ColumnType =
  | "string"
  | "integer"
  | "float"
  | "boolean"
  | "text"
  | "timestamp"
  | "date"
  | "json"
  | "uuid";

export interface ColumnDefinition {
  name: string;
  type: ColumnType;
  nullable: boolean;
  unique?: boolean;
  defaultValue?: unknown;
}

export interface TableSchema {
  name: string;
  version: number;
  primaryKey: string;
  columns: ColumnDefinition[];
  createdAt: string;
  updatedAt: string;
}

export interface StoredRecord {
  [key: string]: unknown;
  _created_at: string;
  _updated_at: string;
  _version: number;
}

export interface PageFile {
  pageId: string;
  table: string;
  version: number;
  records: StoredRecord[];
  createdAt: string;
}

export interface ManifestPageEntry {
  pageId: string;
  driveFileId: string;
  version: number;
  recordCount: number;
  byteSize: number;
  checksum?: string;
}

export interface TableManifest {
  table: string;
  schemaVersion: number;
  currentVersion: number;
  totalRecords: number;
  pages: ManifestPageEntry[];
  indexes: Record<string, string>;
  updatedAt: string;
}

export interface CatalogTableEntry {
  name: string;
  folderId: string;
  schemaFileId: string;
  manifestFileId: string;
  pagesFolderId: string;
  indexesFolderId: string;
  createdAt: string;
}

export interface DatabaseCatalog {
  projectId: string;
  version: number;
  tables: Record<string, CatalogTableEntry>;
  updatedAt: string;
}

export type FilterOperator =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "in"
  | "is_null"
  | "is_not_null"
  | "like"
  | "ilike";

export interface FilterCondition {
  column: string;
  op: FilterOperator;
  value?: unknown;
}

export interface FilterGroup {
  logic: "AND" | "OR";
  conditions: Array<FilterCondition | FilterGroup>;
}

export interface OrderByClause {
  column: string;
  direction: "asc" | "desc";
}

export interface SelectQuery {
  columns?: string[];
  where?: FilterGroup | FilterCondition[];
  orderBy?: OrderByClause[];
  limit?: number;
  offset?: number;
}

export interface WalEntry {
  txId: string;
  projectId: string;
  table: string;
  operation: "INSERT" | "UPDATE" | "DELETE" | "CREATE_TABLE" | "ALTER_TABLE" | "DROP_TABLE";
  status: "PENDING" | "COMMITTED" | "ROLLED_BACK";
  idempotencyKey?: string;
  previousManifestVersion: number;
  targetManifestVersion: number;
  createdPageFileIds: string[];
  driveFileId?: string;
  createdAt: string;
  committedAt?: string;
}
