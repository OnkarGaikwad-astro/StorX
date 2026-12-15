"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowUpDown,
  Check,
  Columns3,
  Database,
  Download,
  Edit3,
  Filter,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { AppShell, DriveSyncBar, EmptyState, LoadingSkeleton, StatusBadge, StorXLoader, SyncPill } from "@/components/Shell";
import { apiFetch, ColumnDef, getAuthToken, getCached, Project, TableInfo } from "@/lib/api";

const COLUMN_TYPES: ColumnDef["type"][] = [
  "uuid",
  "string",
  "integer",
  "float",
  "boolean",
  "text",
  "timestamp",
  "date",
  "json",
];

const FILTER_OPS = [
  { value: "eq", label: "equals" },
  { value: "neq", label: "not equals" },
  { value: "ilike", label: "contains (ilike)" },
  { value: "gt", label: ">" },
  { value: "gte", label: ">=" },
  { value: "lt", label: "<" },
  { value: "lte", label: "<=" },
  { value: "is_null", label: "is null" },
];

export default function DatabaseExplorerPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = params.projectId;

  const [project, setProject] = useState<Project | null>(() =>
    getCached<Project>(`/api/v1/projects/${projectId}`)
  );
  const [tables, setTables] = useState<TableInfo[]>(() => {
    return getCached<TableInfo[]>(`/api/v1/projects/${projectId}/database/tables`) ?? [];
  });
  const [selectedTable, setSelectedTable] = useState<string | null>(() => {
    const cached = getCached<TableInfo[]>(`/api/v1/projects/${projectId}/database/tables`);
    return cached?.[0]?.schema.name ?? null;
  });
  const [activeTab, setActiveTab] = useState<"data" | "schema">("data");
  const [records, setRecords] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [orderBy, setOrderBy] = useState<string>("");
  const [orderDir, setOrderDir] = useState<"asc" | "desc">("asc");
  const [filterCol, setFilterCol] = useState<string>("");
  const [filterOp, setFilterOp] = useState<string>("eq");
  const [filterVal, setFilterVal] = useState<string>("");
  const [showFilterBar, setShowFilterBar] = useState(false);

  const [loading, setLoading] = useState(() => !getCached(`/api/v1/projects/${projectId}/database/tables`));
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [syncLabel, setSyncLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Inline row editing state
  const [inlineRowKey, setInlineRowKey] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState<Record<string, unknown>>({});

  // Create table modal
  const [showCreateTable, setShowCreateTable] = useState(false);
  const [newTableName, setNewTableName] = useState("");
  const [newColumns, setNewColumns] = useState<ColumnDef[]>([
    { name: "id", type: "uuid", nullable: false, unique: true },
    { name: "name", type: "string", nullable: false, unique: false },
    { name: "email", type: "string", nullable: false, unique: true },
  ]);

  // Add column modal
  const [showAddColumn, setShowAddColumn] = useState(false);
  const [addColDef, setAddColDef] = useState<ColumnDef>({
    name: "",
    type: "string",
    nullable: true,
    unique: false,
  });

  // Rename table modal
  const [showRenameTable, setShowRenameTable] = useState(false);
  const [renameTableTo, setRenameTableTo] = useState("");

  // Insert record modal
  const [showInsert, setShowInsert] = useState(false);
  const [insertValues, setInsertValues] = useState<Record<string, string>>({});

  // Inspect / Edit JSON modal
  const [editingRecord, setEditingRecord] = useState<Record<string, unknown> | null>(null);
  const [editPatchJson, setEditPatchJson] = useState("");

  const pageSize = 25;

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const loadTables = useCallback(async () => {
    setLoading(true);
    try {
      const [proj, tbls] = await Promise.all([
        apiFetch<Project>(`/api/v1/projects/${projectId}`),
        apiFetch<TableInfo[]>(`/api/v1/projects/${projectId}/database/tables`),
      ]);
      setProject(proj);
      setTables(tbls);
      if (tbls.length > 0 && !selectedTable) {
        setSelectedTable(tbls[0]!.schema.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tables");
    } finally {
      setLoading(false);
    }
  }, [projectId, selectedTable]);

  const buildRecordsPath = useCallback(
    (tbl: string) => {
      const qs = new URLSearchParams({
        limit: String(pageSize),
        offset: String(page * pageSize),
      });
      if (orderBy) {
        qs.set("orderBy", orderBy);
        qs.set("orderDir", orderDir);
      }
      if (filterCol && filterOp && (filterOp === "is_null" || filterVal !== "")) {
        qs.set("filterCol", filterCol);
        qs.set("filterOp", filterOp);
        if (filterOp !== "is_null") {
          qs.set(
            "filterVal",
            filterOp === "ilike" && !filterVal.includes("%") ? `%${filterVal}%` : filterVal
          );
        }
      }
      return `/api/v1/projects/${projectId}/database/tables/${encodeURIComponent(tbl)}/records?${qs.toString()}`;
    },
    [projectId, page, orderBy, orderDir, filterCol, filterOp, filterVal]
  );

  const loadRecords = useCallback(async () => {
    if (!selectedTable) {
      setRecords([]);
      setTotal(0);
      return;
    }
    const path = buildRecordsPath(selectedTable);
    const cached = getCached<{ records: Record<string, unknown>[]; total: number }>(path);
    if (cached) {
      setRecords(cached.records);
      setTotal(cached.total);
    }
    setLoadingRecords(true);
    try {
      const res = await apiFetch<{ records: Record<string, unknown>[]; total: number }>(path);
      setRecords(res.records);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load records");
    } finally {
      setLoadingRecords(false);
    }
  }, [selectedTable, buildRecordsPath]);

  useEffect(() => {
    if (!getAuthToken()) {
      router.push("/login");
      return;
    }
    loadTables();
  }, [loadTables, router]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const activeTable = tables.find((t) => t.schema.name === selectedTable) ?? null;

  const startInlineEdit = (rec: Record<string, unknown>) => {
    if (!activeTable) return;
    const pkVal = String(rec[activeTable.schema.primaryKey]);
    setInlineRowKey(pkVal);
    const draft: Record<string, unknown> = {};
    for (const col of activeTable.schema.columns) {
      draft[col.name] = rec[col.name];
    }
    setInlineDraft(draft);
  };

  const cancelInlineEdit = () => {
    setInlineRowKey(null);
    setInlineDraft({});
  };

  const saveInlineEdit = async (rec: Record<string, unknown>) => {
    if (!activeTable) return;
    const pk = activeTable.schema.primaryKey;
    const pkVal = rec[pk];
    setError(null);
    setSyncLabel("Saving row changes to Google Drive...");
    try {
      const patch: Record<string, unknown> = {};
      for (const col of activeTable.schema.columns) {
        if (col.name === pk) continue;
        const val = inlineDraft[col.name];
        if (val === "" && col.nullable) {
          patch[col.name] = null;
        } else if (col.type === "integer" && val !== null && val !== undefined) {
          patch[col.name] = parseInt(String(val), 10);
        } else if (col.type === "float" && val !== null && val !== undefined) {
          patch[col.name] = parseFloat(String(val));
        } else if (col.type === "boolean") {
          patch[col.name] = Boolean(val);
        } else if (col.type === "json" && typeof val === "string") {
          patch[col.name] = val.trim() ? JSON.parse(val) : null;
        } else {
          patch[col.name] = val;
        }
      }

      await apiFetch(
        `/api/v1/projects/${projectId}/database/tables/${encodeURIComponent(activeTable.schema.name)}/records`,
        {
          method: "PATCH",
          body: JSON.stringify({
            values: patch,
            where: [{ column: pk, op: "eq", value: pkVal }],
          }),
        }
      );
      setInlineRowKey(null);
      setInlineDraft({});
      await loadRecords();
      flashNotice("Row saved to Drive.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save row");
    } finally {
      setSyncLabel(null);
    }
  };

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSyncLabel(`Creating table '${newTableName.trim()}' in Google Drive...`);
    try {
      await apiFetch(`/api/v1/projects/${projectId}/database/tables`, {
        method: "POST",
        body: JSON.stringify({
          name: newTableName.trim(),
          primaryKey: newColumns[0]?.name || "id",
          columns: newColumns,
        }),
      });
      const createdName = newTableName.trim();
      setNewTableName("");
      setShowCreateTable(false);
      await loadTables();
      setSelectedTable(createdName);
      flashNotice(`Table '${createdName}' created in Drive.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create table");
    } finally {
      setSyncLabel(null);
    }
  };

  const handleAddColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable) return;
    setError(null);
    setSyncLabel(`Adding column '${addColDef.name.trim()}'...`);
    try {
      await apiFetch(
        `/api/v1/projects/${projectId}/database/tables/${encodeURIComponent(activeTable.schema.name)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            addColumns: [
              {
                name: addColDef.name.trim(),
                type: addColDef.type,
                nullable: addColDef.nullable,
                unique: addColDef.unique,
              },
            ],
          }),
        }
      );
      const colName = addColDef.name.trim();
      setAddColDef({ name: "", type: "string", nullable: true, unique: false });
      setShowAddColumn(false);
      await loadTables();
      flashNotice(`Column '${colName}' added.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add column");
    } finally {
      setSyncLabel(null);
    }
  };

  const handleRemoveColumn = async (colName: string) => {
    if (!activeTable) return;
    if (!confirm(`Remove column '${colName}' from '${activeTable.schema.name}' schema?`)) return;
    setError(null);
    setSyncLabel(`Removing column '${colName}'...`);
    try {
      await apiFetch(
        `/api/v1/projects/${projectId}/database/tables/${encodeURIComponent(activeTable.schema.name)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ removeColumns: [colName] }),
        }
      );
      await loadTables();
      flashNotice(`Column '${colName}' removed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove column");
    } finally {
      setSyncLabel(null);
    }
  };

  const handleRenameTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable || !renameTableTo.trim()) return;
    setError(null);
    setSyncLabel(`Renaming table to '${renameTableTo.trim()}'...`);
    try {
      const target = renameTableTo.trim();
      await apiFetch(
        `/api/v1/projects/${projectId}/database/tables/${encodeURIComponent(activeTable.schema.name)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ renameTo: target }),
        }
      );
      setShowRenameTable(false);
      setSelectedTable(target);
      await loadTables();
      flashNotice(`Table renamed to '${target}'.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename table");
    } finally {
      setSyncLabel(null);
    }
  };

  const handleInsertRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable) return;
    setError(null);
    setSyncLabel("Inserting record into Google Drive...");
    try {
      const payload: Record<string, unknown> = {};
      for (const col of activeTable.schema.columns) {
        const raw = insertValues[col.name];
        if (raw === undefined || raw === "") continue;
        if (col.type === "integer") payload[col.name] = parseInt(raw, 10);
        else if (col.type === "float") payload[col.name] = parseFloat(raw);
        else if (col.type === "boolean") payload[col.name] = raw === "true";
        else if (col.type === "json") payload[col.name] = JSON.parse(raw);
        else payload[col.name] = raw;
      }
      await apiFetch(
        `/api/v1/projects/${projectId}/database/tables/${encodeURIComponent(activeTable.schema.name)}/records`,
        {
          method: "POST",
          body: JSON.stringify({ records: payload }),
        }
      );
      setInsertValues({});
      setShowInsert(false);
      await Promise.all([loadTables(), loadRecords()]);
      flashNotice("Record inserted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Insert failed");
    } finally {
      setSyncLabel(null);
    }
  };

  const handleDeleteRecord = async (rec: Record<string, unknown>) => {
    if (!activeTable) return;
    const pk = activeTable.schema.primaryKey;
    const pkVal = rec[pk];
    if (!confirm(`Delete record where ${pk} = ${String(pkVal)}?`)) return;
    setSyncLabel("Deleting record from Google Drive...");
    try {
      await apiFetch(
        `/api/v1/projects/${projectId}/database/tables/${encodeURIComponent(activeTable.schema.name)}/records`,
        {
          method: "DELETE",
          body: JSON.stringify({ where: [{ column: pk, op: "eq", value: pkVal }] }),
        }
      );
      await Promise.all([loadTables(), loadRecords()]);
      flashNotice("Record deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setSyncLabel(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!activeTable || !editingRecord) return;
    const pk = activeTable.schema.primaryKey;
    const pkVal = editingRecord[pk];
    setSyncLabel("Updating record in Google Drive...");
    try {
      const patch = JSON.parse(editPatchJson) as Record<string, unknown>;
      delete patch[pk];
      await apiFetch(
        `/api/v1/projects/${projectId}/database/tables/${encodeURIComponent(activeTable.schema.name)}/records`,
        {
          method: "PATCH",
          body: JSON.stringify({
            values: patch,
            where: [{ column: pk, op: "eq", value: pkVal }],
          }),
        }
      );
      setEditingRecord(null);
      await loadRecords();
      flashNotice("Record updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSyncLabel(null);
    }
  };

  const handleDropTable = async (tableName: string) => {
    if (!confirm(`Drop table "${tableName}" and all its Drive pages?`)) return;
    setSyncLabel(`Dropping table '${tableName}'...`);
    try {
      await apiFetch(
        `/api/v1/projects/${projectId}/database/tables/${encodeURIComponent(tableName)}`,
        { method: "DELETE" }
      );
      setSelectedTable(null);
      await loadTables();
      flashNotice(`Table '${tableName}' dropped.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Drop table failed");
    } finally {
      setSyncLabel(null);
    }
  };

  const handleExportJson = () => {
    if (!activeTable) return;
    const blob = new Blob([JSON.stringify(records, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeTable.schema.name}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSort = (colName: string) => {
    if (orderBy === colName) {
      setOrderDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setOrderBy(colName);
      setOrderDir("asc");
    }
  };

  const filteredRecords = searchQuery.trim()
    ? records.filter((r) =>
        JSON.stringify(r).toLowerCase().includes(searchQuery.toLowerCase())
      )
    : records;

  return (
    <AppShell projectId={projectId} projectName={project?.name} title="Database Explorer">
      <DriveSyncBar active={Boolean(syncLabel)} label={syncLabel ?? undefined} />

      {error && (
        <div className="mb-4 p-3.5 rounded-[14px] border border-danger/40 bg-[var(--danger-soft)] text-xs text-danger animate-fade-up">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 p-3.5 rounded-[14px] border border-success/40 bg-[var(--success-soft)] text-xs text-success animate-fade-up">
          {notice}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Left Table Navigation */}
        <div className="lg:col-span-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
              Tables ({tables.length})
            </span>
            <button
              onClick={() => setShowCreateTable(true)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-accent text-white text-xs font-semibold hover:opacity-90 transition-all"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>
          </div>

          <div className="rounded-[14px] border border-border bg-surface divide-y divide-border overflow-hidden">
            {loading ? (
              <LoadingSkeleton rows={4} />
            ) : tables.length === 0 ? (
              <div className="p-4 text-xs text-textSecondary">No tables yet.</div>
            ) : (
              tables.map((t) => {
                const active = t.schema.name === selectedTable;
                return (
                  <div
                    key={t.schema.name}
                    className={`flex items-center justify-between px-3.5 py-2.5 text-xs cursor-pointer transition-colors ${
                      active ? "bg-[var(--accent-soft)] text-accent font-semibold" : "hover:bg-elevated/60"
                    }`}
                    onClick={() => {
                      setSelectedTable(t.schema.name);
                      setPage(0);
                      setOrderBy("");
                      setFilterCol("");
                      cancelInlineEdit();
                    }}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Table2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate font-mono">{t.schema.name}</span>
                    </div>
                    <span className="font-mono text-[11px] text-textSecondary tabular-nums">
                      {t.manifest.totalRecords}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Main Workspace */}
        <div className="lg:col-span-9 space-y-4">
          {!activeTable ? (
            <EmptyState
              icon={Database}
              title="No table selected"
              description="Create a table or select an existing table from the left panel to inspect records and schemas."
              action={
                <button
                  onClick={() => setShowCreateTable(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Create Table
                </button>
              }
            />
          ) : (
            <>
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-[14px] border border-border bg-surface">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold font-mono">{activeTable.schema.name}</span>
                  <span className="text-xs text-textSecondary tabular-nums">
                    {total} rows • v{activeTable.manifest.currentVersion}
                  </span>
                  <SyncPill active={loadingRecords && records.length > 0} label="Syncing" />
                  <div className="flex items-center rounded-full border border-border bg-elevated/60 p-0.5 text-xs">
                    <button
                      onClick={() => setActiveTab("data")}
                      className={`px-3 py-1 rounded-full transition-colors ${
                        activeTab === "data"
                          ? "bg-accent text-white font-semibold"
                          : "text-textSecondary hover:text-textPrimary"
                      }`}
                    >
                      Data
                    </button>
                    <button
                      onClick={() => setActiveTab("schema")}
                      className={`px-3 py-1 rounded-full transition-colors ${
                        activeTab === "schema"
                          ? "bg-accent text-white font-semibold"
                          : "text-textSecondary hover:text-textPrimary"
                      }`}
                    >
                      Schema ({activeTable.schema.columns.length})
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeTab === "data" && (
                    <>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-textSecondary absolute left-2.5 top-2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Quick search..."
                          className="pl-8 pr-3 py-1.5 rounded-full border border-border bg-elevated/40 text-xs focus:outline-none focus:border-accent w-40"
                        />
                      </div>
                      <button
                        onClick={() => setShowFilterBar((v) => !v)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full border text-xs transition-colors ${
                          showFilterBar || filterCol
                            ? "border-accent text-accent bg-[var(--accent-soft)]"
                            : "border-border hover:bg-elevated"
                        }`}
                      >
                        <Filter className="w-3.5 h-3.5" /> Filter
                      </button>
                      <button
                        onClick={handleExportJson}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-border text-xs hover:bg-elevated"
                        title="Export visible records to JSON"
                      >
                        <Download className="w-3.5 h-3.5" /> JSON
                      </button>
                      <button
                        onClick={() => setShowInsert(true)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-accent text-white text-xs font-semibold hover:opacity-90"
                      >
                        <Plus className="w-3.5 h-3.5" /> Insert Row
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => setShowAddColumn(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-border text-xs hover:bg-elevated"
                  >
                    <Columns3 className="w-3.5 h-3.5" /> Add Column
                  </button>
                  <button
                    onClick={() => {
                      setRenameTableTo(activeTable.schema.name);
                      setShowRenameTable(true);
                    }}
                    className="p-1.5 rounded-full border border-border hover:bg-elevated"
                    title="Rename table"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      loadTables();
                      loadRecords();
                    }}
                    className="p-1.5 rounded-full border border-border hover:bg-elevated"
                    title="Refresh"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingRecords ? "animate-spin" : ""}`} />
                  </button>
                  <button
                    onClick={() => handleDropTable(activeTable.schema.name)}
                    className="p-1.5 rounded-full border border-border text-textSecondary hover:text-danger"
                    title="Drop table"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Filter Bar */}
              {activeTab === "data" && showFilterBar && (
                <div className="p-3 rounded-[14px] border border-border bg-surface flex flex-wrap items-center gap-2 text-xs animate-fade-up">
                  <select
                    value={filterCol}
                    onChange={(e) => setFilterCol(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-border bg-elevated/50 font-mono"
                  >
                    <option value="">Select column...</option>
                    {activeTable.schema.columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={filterOp}
                    onChange={(e) => setFilterOp(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-border bg-elevated/50"
                  >
                    {FILTER_OPS.map((op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}
                      </option>
                    ))}
                  </select>
                  {filterOp !== "is_null" && (
                    <input
                      type="text"
                      value={filterVal}
                      onChange={(e) => setFilterVal(e.target.value)}
                      placeholder="Value..."
                      className="px-2.5 py-1.5 rounded-lg border border-border bg-elevated/50 font-mono"
                    />
                  )}
                  <button
                    onClick={() => {
                      setFilterCol("");
                      setFilterVal("");
                    }}
                    className="px-3 py-1.5 rounded-full border border-border text-textSecondary hover:text-textPrimary"
                  >
                    Clear
                  </button>
                </div>
              )}

              {activeTab === "data" ? (
                <>
                  <div className="rounded-[14px] border border-border bg-surface overflow-x-auto">
                    {loadingRecords && records.length === 0 ? (
                      <StorXLoader label={`Loading ${activeTable.schema.name} from Google Drive...`} />
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-border bg-elevated/60 text-textSecondary font-mono">
                          <tr>
                            {activeTable.schema.columns.map((col) => (
                              <th
                                key={col.name}
                                onClick={() => toggleSort(col.name)}
                                className="px-3.5 py-2.5 whitespace-nowrap cursor-pointer hover:text-textPrimary select-none"
                              >
                                <div className="inline-flex items-center gap-1">
                                  <span>{col.name}</span>
                                  <span className="text-[10px] opacity-60">({col.type})</span>
                                  <ArrowUpDown className="w-3 h-3 opacity-40" />
                                </div>
                              </th>
                            ))}
                            <th className="px-3.5 py-2.5 text-right">
                              Actions <span className="text-[10px] font-normal opacity-60">(double-click row to edit)</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {filteredRecords.length === 0 ? (
                            <tr>
                              <td
                                colSpan={activeTable.schema.columns.length + 1}
                                className="px-4 py-10 text-center text-textSecondary"
                              >
                                No records found. Click &quot;Insert Row&quot; to add data.
                              </td>
                            </tr>
                          ) : (
                            filteredRecords.map((rec, idx) => {
                              const pk = activeTable.schema.primaryKey;
                              const rowKey = String(rec[pk] ?? idx);
                              const isEditingRow = inlineRowKey === rowKey;

                              return (
                                <tr
                                  key={rowKey}
                                  onDoubleClick={() => {
                                    if (!isEditingRow) startInlineEdit(rec);
                                  }}
                                  className={`transition-colors ${
                                    isEditingRow ? "bg-[var(--accent-soft)]" : "hover:bg-elevated/40"
                                  }`}
                                >
                                  {activeTable.schema.columns.map((col) => {
                                    const val = rec[col.name];
                                    const isPk = col.name === pk;

                                    if (isEditingRow && !isPk) {
                                      const draftVal = inlineDraft[col.name];
                                      if (col.type === "boolean") {
                                        return (
                                          <td key={col.name} className="px-3 py-2">
                                            <input
                                              type="checkbox"
                                              checked={Boolean(draftVal)}
                                              onChange={(e) =>
                                                setInlineDraft((d) => ({
                                                  ...d,
                                                  [col.name]: e.target.checked,
                                                }))
                                              }
                                              className="w-4 h-4 accent-[var(--accent)]"
                                            />
                                          </td>
                                        );
                                      }
                                      return (
                                        <td key={col.name} className="px-2 py-1.5">
                                          <input
                                            type={
                                              col.type === "integer" || col.type === "float"
                                                ? "number"
                                                : "text"
                                            }
                                            value={
                                              draftVal === null || draftVal === undefined
                                                ? ""
                                                : typeof draftVal === "object"
                                                  ? JSON.stringify(draftVal)
                                                  : String(draftVal)
                                            }
                                            onChange={(e) =>
                                              setInlineDraft((d) => ({
                                                ...d,
                                                [col.name]: e.target.value,
                                              }))
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") saveInlineEdit(rec);
                                              if (e.key === "Escape") cancelInlineEdit();
                                            }}
                                            className="w-full min-w-[100px] px-2 py-1 rounded-lg border border-accent bg-surface text-xs font-mono focus:outline-none"
                                          />
                                        </td>
                                      );
                                    }

                                    const display =
                                      val === null || val === undefined
                                        ? "null"
                                        : typeof val === "object"
                                          ? JSON.stringify(val)
                                          : String(val);
                                    return (
                                      <td
                                        key={col.name}
                                        className="px-3.5 py-2.5 font-mono max-w-[220px] truncate"
                                        title={display}
                                      >
                                        {val === null || val === undefined ? (
                                          <span className="text-textSecondary italic">null</span>
                                        ) : (
                                          display
                                        )}
                                      </td>
                                    );
                                  })}
                                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap space-x-2">
                                    {isEditingRow ? (
                                      <>
                                        <button
                                          onClick={() => saveInlineEdit(rec)}
                                          disabled={Boolean(syncLabel)}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success text-white text-[11px] font-semibold hover:opacity-90"
                                        >
                                          {syncLabel ? (
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                          ) : (
                                            <Check className="w-3 h-3" />
                                          )}
                                          Save
                                        </button>
                                        <button
                                          onClick={cancelInlineEdit}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-border text-[11px] hover:bg-elevated"
                                        >
                                          <X className="w-3 h-3" /> Cancel
                                        </button>
                                      </>
                                    ) : (
                                      <>
                                        <button
                                          onClick={() => startInlineEdit(rec)}
                                          className="text-accent font-medium hover:underline"
                                        >
                                          Edit
                                        </button>
                                        <button
                                          onClick={() => {
                                            setEditingRecord(rec);
                                            const editable = { ...rec };
                                            delete editable._created_at;
                                            delete editable._updated_at;
                                            delete editable._version;
                                            setEditPatchJson(JSON.stringify(editable, null, 2));
                                          }}
                                          className="text-textSecondary hover:text-textPrimary hover:underline"
                                        >
                                          JSON
                                        </button>
                                        <button
                                          onClick={() => handleDeleteRecord(rec)}
                                          className="text-danger hover:underline"
                                        >
                                          Delete
                                        </button>
                                      </>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {total > pageSize && (
                    <div className="flex items-center justify-between text-xs text-textSecondary">
                      <span>
                        Page {page + 1} of {Math.ceil(total / pageSize)} ({total} total)
                      </span>
                      <div className="flex gap-2">
                        <button
                          disabled={page === 0}
                          onClick={() => setPage((p) => Math.max(0, p - 1))}
                          className="px-3.5 py-1 rounded-full border border-border disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <button
                          disabled={(page + 1) * pageSize >= total}
                          onClick={() => setPage((p) => p + 1)}
                          className="px-3.5 py-1 rounded-full border border-border disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* Schema & Manifest Tab */
                <div className="space-y-4 animate-fade-up">
                  <div className="rounded-[14px] border border-border bg-surface overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-elevated/60 text-textSecondary">
                        <tr>
                          <th className="px-4 py-2.5">Column</th>
                          <th className="px-4 py-2.5">Type</th>
                          <th className="px-4 py-2.5">Constraints</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {activeTable.schema.columns.map((col) => {
                          const isPk = col.name === activeTable.schema.primaryKey;
                          return (
                            <tr key={col.name}>
                              <td className="px-4 py-3 font-mono font-medium">{col.name}</td>
                              <td className="px-4 py-3 font-mono text-textSecondary">{col.type}</td>
                              <td className="px-4 py-3 space-x-1.5">
                                {isPk && <StatusBadge status="success" label="Primary Key" />}
                                {col.unique && !isPk && <StatusBadge status="neutral" label="Unique" />}
                                {!col.nullable && <StatusBadge status="warning" label="NOT NULL" />}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {!isPk && (
                                  <button
                                    onClick={() => handleRemoveColumn(col.name)}
                                    className="text-danger hover:underline"
                                  >
                                    Remove
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="p-4 rounded-[14px] border border-border bg-surface text-xs space-y-2">
                    <div className="font-semibold">Drive Storage Manifest</div>
                    <div className="grid sm:grid-cols-3 gap-3 text-textSecondary font-mono">
                      <div>Schema v{activeTable.schema.version}</div>
                      <div>Manifest v{activeTable.manifest.currentVersion}</div>
                      <div>Active Pages: {activeTable.manifest.pages.length}</div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Add Column Modal */}
      {showAddColumn && activeTable && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddColumn}
            className="w-full max-w-md rounded-[18px] border border-border bg-modal shadow-2xl p-6 space-y-4 animate-fade-up"
          >
            <h3 className="text-base font-semibold">
              Add Column to <span className="font-mono">{activeTable.schema.name}</span>
            </h3>
            <div>
              <label className="block text-xs text-textSecondary mb-1">Column Name</label>
              <input
                type="text"
                required
                pattern="^[a-zA-Z_][a-zA-Z0-9_]{0,62}$"
                value={addColDef.name}
                onChange={(e) => setAddColDef((c) => ({ ...c, name: e.target.value }))}
                placeholder="role"
                className="w-full px-3 py-2 rounded-lg border border-border bg-elevated/50 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-textSecondary mb-1">Type</label>
              <select
                value={addColDef.type}
                onChange={(e) =>
                  setAddColDef((c) => ({ ...c, type: e.target.value as ColumnDef["type"] }))
                }
                className="w-full px-3 py-2 rounded-lg border border-border bg-elevated/50 text-xs"
              >
                {COLUMN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-4 text-xs text-textSecondary">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={addColDef.nullable}
                  onChange={(e) => setAddColDef((c) => ({ ...c, nullable: e.target.checked }))}
                />
                Nullable
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(addColDef.unique)}
                  onChange={(e) => setAddColDef((c) => ({ ...c, unique: e.target.checked }))}
                />
                Unique
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddColumn(false)}
                className="px-4 py-2 rounded-full border border-border text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold"
              >
                Add Column
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Table Modal */}
      {showRenameTable && activeTable && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleRenameTable}
            className="w-full max-w-sm rounded-[18px] border border-border bg-modal shadow-2xl p-6 space-y-4 animate-fade-up"
          >
            <h3 className="text-base font-semibold">Rename Table</h3>
            <input
              type="text"
              required
              pattern="^[a-zA-Z_][a-zA-Z0-9_]{0,62}$"
              value={renameTableTo}
              onChange={(e) => setRenameTableTo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-elevated/50 text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRenameTable(false)}
                className="px-4 py-2 rounded-full border border-border text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold"
              >
                Rename
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Table Modal */}
      {showCreateTable && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTable}
            className="w-full max-w-lg rounded-[18px] border border-border bg-modal shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto animate-fade-up"
          >
            <h3 className="text-base font-semibold">Create Database Table</h3>
            <div>
              <label className="block text-xs font-medium text-textSecondary mb-1">
                Table Name
              </label>
              <input
                type="text"
                required
                pattern="^[a-zA-Z_][a-zA-Z0-9_]{0,62}$"
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
                placeholder="users"
                className="w-full px-3 py-2 rounded-lg border border-border bg-elevated/50 text-sm font-mono"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-textSecondary">
                  Columns (first column is Primary Key)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setNewColumns((cols) => [
                      ...cols,
                      { name: "", type: "string", nullable: true, unique: false },
                    ])
                  }
                  className="text-xs text-accent font-semibold hover:underline"
                >
                  + Add Column
                </button>
              </div>
              {newColumns.map((col, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    placeholder="column_name"
                    value={col.name}
                    onChange={(e) =>
                      setNewColumns((cols) =>
                        cols.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                      )
                    }
                    className="col-span-5 px-2.5 py-1.5 rounded-lg border border-border bg-elevated/50 text-xs font-mono"
                  />
                  <select
                    value={col.type}
                    onChange={(e) =>
                      setNewColumns((cols) =>
                        cols.map((c, i) =>
                          i === idx ? { ...c, type: e.target.value as ColumnDef["type"] } : c
                        )
                      )
                    }
                    className="col-span-4 px-2 py-1.5 rounded-lg border border-border bg-elevated/50 text-xs"
                  >
                    {COLUMN_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <label className="col-span-2 flex items-center gap-1 text-[11px] text-textSecondary">
                    <input
                      type="checkbox"
                      checked={Boolean(col.unique)}
                      onChange={(e) =>
                        setNewColumns((cols) =>
                          cols.map((c, i) => (i === idx ? { ...c, unique: e.target.checked } : c))
                        )
                      }
                    />
                    Uniq
                  </label>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setNewColumns((cols) => cols.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 text-danger text-xs"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateTable(false)}
                className="px-4 py-2 rounded-full border border-border text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold"
              >
                Create Table
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Insert Record Modal */}
      {showInsert && activeTable && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleInsertRecord}
            className="w-full max-w-md rounded-[18px] border border-border bg-modal shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto animate-fade-up"
          >
            <h3 className="text-base font-semibold">
              Insert into <span className="font-mono">{activeTable.schema.name}</span>
            </h3>
            {activeTable.schema.columns.map((col) => (
              <div key={col.name}>
                <label className="block text-xs font-mono text-textSecondary mb-1">
                  {col.name} ({col.type}){col.nullable ? "" : " *"}
                </label>
                <input
                  type="text"
                  value={insertValues[col.name] ?? ""}
                  onChange={(e) =>
                    setInsertValues((v) => ({ ...v, [col.name]: e.target.value }))
                  }
                  placeholder={
                    col.name === activeTable.schema.primaryKey && col.type === "uuid"
                      ? "Auto-generated UUID if blank"
                      : col.type
                  }
                  className="w-full px-3 py-2 rounded-lg border border-border bg-elevated/50 text-xs font-mono"
                />
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowInsert(false)}
                className="px-4 py-2 rounded-full border border-border text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold"
              >
                Insert
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Record JSON Modal */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-[18px] border border-border bg-modal shadow-2xl p-6 space-y-4 animate-fade-up">
            <h3 className="text-base font-semibold">Inspect & Edit Record (JSON)</h3>
            <textarea
              rows={12}
              value={editPatchJson}
              onChange={(e) => setEditPatchJson(e.target.value)}
              className="w-full p-3 rounded-lg border border-border bg-elevated/50 text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setEditingRecord(null)}
                className="px-4 py-2 rounded-full border border-border text-xs"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                className="px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
