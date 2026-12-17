import type { StorXHttpClient } from "./http.js";
import type {
  FilterCondition,
  FilterOperator,
  OrderByClause,
  StorXResult,
} from "./types.js";

type QueryAction = "select" | "insert" | "update" | "delete";

/**
 * Chainable, strongly-typed database query builder for a StorX table.
 */
export class TableQueryBuilder<
  Row extends Record<string, unknown> = Record<string, unknown>,
  Insert extends Record<string, unknown> = Partial<Row>,
  Update extends Record<string, unknown> = Partial<Row>,
  Result = Row[],
> implements PromiseLike<StorXResult<Result>>
{
  private action: QueryAction = "select";
  private selectedColumns?: string[];
  private filters: FilterCondition[] = [];
  private orderClauses: OrderByClause[] = [];
  private limitValue?: number;
  private offsetValue?: number;
  private insertRecords?: Insert | Insert[];
  private updateValues?: Update;
  private expectSingle: "none" | "single" | "maybeSingle" = "none";
  private signal?: AbortSignal;
  private idemKey?: string;

  constructor(
    private readonly http: StorXHttpClient,
    private readonly tableName: string
  ) {}

  /**
   * Select columns from the table. Pass "*" or comma-separated columns or an array.
   */
  public select(
    columns: string | string[] = "*"
  ): TableQueryBuilder<Row, Insert, Update, Row[]> {
    this.action = "select";
    if (Array.isArray(columns)) {
      this.selectedColumns = columns.filter(Boolean);
    } else if (columns.trim() === "*" || columns.trim() === "") {
      this.selectedColumns = undefined;
    } else {
      this.selectedColumns = columns
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
    }
    return this as unknown as TableQueryBuilder<Row, Insert, Update, Row[]>;
  }

  /**
   * Insert one or more records into the table.
   */
  public insert(
    records: Insert | Insert[]
  ): TableQueryBuilder<Row, Insert, Update, Row[]> {
    this.action = "insert";
    this.insertRecords = records;
    return this as unknown as TableQueryBuilder<Row, Insert, Update, Row[]>;
  }

  /**
   * Update matching records in the table. Chain filters such as .eq() before awaiting.
   */
  public update(
    values: Update
  ): TableQueryBuilder<Row, Insert, Update, Row[]> {
    this.action = "update";
    this.updateValues = values;
    return this as unknown as TableQueryBuilder<Row, Insert, Update, Row[]>;
  }

  /**
   * Delete matching records from the table. Chain filters such as .eq() before awaiting.
   */
  public delete(): TableQueryBuilder<Row, Insert, Update, Row[]> {
    this.action = "delete";
    return this as unknown as TableQueryBuilder<Row, Insert, Update, Row[]>;
  }

  public eq<K extends keyof Row & string>(column: K, value: Row[K]): this;
  public eq(column: string, value: unknown): this;
  public eq(column: string, value: unknown): this {
    return this.addFilter(column, "eq", value);
  }

  public neq<K extends keyof Row & string>(column: K, value: Row[K]): this;
  public neq(column: string, value: unknown): this;
  public neq(column: string, value: unknown): this {
    return this.addFilter(column, "neq", value);
  }

  public gt<K extends keyof Row & string>(column: K, value: Row[K]): this;
  public gt(column: string, value: unknown): this;
  public gt(column: string, value: unknown): this {
    return this.addFilter(column, "gt", value);
  }

  public gte<K extends keyof Row & string>(column: K, value: Row[K]): this;
  public gte(column: string, value: unknown): this;
  public gte(column: string, value: unknown): this {
    return this.addFilter(column, "gte", value);
  }

  public lt<K extends keyof Row & string>(column: K, value: Row[K]): this;
  public lt(column: string, value: unknown): this;
  public lt(column: string, value: unknown): this {
    return this.addFilter(column, "lt", value);
  }

  public lte<K extends keyof Row & string>(column: K, value: Row[K]): this;
  public lte(column: string, value: unknown): this;
  public lte(column: string, value: unknown): this {
    return this.addFilter(column, "lte", value);
  }

  public like(column: (keyof Row & string) | string, pattern: string): this {
    return this.addFilter(column, "like", pattern);
  }

  public ilike(column: (keyof Row & string) | string, pattern: string): this {
    return this.addFilter(column, "ilike", pattern);
  }

  public in(column: (keyof Row & string) | string, values: unknown[]): this {
    return this.addFilter(column, "in", values);
  }

  /**
   * Filter where column IS NULL or IS NOT NULL (or matches boolean).
   */
  public is(
    column: (keyof Row & string) | string,
    value: null | boolean
  ): this {
    if (value === null) {
      return this.addFilter(column, "is_null");
    }
    return this.addFilter(column, "eq", value);
  }

  public isNull(column: (keyof Row & string) | string): this {
    return this.addFilter(column, "is_null");
  }

  public isNotNull(column: (keyof Row & string) | string): this {
    return this.addFilter(column, "is_not_null");
  }

  public order(
    column: (keyof Row & string) | string,
    options: { ascending?: boolean } = {}
  ): this {
    this.orderClauses.push({
      column,
      direction: options.ascending === false ? "desc" : "asc",
    });
    return this;
  }

  public limit(count: number): this {
    this.limitValue = count;
    return this;
  }

  public offset(count: number): this {
    this.offsetValue = count;
    return this;
  }

  /**
   * Inclusive zero-based range pagination (mirrors Supabase .range(from, to)).
   */
  public range(from: number, to: number): this {
    const safeFrom = Math.max(0, Math.floor(from));
    const safeTo = Math.max(safeFrom, Math.floor(to));
    this.offsetValue = safeFrom;
    this.limitValue = safeTo - safeFrom + 1;
    return this;
  }

  /**
   * Expect exactly one row. Returns RECORD_NOT_FOUND (404) if 0 rows, or MULTIPLE_ROWS (406) if > 1.
   */
  public single(): TableQueryBuilder<Row, Insert, Update, Row> {
    this.expectSingle = "single";
    return this as unknown as TableQueryBuilder<Row, Insert, Update, Row>;
  }

  /**
   * Expect zero or one row. Returns null data if 0 rows, or MULTIPLE_ROWS (406) if > 1.
   */
  public maybeSingle(): TableQueryBuilder<Row, Insert, Update, Row | null> {
    this.expectSingle = "maybeSingle";
    return this as unknown as TableQueryBuilder<Row, Insert, Update, Row | null>;
  }

  public abortSignal(signal: AbortSignal): this {
    this.signal = signal;
    return this;
  }

  public idempotencyKey(key: string): this {
    this.idemKey = key;
    return this;
  }

  public async execute(): Promise<StorXResult<Result>> {
    const body: Record<string, unknown> = {
      table: this.tableName,
      action: this.action,
    };

    if (this.selectedColumns && this.selectedColumns.length > 0) {
      body.columns = this.selectedColumns;
    }
    if (this.filters.length > 0) {
      body.where = this.filters;
    }
    if (this.orderClauses.length > 0) {
      body.orderBy = this.orderClauses;
    }
    if (this.limitValue !== undefined) {
      body.limit = this.limitValue;
    }
    if (this.offsetValue !== undefined) {
      body.offset = this.offsetValue;
    }
    if (this.action === "insert" && this.insertRecords !== undefined) {
      body.records = this.insertRecords;
    }
    if (this.action === "update" && this.updateValues !== undefined) {
      body.values = this.updateValues;
    }
    if (this.idemKey) {
      body.idempotencyKey = this.idemKey;
    }

    const res = await this.http.requestJson<
      { records: Row[]; total: number } | Row[]
    >("/api/v1/sdk/database/query", {
      method: "POST",
      body,
      signal: this.signal,
      idempotent: this.action === "select" || Boolean(this.idemKey),
    });

    if (res.error) {
      return { data: null, error: res.error };
    }

    let rows: Row[];
    let totalCount: number | undefined;

    if (Array.isArray(res.data)) {
      rows = res.data;
      totalCount = rows.length;
    } else if (res.data && Array.isArray(res.data.records)) {
      rows = res.data.records;
      totalCount = res.data.total;
    } else {
      rows = [];
      totalCount = 0;
    }

    if (this.expectSingle === "single") {
      if (rows.length === 0) {
        return {
          data: null,
          error: {
            message: "Record not found",
            code: "RECORD_NOT_FOUND",
            status: 404,
          },
        };
      }
      if (rows.length > 1) {
        return {
          data: null,
          error: {
            message: `Expected single row, got ${rows.length}`,
            code: "MULTIPLE_ROWS",
            status: 406,
          },
        };
      }
      return {
        data: rows[0] as unknown as Result,
        error: null,
        count: totalCount,
      };
    }

    if (this.expectSingle === "maybeSingle") {
      if (rows.length > 1) {
        return {
          data: null,
          error: {
            message: `Expected at most one row, got ${rows.length}`,
            code: "MULTIPLE_ROWS",
            status: 406,
          },
        };
      }
      return {
        data: (rows[0] ?? null) as unknown as Result,
        error: null,
        count: totalCount,
      };
    }

    return {
      data: rows as unknown as Result,
      error: null,
      count: totalCount,
    };
  }

  public then<TResult1 = StorXResult<Result>, TResult2 = never>(
    onfulfilled?:
      | ((value: StorXResult<Result>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private addFilter(column: string, op: FilterOperator, value?: unknown): this {
    this.filters.push(
      value === undefined ? { column, op } : { column, op, value }
    );
    return this;
  }
}
