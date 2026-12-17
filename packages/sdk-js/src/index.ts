import { StorXHttpClient } from "./http.js";
import { TableQueryBuilder } from "./query-builder.js";
import { StorageClient } from "./storage.js";
import type {
  DefaultDatabase,
  InsertType,
  RowType,
  StorXClientOptions,
  TableName,
  UpdateType,
} from "./types.js";

export * from "./errors.js";
export * from "./types.js";
export { TableQueryBuilder } from "./query-builder.js";
export { StorageBucketClient, StorageClient } from "./storage.js";
export type { UploadInput } from "./storage.js";

/**
 * Main StorX SDK client for database queries and object storage.
 */
export class StorXClient<DB = DefaultDatabase> {
  public readonly storage: StorageClient;
  private readonly http: StorXHttpClient;

  constructor(options: StorXClientOptions) {
    this.http = new StorXHttpClient(options);
    this.storage = new StorageClient(this.http);
  }

  /**
   * Start a chainable database query on the specified table.
   */
  public from<T extends TableName<DB>>(
    table: T
  ): TableQueryBuilder<RowType<DB, T>, InsertType<DB, T>, UpdateType<DB, T>> {
    return new TableQueryBuilder<
      RowType<DB, T>,
      InsertType<DB, T>,
      UpdateType<DB, T>
    >(this.http, table);
  }
}

/**
 * Create a new StorX SDK client instance.
 */
export function createClient<DB = DefaultDatabase>(
  options: StorXClientOptions
): StorXClient<DB> {
  return new StorXClient<DB>(options);
}
