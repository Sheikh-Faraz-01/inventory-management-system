import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type CellValueChangedEvent,
  type ColDef,
  type GridApi,
  type ICellRendererParams,
} from "ag-grid-community";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { AlertDialog } from "./ui/alert-dialog";
import { Dialog } from "./ui/dialog";
import { Input } from "./ui/input";
import { useToast } from "./ui/toaster";
import {
  getImportRows,
  getImportSession,
  deleteImportSession,
  uploadImportFile,
  updateImportRow,
  validateImport,
  resolveImportLookups,
  getMissingImportLookups,
  commitImport,
  type ImportRowView,
  type ImportSessionView,
} from "../services/imports";
import { getCategories, getUnits, type CatalogCategory, type CatalogUnit } from "../services/catalog";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { ImportSteps, ImportUploadPanel } from "./import/ImportUploadPanel";
import { ImportSummaryBar } from "./import/ImportSummaryBar";
import {
  countFieldIssues,
  fieldLabels,
  statusLabel,
  statusTone,
  type RowFilter,
} from "./import/status";

ModuleRegistry.registerModules([AllCommunityModule]);

const fieldAliases = {
  sku: ["sku", "productsku", "itemsku", "code", "productcode"],
  name: ["name", "productname", "itemname", "title"],
  barcode: ["barcode", "ean", "upc", "gtin"],
  brand: ["brand", "brandname"],
  description: ["description", "productdescription"],
  category: ["category", "categoryname", "productcategory"],
  unit: ["unit", "unitname", "uom"],
  costPrice: ["costprice", "cost", "purchaseprice", "buyingprice"],
  sellingPrice: ["sellingprice", "saleprice", "retailprice", "price"],
  quantity: ["quantity", "qty", "stock", "openingstock"],
} as const;

type EditableField = keyof typeof fieldAliases;
type SaveState = "saving" | "error";

type GridRow = {
  id: string;
  rowNumber: number;
  sku: string;
  name: string;
  barcode: string;
  brand: string;
  description: string;
  category: string;
  unit: string;
  costPrice: string;
  sellingPrice: string;
  quantity: string;
  status: string;
  rawData: Record<string, unknown>;
  sourceKeys: Record<EditableField, string>;
  fieldErrors: Record<string, string[]>;
  saveState?: SaveState;
};

type IssueSnapshot = {
  rowNumber: number;
  fieldErrors: Record<string, string[]>;
};

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function csvCell(value: unknown) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, header: string[], rows: unknown[][]) {
  const content = [header, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${content}`], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function sourceKey(data: Record<string, unknown>, aliases: readonly string[]) {
  return Object.keys(data).find((key) => aliases.includes(normalizeHeader(key))) ?? aliases[0];
}

function makeGridRow(row: ImportRowView, saveState?: SaveState): GridRow {
  const rawData = row.data ?? {};
  const sourceKeys = Object.fromEntries(
    Object.entries(fieldAliases).map(([field, aliases]) => [field, sourceKey(rawData, aliases)]),
  ) as Record<EditableField, string>;
  const value = (field: EditableField) => {
    const current = rawData[sourceKeys[field]];
    return current === null || current === undefined ? "" : String(current);
  };

  return {
    id: row.id,
    rowNumber: row.rowNumber,
    sku: value("sku"),
    name: value("name"),
    barcode: value("barcode"),
    brand: value("brand"),
    description: value("description"),
    category: value("category"),
    unit: value("unit"),
    costPrice: value("costPrice"),
    sellingPrice: value("sellingPrice"),
    quantity: value("quantity"),
    status: row.status,
    rawData,
    sourceKeys,
    fieldErrors: row.fieldErrors ?? {},
    saveState,
  };
}

export default function ImportReview() {
  const { tenant } = useAuth();
  const { theme } = useTheme();
  const gridTheme = useMemo(() => themeQuartz.withParams(theme === "dark" ? {
    backgroundColor: "#111111",
    foregroundColor: "#eeeeee",
    borderColor: "#303030",
    headerBackgroundColor: "#1b1b1b",
    oddRowBackgroundColor: "#151515",
    rowHoverColor: "#202020",
    accentColor: "#d4d4d4",
    browserColorScheme: "dark",
  } : {
    backgroundColor: "#ffffff",
    foregroundColor: "#171717",
    borderColor: "#e5e5e5",
    headerBackgroundColor: "#fafafa",
    oddRowBackgroundColor: "#ffffff",
    rowHoverColor: "#f5f5f5",
    accentColor: "#171717",
    browserColorScheme: "light",
  }), [theme]);

  const storageKey = tenant?.id ? `inventory-import-draft:${tenant.id}` : null;
  const [session, setSession] = useState<ImportSessionView | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [showDiscardConfirmation, setShowDiscardConfirmation] = useState(false);

  const [rows, setRows] = useState<ImportRowView[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState<RowFilter>("ALL");
  const [search, setSearch] = useState("");
  const [rowsReloadKey, setRowsReloadKey] = useState(0);
  const [showOptionalColumns, setShowOptionalColumns] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [selectedCount, setSelectedCount] = useState(0);
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkUnit, setBulkUnit] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [exporting, setExporting] = useState(false);

  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState<Record<string, SaveState>>({});
  const [issueSnapshot, setIssueSnapshot] = useState<IssueSnapshot | null>(null);

  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [units, setUnits] = useState<CatalogUnit[]>([]);
  const [loadingLookups, setLoadingLookups] = useState(false);
  const [missingCategories, setMissingCategories] = useState<string[]>([]);
  const [missingUnits, setMissingUnits] = useState<string[]>([]);
  const [showMissingDialog, setShowMissingDialog] = useState(false);
  const [creatingLookups, setCreatingLookups] = useState(false);

  const { toast } = useToast();

  const sessionRef = useRef<ImportSessionView | null>(null);
  const draftsRef = useRef<Record<string, Record<string, unknown>>>({});
  const saveTimers = useRef<Record<string, number>>({});
  const saveInFlight = useRef<Record<string, boolean>>({});
  const filterRef = useRef<RowFilter>("ALL");
  const searchRef = useRef("");
  const rowsReloadTimer = useRef<number | null>(null);
  const rowsRequestRef = useRef(0);
  const summaryRequestRef = useRef(0);
  const appliedSummaryRef = useRef(0);
  const gridApiRef = useRef<GridApi<GridRow> | null>(null);

  useEffect(() => { sessionRef.current = session; }, [session]);
  useEffect(() => { filterRef.current = filter; }, [filter]);
  useEffect(() => { searchRef.current = search; }, [search]);

  const savingCount = Object.values(saveState).filter((state) => state === "saving").length;
  const failedSaveIds = Object.entries(saveState)
    .filter(([, state]) => state === "error")
    .map(([rowId]) => rowId);

  const reloadRows = useCallback(() => setRowsReloadKey((key) => key + 1), []);

  const loadLookups = useCallback(async () => {
    setLoadingLookups(true);
    try {
      const [categoryResult, unitResult] = await Promise.all([getCategories(), getUnits()]);
      setCategories(categoryResult.categories);
      setUnits(unitResult.units);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load categories and units.";
      setError(message);
      toast({ title: "Could not load catalogue options", description: message, variant: "error" });
    } finally {
      setLoadingLookups(false);
    }
  }, [toast]);

  useEffect(() => { void loadLookups(); }, [loadLookups]);

  // Restore only the active session reference. Rows are always re-read from the
  // server, so a refresh never loses saved edits.
  useEffect(() => {
    if (!storageKey) {
      setIsRestoring(false);
      return;
    }
    const key = storageKey;
    let cancelled = false;

    async function restoreSession() {
      setIsRestoring(true);
      try {
        const savedValue = window.localStorage.getItem(key);
        if (!savedValue) return;

        let sessionId = savedValue;
        try {
          const parsed = JSON.parse(savedValue) as { sessionId?: string };
          if (parsed && typeof parsed === "object") {
            sessionId = parsed.sessionId ?? "";
          }
        } catch {
          // Current format stores the session ID as a plain string.
        }

        if (!sessionId) {
          window.localStorage.removeItem(key);
          return;
        }

        const result = await getImportSession(sessionId);
        if (cancelled) return;
        setSession(result.import);
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "The previous import could not be restored.";
        try {
          window.localStorage.removeItem(key);
        } catch {
          // Storage may be unavailable; keep the current screen usable.
        }
        setError(`Could not restore the previous import session: ${message}`);
      } finally {
        if (!cancelled) setIsRestoring(false);
      }
    }

    void restoreSession();
    return () => { cancelled = true; };
  }, [storageKey]);

  const activeSessionId = session?.id;

  // Selection is page-scoped: changing page, filter, search, or session starts
  // with nothing selected so a bulk action never touches unseen rows.
  useEffect(() => {
    gridApiRef.current?.deselectAll();
  }, [page, filter, search, activeSessionId]);

  useEffect(() => {
    if (!storageKey || !activeSessionId || isRestoring) return;
    try {
      window.localStorage.setItem(storageKey, activeSessionId);
    } catch {
      setError("This browser cannot remember the active import. Saved rows are safe in the database.");
    }
  }, [storageKey, activeSessionId, isRestoring]);

  const loadRows = useCallback(async (id: string) => {
    void rowsReloadKey;
    const requestId = rowsRequestRef.current + 1;
    rowsRequestRef.current = requestId;
    setLoading(true);
    try {
      const result = await getImportRows(id, { page, pageSize, status: filter, search });
      if (rowsRequestRef.current !== requestId) return;
      setRows(result.rows.map((row) => {
        const draft = draftsRef.current[row.id];
        return draft ? { ...row, data: draft } : row;
      }));
      setTotal(result.pagination.total);
      setTotalPages(Math.max(1, result.pagination.totalPages));
    } catch (err) {
      if (rowsRequestRef.current !== requestId) return;
      const message = err instanceof Error ? err.message : "Could not load import rows.";
      setError(message);
      toast({ title: "Could not load rows", description: message, variant: "error" });
    } finally {
      if (rowsRequestRef.current === requestId) setLoading(false);
    }
  }, [page, pageSize, filter, search, rowsReloadKey, toast]);

  useEffect(() => {
    if (activeSessionId) void loadRows(activeSessionId);
  }, [activeSessionId, loadRows]);

  const scheduleRowsReload = useCallback(() => {
    if (filterRef.current === "ALL" && !searchRef.current) return;
    if (rowsReloadTimer.current !== null) window.clearTimeout(rowsReloadTimer.current);
    rowsReloadTimer.current = window.setTimeout(() => {
      rowsReloadTimer.current = null;
      reloadRows();
    }, 900);
  }, [reloadRows]);

  const applyServerRows = useCallback((savedRows: ImportRowView[]) => {
    if (!savedRows.length) return;
    const byId = new Map(savedRows.map((row) => [row.id, row]));
    setRows((current) => current.map((row) => {
      const saved = byId.get(row.id);
      if (!saved) return row;
      return { ...saved, data: draftsRef.current[row.id] ?? saved.data };
    }));
  }, []);

  const flushRow = useCallback(async function flush(rowId: string) {
    const activeSession = sessionRef.current;
    const data = draftsRef.current[rowId];
    if (!activeSession || !data) return;
    if (saveInFlight.current[rowId]) return;

    saveInFlight.current[rowId] = true;
    setSaveState((current) => ({ ...current, [rowId]: "saving" }));
    const summaryRequestId = summaryRequestRef.current + 1;
    summaryRequestRef.current = summaryRequestId;

    try {
      const result = await updateImportRow(activeSession.id, rowId, data);

      // The import was discarded or replaced while this save was in flight.
      if (sessionRef.current?.id !== activeSession.id) {
        delete draftsRef.current[rowId];
        return;
      }

      const hasNewerEdit = draftsRef.current[rowId] !== data;

      if (!hasNewerEdit) {
        delete draftsRef.current[rowId];
        setSaveState((current) => {
          const next = { ...current };
          delete next[rowId];
          return next;
        });
      }

      applyServerRows([...(result.row ? [result.row] : []), ...result.siblingRows]);
      if (summaryRequestId > appliedSummaryRef.current) {
        appliedSummaryRef.current = summaryRequestId;
        setSession(result.import);
      }
      scheduleRowsReload();
    } catch (err) {
      if (sessionRef.current?.id !== activeSession.id) return;
      const message = err instanceof Error ? err.message : "The row could not be saved.";
      setSaveState((current) => ({ ...current, [rowId]: "error" }));
      setError(message);
      toast({ title: "Couldn't save a row", description: message, variant: "error" });
    } finally {
      saveInFlight.current[rowId] = false;
      if (
        sessionRef.current?.id === activeSession.id &&
        draftsRef.current[rowId] &&
        draftsRef.current[rowId] !== data
      ) {
        void flush(rowId);
      }
    }
  }, [applyServerRows, scheduleRowsReload, toast]);

  const flushAllPending = useCallback(() => {
    for (const [rowId, timer] of Object.entries(saveTimers.current)) {
      window.clearTimeout(timer);
      delete saveTimers.current[rowId];
      void flushRow(rowId);
    }
  }, [flushRow]);

  // Save anything still waiting on its debounce when the user leaves the page.
  useEffect(() => () => {
    for (const [rowId, timer] of Object.entries(saveTimers.current)) {
      window.clearTimeout(timer);
      const data = draftsRef.current[rowId];
      const activeSession = sessionRef.current;
      if (data && activeSession) {
        void updateImportRow(activeSession.id, rowId, data).catch(() => undefined);
      }
    }
    if (rowsReloadTimer.current !== null) window.clearTimeout(rowsReloadTimer.current);
  }, []);

  useEffect(() => {
    if (savingCount === 0) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [savingCount]);

  const editable = useCallback(
    (params: { data?: GridRow }) =>
      Boolean(params.data) &&
      params.data?.status !== "IMPORTED" &&
      !validating &&
      !committing &&
      session?.status !== "COMMITTED" &&
      session?.status !== "COMMITTING" &&
      session?.status !== "PROCESSING",
    [session?.status, validating, committing],
  );

  const showIssues = useCallback((data: GridRow) => {
    setIssueSnapshot({ rowNumber: data.rowNumber, fieldErrors: data.fieldErrors });
  }, []);

  const retryRow = useCallback((rowId: string) => {
    void flushRow(rowId);
  }, [flushRow]);

  const columnDefs = useMemo<ColDef<GridRow>[]>(() => {
    const fieldColumn = (
      field: EditableField,
      headerName: string,
      width: number,
      extra: Partial<ColDef<GridRow>> = {},
    ): ColDef<GridRow> => ({
      field,
      headerName,
      width,
      editable,
      singleClickEdit: true,
      cellClassRules: {
        "invalid-cell": (params) => Boolean(params.data?.fieldErrors?.[field]?.length),
      },
      tooltipValueGetter: (params) => params.data?.fieldErrors?.[field]?.join("\n") ?? "",
      ...extra,
    });

    return [
      { field: "rowNumber", headerName: "#", width: 58, minWidth: 54, maxWidth: 64, pinned: "left", editable: false },
      fieldColumn("sku", "SKU", 112),
      fieldColumn("name", "Product", 155),
      ...(showOptionalColumns ? [
        fieldColumn("barcode", "Barcode", 120),
        fieldColumn("brand", "Brand", 120),
        fieldColumn("description", "Description", 190),
      ] : []),
      fieldColumn("category", "Category", 148, {
        cellEditor: "agSelectCellEditor",
        cellEditorParams: { values: ["", ...categories.map((item) => item.name)] },
        tooltipValueGetter: (params) => params.data?.fieldErrors?.category?.join("\n") ?? "Choose a category from your catalog.",
      }),
      fieldColumn("unit", "Unit", 112, {
        cellEditor: "agSelectCellEditor",
        cellEditorParams: { values: ["", ...units.map((item) => item.name)] },
        tooltipValueGetter: (params) => params.data?.fieldErrors?.unit?.join("\n") ?? "Choose a unit from your catalog.",
      }),
      fieldColumn("costPrice", "Cost", 104),
      fieldColumn("sellingPrice", "Selling", 112),
      fieldColumn("quantity", "Qty", 84),
      {
        field: "status",
        headerName: "Status",
        width: 190,
        minWidth: 170,
        editable: false,
        cellRenderer: (params: ICellRendererParams<GridRow>) => {
          const data = params.data;
          if (!data) return null;

          if (data.saveState === "saving") {
            return <span className="inline-flex h-full items-center"><Badge variant="muted">Saving…</Badge></span>;
          }
          if (data.saveState === "error") {
            return (
              <span className="inline-flex h-full items-center">
                <button
                  type="button"
                  onClick={() => retryRow(data.id)}
                  className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/15 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300"
                >
                  Not saved · Retry
                </button>
              </span>
            );
          }

          const issues = countFieldIssues(data.fieldErrors);
          return (
            <span className="inline-flex h-full items-center gap-1.5">
              <Badge variant={statusTone(data.status)}>{statusLabel(data.status)}</Badge>
              {issues > 0 && (
                <button
                  type="button"
                  onClick={() => showIssues(data)}
                  className="rounded-md px-1.5 py-0.5 text-xs font-medium text-slate-600 underline-offset-2 hover:bg-slate-100 hover:text-slate-900 hover:underline dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
                >
                  {issues} {issues === 1 ? "issue" : "issues"}
                </button>
              )}
            </span>
          );
        },
      },
    ];
  }, [editable, categories, units, showOptionalColumns, retryRow, showIssues]);

  const gridRows = useMemo(
    () => rows.map((row) => makeGridRow(row, saveState[row.id])),
    [rows, saveState],
  );

  function handleCellValueChanged(event: CellValueChangedEvent<GridRow>) {
    const field = event.colDef.field as EditableField | undefined;
    if (!field || !(field in fieldAliases) || !event.data || event.newValue === event.oldValue) return;

    const rowId = event.data.id;
    const key = event.data.sourceKeys[field];
    const base = draftsRef.current[rowId] ?? event.data.rawData;
    const nextData = { ...base, [key]: event.newValue };

    draftsRef.current[rowId] = nextData;
    setRows((current) => current.map((row) => row.id === rowId ? { ...row, data: nextData } : row));
    // Mark the row as busy immediately so "Import" cannot run against a value
    // that is still waiting on the auto-save delay.
    setSaveState((current) => ({ ...current, [rowId]: "saving" }));

    if (saveTimers.current[rowId]) window.clearTimeout(saveTimers.current[rowId]);
    saveTimers.current[rowId] = window.setTimeout(() => {
      delete saveTimers.current[rowId];
      void flushRow(rowId);
    }, 500);
  }

  async function handleUpload() {
    if (!file) return;
    setUploading(true);
    setError("");
    draftsRef.current = {};
    setSaveState({});
    try {
      const uploaded = await uploadImportFile(file);
      setPage(1);
      setFilter("ALL");
      setSearch("");
      setMissingCategories(uploaded.lookups.missingCategories);
      setMissingUnits(uploaded.lookups.missingUnits);

      setValidating(true);
      try {
        const validated = await validateImport(uploaded.import.id);
        setSession(validated.import);
        reloadRows();
        toast({
          title: "Rows ready to review",
          description: `${validated.import.validRows.toLocaleString()} ready to import, ${(validated.import.invalidRows + validated.import.duplicateRows).toLocaleString()} need attention.`,
          variant: "success",
        });
      } catch (validationError) {
        // The file is already staged, so open the review screen and let the
        // user retry with "Check all rows" instead of re-uploading.
        setSession(uploaded.import);
        throw validationError;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed.";
      setError(message);
      toast({ title: "Import failed", description: message, variant: "error" });
    } finally {
      setUploading(false);
      setValidating(false);
    }
  }

  async function handleRevalidate() {
    if (!session) return;
    if (savingCount > 0 || Object.keys(draftsRef.current).length > 0) {
      toast({ title: "Finishing your edits", description: "Try again in a moment.", variant: "default" });
      return;
    }
    setValidating(true);
    setError("");
    try {
      const result = await validateImport(session.id);
      setSession(result.import);
      try {
        const missing = await getMissingImportLookups(session.id);
        setMissingCategories(missing.missingCategories);
        setMissingUnits(missing.missingUnits);
      } catch {
        // The banner is still useful; keep the last known list if this scan fails.
      }
      reloadRows();
      toast({ title: "All rows checked", description: result.message, variant: "success" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not check the rows.";
      setError(message);
      toast({ title: "Could not check rows", description: message, variant: "error" });
    } finally {
      setValidating(false);
    }
  }

  async function createMissingLookups() {
    if (!session || creatingLookups) return;
    if (savingCount > 0 || Object.keys(draftsRef.current).length > 0) {
      setShowMissingDialog(false);
      toast({ title: "Finishing your edits", description: "Create the missing options after the current edits finish saving.", variant: "default" });
      return;
    }
    setCreatingLookups(true);
    setError("");
    try {
      const result = await resolveImportLookups(session.id);
      await loadLookups();
      const validated = await validateImport(session.id);
      setSession(validated.import);
      setShowMissingDialog(false);

      try {
        const missing = await getMissingImportLookups(session.id);
        setMissingCategories(missing.missingCategories);
        setMissingUnits(missing.missingUnits);
      } catch {
        setMissingCategories([]);
        setMissingUnits([]);
      }

      reloadRows();
      toast({
        title: "Catalogue options created",
        description: `${result.created.categories} categor${result.created.categories === 1 ? "y" : "ies"} and ${result.created.units} unit${result.created.units === 1 ? "" : "s"} created. Rows rechecked.`,
        variant: "success",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not create the missing options.";
      setError(message);
      toast({ title: "Could not create catalogue options", description: message, variant: "error" });
    } finally {
      setCreatingLookups(false);
    }
  }

  async function handleCommit() {
    if (!session) return;
    if (savingCount > 0 || Object.keys(draftsRef.current).length > 0) {
      toast({ title: "Finishing your edits", description: "Import will be available as soon as the latest changes are saved.", variant: "default" });
      return;
    }
    setCommitting(true);
    setError("");
    try {
      const result = await commitImport(session.id);
      setSession(result.import);
      setPage(1);
      setSearch("");
      setFilter(result.import.status === "COMMITTED" ? "ALL" : "NEEDS_FIXING");
      reloadRows();
      toast({
        title: result.import.status === "COMMITTED" ? "Import complete" : "Import partially complete",
        description: result.message,
        variant: result.import.status === "COMMITTED" ? "success" : "error",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not import these rows.";
      setError(message);
      toast({ title: "Import failed", description: message, variant: "error" });
    } finally {
      setCommitting(false);
    }
  }

  async function applyBulk(field: "category" | "unit", value: string) {
    if (!session || !value) return;
    const targets = (gridApiRef.current?.getSelectedRows() ?? []).filter((row) => row.status !== "IMPORTED");
    if (!targets.length) return;
    if (savingCount > 0 || Object.keys(draftsRef.current).length > 0) {
      toast({ title: "Finishing your edits", description: "Apply the change once the current edits finish saving.", variant: "default" });
      return;
    }

    setBulkSaving(true);
    setBulkProgress({ done: 0, total: targets.length });
    setError("");
    let latest = session;

    try {
      // Save sequentially so each row's validation sees the previous updates and
      // the returned session counters stay consistent.
      for (const [index, row] of targets.entries()) {
        const result = await updateImportRow(session.id, row.id, {
          ...row.rawData,
          [row.sourceKeys[field]]: value,
        });
        latest = result.import;
        setBulkProgress({ done: index + 1, total: targets.length });
      }

      setSession(latest);
      gridApiRef.current?.deselectAll();
      setBulkCategory("");
      setBulkUnit("");
      reloadRows();
      toast({
        title: `Updated ${targets.length} ${targets.length === 1 ? "row" : "rows"}`,
        description: `Applied ${field === "category" ? "category" : "unit"} "${value}" and rechecked the rows.`,
        variant: "success",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not update the selected rows.";
      setError(message);
      toast({ title: "Bulk update stopped", description: message, variant: "error" });
      try {
        const refreshed = await getImportSession(session.id);
        setSession(refreshed.import);
      } catch {
        // Keep the last known counters; the next rows reload will refresh them.
      }
      reloadRows();
    } finally {
      setBulkSaving(false);
      setBulkProgress(null);
      setSelectedCount(0);
    }
  }

  async function exportRowsToFix() {
    if (!session || exporting) return;
    setExporting(true);
    try {
      const collected: ImportRowView[] = [];
      let pageNumber = 1;
      let pageCount = 1;
      // The API caps page size at 100; collect the filtered list page by page.
      do {
        const result = await getImportRows(session.id, {
          page: pageNumber,
          pageSize: 100,
          status: "NEEDS_FIXING",
          search: "",
        });
        collected.push(...result.rows);
        pageCount = result.pagination.totalPages;
        pageNumber += 1;
      } while (pageNumber <= pageCount && pageNumber <= 50);

      if (!collected.length) {
        toast({ title: "Nothing to export", description: "Every row passes its checks.", variant: "default" });
        return;
      }

      const header = ["Row", "Status", "Issues", "SKU", "Name", "Barcode", "Brand", "Description", "Category", "Unit", "Cost Price", "Selling Price", "Quantity"];
      const csvRows = collected.map((row) => {
        const data = row.data ?? {};
        const value = (field: EditableField) => data[sourceKey(data, fieldAliases[field])] ?? "";
        const issues = Object.entries(row.fieldErrors ?? {})
          .flatMap(([field, messages]) => messages.map((message) => `${fieldLabels[field] ?? field}: ${message}`))
          .join(" | ");

        return [
          row.rowNumber,
          statusLabel(row.status),
          issues,
          value("sku"),
          value("name"),
          value("barcode"),
          value("brand"),
          value("description"),
          value("category"),
          value("unit"),
          value("costPrice"),
          value("sellingPrice"),
          value("quantity"),
        ];
      });

      const baseName = session.fileName.replace(/\.[^.]+$/, "") || "import";
      downloadCsv(`rows-to-fix-${baseName}.csv`, header, csvRows);
      toast({
        title: "Rows exported",
        description: `${csvRows.length} ${csvRows.length === 1 ? "row" : "rows"} saved to a CSV file.`,
        variant: "success",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not export the rows.";
      setError(message);
      toast({ title: "Export failed", description: message, variant: "error" });
    } finally {
      setExporting(false);
    }
  }

  function chooseFile(selected: File | null) {
    if (!selected) {
      setFile(null);
      return;
    }
    if (!/\.(csv|xlsx)$/i.test(selected.name)) {
      setError("Choose a .csv or .xlsx file.");
      setFile(null);
      return;
    }
    if (selected.size > 50 * 1024 * 1024) {
      setError("File size must not exceed 50 MB.");
      setFile(null);
      return;
    }
    setError("");
    setFile(selected);
  }

  function resetImport() {
    for (const timer of Object.values(saveTimers.current)) window.clearTimeout(timer);
    saveTimers.current = {};
    saveInFlight.current = {};
    draftsRef.current = {};
    if (rowsReloadTimer.current !== null) window.clearTimeout(rowsReloadTimer.current);
    if (storageKey) window.localStorage.removeItem(storageKey);
    setSession(null);
    setFile(null);
    setRows([]);
    setPage(1);
    setFilter("ALL");
    setSearch("");
    setError("");
    setSaveState({});
    setMissingCategories([]);
    setMissingUnits([]);
    setShowMissingDialog(false);
    setShowDiscardConfirmation(false);
    setIssueSnapshot(null);
  }

  async function confirmStartAnotherImport() {
    if (!session) return;
    setDiscarding(true);
    try {
      if (session.status !== "COMMITTED") {
        await deleteImportSession(session.id);
      }
      resetImport();
      toast({
        title: "Ready for another import",
        description: "The previous unfinished import was discarded. Products already imported remain in your catalog.",
        variant: "success",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not discard the previous import.";
      setError(message);
      toast({ title: "Could not start another import", description: message, variant: "error" });
    } finally {
      setDiscarding(false);
    }
  }

  if (isRestoring) {
    return (
      <section className="mx-auto max-w-3xl py-12 text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">Restoring your previous import…</p>
      </section>
    );
  }

  const isCommitted = session?.status === "COMMITTED";
  const isPartiallyCommitted = session?.status === "PARTIALLY_COMMITTED";
  const missingCount = missingCategories.length + missingUnits.length;
  const readyCount = session?.validRows ?? 0;
  const needsFixingCount = session ? session.invalidRows + session.duplicateRows + (session.failedRows ?? 0) : 0;
  const canImport = (session?.status === "READY_FOR_REVIEW" || session?.status === "PARTIALLY_COMMITTED")
    && readyCount > 0
    && !committing
    && !validating
    && savingCount === 0;
  const importLabel = committing
    ? "Importing…"
    : readyCount > 0
      ? `Import ${readyCount.toLocaleString()} ${readyCount === 1 ? "row" : "rows"}`
      : "Nothing ready to import";
  const saveStatus = savingCount > 0
    ? "Saving changes…"
    : failedSaveIds.length > 0
      ? `${failedSaveIds.length} row${failedSaveIds.length === 1 ? "" : "s"} not saved`
      : "Changes save automatically";
  const currentStep: 1 | 2 | 3 = isCommitted ? 3 : session ? 2 : 1;
  const canSelectRows = Boolean(session)
    && !isCommitted
    && session?.status !== "PROCESSING"
    && session?.status !== "COMMITTING";

  return (
    <section className="space-y-4">
      {(isCommitted || isPartiallyCommitted || failedSaveIds.length > 0) && (
        <div className="space-y-3">
          {isCommitted && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                {session?.importedRows?.toLocaleString() ?? 0} rows added to your catalog.
              </p>
              <p className="mt-0.5 text-sm text-emerald-800 dark:text-emerald-300">This import is finished. Start another import whenever you're ready.</p>
            </div>
          )}

          {isPartiallyCommitted && session && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900/60 dark:bg-amber-950/30">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                {(session.importedRows ?? 0).toLocaleString()} rows imported · {session.validRows.toLocaleString()} still ready
              </p>
              <p className="mt-0.5 text-sm text-amber-800 dark:text-amber-300">Fix the remaining rows, then import again.</p>
            </div>
          )}

          {failedSaveIds.length > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900/60 dark:bg-red-950/30 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-red-800 dark:text-red-300">
                {failedSaveIds.length} row{failedSaveIds.length === 1 ? "" : "s"} couldn't be saved. Your typed values are still here.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => failedSaveIds.forEach((rowId) => void flushRow(rowId))}
              >
                Retry saving
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <aside className={`shrink-0 transition-[width] ${panelOpen ? "w-full lg:w-[21rem]" : "w-full lg:w-16"}`}>
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-950">
            <div className={`flex items-center gap-2 px-3 py-2.5 ${panelOpen ? "justify-between" : "justify-between lg:flex-col lg:justify-center"}`}>
              {panelOpen ? (
                <ImportSteps current={currentStep} />
              ) : (
                <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-slate-400 lg:block dark:text-neutral-500">
                  Import
                </span>
              )}
              <button
                type="button"
                onClick={() => setPanelOpen((open) => !open)}
                aria-expanded={panelOpen}
                aria-controls="import-side-panel"
                title={panelOpen ? "Collapse import panel" : "Expand import panel"}
                className="flex size-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
              >
                <span aria-hidden="true">{panelOpen ? "«" : "»"}</span>
                <span className="sr-only">{panelOpen ? "Collapse import panel" : "Expand import panel"}</span>
              </button>
            </div>

            {panelOpen ? (
              <div id="import-side-panel" className="space-y-4 border-t border-slate-100 p-4 dark:border-neutral-800">
                {session ? (
                  <>
                    <div>
                      <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                        {isCommitted ? "Import complete" : "Review rows before import"}
                      </h2>
                      <p className="mt-0.5 truncate text-xs font-medium text-slate-600 dark:text-neutral-300" title={session.fileName}>
                        {session.fileName}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {session.totalRows.toLocaleString()} rows · {saveStatus}
                      </p>
                    </div>

                    {missingCount > 0 && !isCommitted && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-900/60 dark:bg-amber-950/30">
                        <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                          {missingCategories.length > 0 && `${missingCategories.length} categor${missingCategories.length === 1 ? "y" : "ies"}`}
                          {missingCategories.length > 0 && missingUnits.length > 0 && " and "}
                          {missingUnits.length > 0 && `${missingUnits.length} unit${missingUnits.length === 1 ? "" : "s"}`}
                          {" "}in this file {missingCount === 1 ? "isn't" : "aren't"} in your catalog yet.
                        </p>
                        <details className="mt-1 text-[11px] text-amber-800 dark:text-amber-300">
                          <summary className="cursor-pointer select-none">See names</summary>
                          <div className="mt-1 space-y-1">
                            {missingCategories.length > 0 && <p><span className="font-medium">Categories:</span> {missingCategories.join(", ")}</p>}
                            {missingUnits.length > 0 && <p><span className="font-medium">Units:</span> {missingUnits.join(", ")}</p>}
                          </div>
                        </details>
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-2 w-full"
                          disabled={creatingLookups || validating || savingCount > 0}
                          onClick={() => setShowMissingDialog(true)}
                        >
                          Create them
                        </Button>
                      </div>
                    )}

                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-neutral-500">
                        Filter rows
                      </p>
                      <ImportSummaryBar
                        session={session}
                        filter={filter}
                        orientation="vertical"
                        onChange={(next) => {
                          flushAllPending();
                          setFilter(next);
                          setPage(1);
                        }}
                      />
                    </div>

                    {!isCommitted && (
                      <div className="space-y-2">
                        <Button className="w-full" disabled={!canImport} onClick={() => void handleCommit()}>
                          {importLabel}
                        </Button>
                        <Button
                          className="w-full"
                          size="sm"
                          variant="outline"
                          disabled={validating || committing || savingCount > 0 || loadingLookups}
                          onClick={() => void handleRevalidate()}
                        >
                          {validating ? "Checking…" : "Check all rows"}
                        </Button>
                      </div>
                    )}

                    {needsFixingCount > 0 && !isCommitted && (
                      <Button
                        className="w-full"
                        size="sm"
                        variant="outline"
                        disabled={exporting || bulkSaving}
                        onClick={() => void exportRowsToFix()}
                      >
                        {exporting ? "Preparing CSV…" : `Export ${needsFixingCount.toLocaleString()} ${needsFixingCount === 1 ? "row" : "rows"} to fix`}
                      </Button>
                    )}

                    <Button
                      className="w-full"
                      size="sm"
                      variant="outline"
                      disabled={committing || discarding || validating}
                      onClick={() => setShowDiscardConfirmation(true)}
                    >
                      Start another import
                    </Button>

                    {error && (
                      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                        {error}
                      </p>
                    )}

                    <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                      Click any cell in the table to edit it. Changes save and are checked automatically. Category and Unit use options already in your catalog.
                    </p>
                  </>
                ) : (
                  <>
                    <div>
                      <h2 className="text-base font-semibold text-slate-950 dark:text-white">Import products</h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Upload a file to check and edit every row before anything is added to your catalog.
                      </p>
                    </div>
                    <ImportUploadPanel
                      file={file}
                      uploading={uploading}
                      validating={validating}
                      error={error}
                      onChooseFile={chooseFile}
                      onUpload={() => void handleUpload()}
                    />
                  </>
                )}
              </div>
            ) : (
              <div className="hidden flex-col items-center gap-2 border-t border-slate-100 px-2 py-3 lg:flex dark:border-neutral-800">
                {session ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setFilter("VALID")}
                      title="Ready to import"
                      className="flex size-9 items-center justify-center rounded-full bg-emerald-50 text-sm font-semibold tabular-nums text-emerald-700 transition hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300"
                    >
                      {session.validRows}
                    </button>
                    <span className="text-[10px] font-medium text-slate-400 dark:text-neutral-500">ready</span>
                    <button
                      type="button"
                      onClick={() => setFilter("NEEDS_FIXING")}
                      title="Rows that need fixing"
                      className="flex size-9 items-center justify-center rounded-full bg-amber-50 text-sm font-semibold tabular-nums text-amber-700 transition hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300"
                    >
                      {needsFixingCount}
                    </button>
                    <span className="text-[10px] font-medium text-slate-400 dark:text-neutral-500">to fix</span>
                    {!isCommitted && (
                      <Button
                        size="sm"
                        className="mt-1 w-full px-0"
                        disabled={!canImport}
                        onClick={() => void handleCommit()}
                        aria-label={importLabel}
                        title={importLabel}
                      >
                        ↓
                      </Button>
                    )}
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full px-0"
                    onClick={() => setPanelOpen(true)}
                    aria-label="Upload a file"
                    title="Upload a file"
                  >
                    ↑
                  </Button>
                )}
              </div>
            )}
          </div>
        </aside>

        <div className="min-w-0 flex-1 space-y-3">
          {session && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Input
                className="sm:max-w-sm"
                placeholder="Search SKU or product name…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  aria-pressed={showOptionalColumns}
                  onClick={() => setShowOptionalColumns((visible) => !visible)}
                >
                  {showOptionalColumns ? "Hide extra columns" : "More columns"}
                </Button>
              </div>
            </div>
          )}

          {session && !isCommitted && selectedCount > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm dark:border-neutral-800 dark:bg-neutral-950 lg:flex-row lg:items-center lg:justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-neutral-200">
                {selectedCount} {selectedCount === 1 ? "row" : "rows"} selected
              </span>
              <div className="flex flex-1 flex-wrap items-center gap-2 lg:justify-end">
                <label className="sr-only" htmlFor="bulk-category">Apply category</label>
                <select
                  id="bulk-category"
                  value={bulkCategory}
                  disabled={bulkSaving || loadingLookups}
                  onChange={(event) => setBulkCategory(event.target.value)}
                  className="h-9 min-w-36 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200"
                >
                  <option value="">Choose category…</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.name}>{category.name}</option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!bulkCategory || bulkSaving}
                  onClick={() => void applyBulk("category", bulkCategory)}
                >
                  Apply category
                </Button>

                <span className="hidden h-5 w-px bg-slate-200 sm:block dark:bg-neutral-700" aria-hidden="true" />

                <label className="sr-only" htmlFor="bulk-unit">Apply unit</label>
                <select
                  id="bulk-unit"
                  value={bulkUnit}
                  disabled={bulkSaving || loadingLookups}
                  onChange={(event) => setBulkUnit(event.target.value)}
                  className="h-9 min-w-28 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200"
                >
                  <option value="">Choose unit…</option>
                  {units.map((unit) => (
                    <option key={unit.id} value={unit.name}>{unit.name}</option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!bulkUnit || bulkSaving}
                  onClick={() => void applyBulk("unit", bulkUnit)}
                >
                  Apply unit
                </Button>

                <span className="text-xs text-slate-500 dark:text-neutral-400">
                  {bulkProgress ? `Applying ${bulkProgress.done} of ${bulkProgress.total}…` : ""}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={bulkSaving}
                  onClick={() => gridApiRef.current?.deselectAll()}
                >
                  Clear
                </Button>
              </div>
            </div>
          )}

          {error && !panelOpen && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">{error}</p>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-950">
            <div className="inventory-grid inventory-grid-compact">
              <AgGridReact<GridRow>
                theme={gridTheme}
                rowData={gridRows}
                columnDefs={columnDefs}
                defaultColDef={{ resizable: true, sortable: false, suppressMovable: true, minWidth: 84, wrapHeaderText: true, autoHeaderHeight: true }}
                alwaysShowHorizontalScroll
                suppressHorizontalScroll={false}
                rowHeight={44}
                headerHeight={42}
                tooltipShowDelay={350}
                getRowId={(params) => params.data.id}
                singleClickEdit
                stopEditingWhenCellsLoseFocus
                onGridReady={(event) => { gridApiRef.current = event.api; }}
                rowSelection={canSelectRows ? {
                  mode: "multiRow",
                  checkboxes: true,
                  headerCheckbox: true,
                  enableClickSelection: false,
                  isRowSelectable: (node) => Boolean(node.data) && node.data?.status !== "IMPORTED",
                } : undefined}
                selectionColumnDef={{ pinned: "left", width: 48, minWidth: 48, maxWidth: 48 }}
                onSelectionChanged={(event) => setSelectedCount(event.api.getSelectedRows().length)}
                onCellValueChanged={handleCellValueChanged}
                overlayNoRowsTemplate={
                  !session
                    ? "Your rows will appear here after you upload a file."
                    : loading
                      ? "Loading rows…"
                      : "No rows match these filters."
                }
                loading={Boolean(session) && loading}
              />
            </div>
            {session && (
              <div className="flex flex-col justify-between gap-3 border-t border-slate-100 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-950 sm:flex-row sm:items-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Showing {rows.length} of {total.toLocaleString()} rows · Page {page} of {totalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1 || loading}
                    onClick={() => { flushAllPending(); setPage((current) => current - 1); }}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages || loading}
                    onClick={() => { flushAllPending(); setPage((current) => current + 1); }}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>

          <p className="text-xs text-slate-400 dark:text-slate-500">
            {session
              ? "Imported rows are locked. Starting another import discards this review session, but products already added to your catalog stay."
              : "Only the required columns are checked before import. Category and Unit must match options in your catalog."}
          </p>
        </div>
      </div>

      <AlertDialog
        open={showMissingDialog}
        onOpenChange={setShowMissingDialog}
        title="Create missing categories and units?"
        description={(
          <div className="space-y-3">
            <p>These names appear in your file but not in your catalog. Create them now and the affected rows will be rechecked.</p>
            {missingCategories.length > 0 && (
              <div>
                <p className="mb-1 font-medium text-slate-900 dark:text-neutral-100">Categories</p>
                <ul className="list-inside list-disc space-y-1">
                  {missingCategories.map((name) => <li key={name}>{name}</li>)}
                </ul>
              </div>
            )}
            {missingUnits.length > 0 && (
              <div>
                <p className="mb-1 font-medium text-slate-900 dark:text-neutral-100">Units</p>
                <ul className="list-inside list-disc space-y-1">
                  {missingUnits.map((name) => <li key={name}>{name}</li>)}
                </ul>
              </div>
            )}
            <p className="text-xs">Existing options are matched automatically. Nothing else is changed.</p>
          </div>
        )}
        cancelText="Not now"
        actionText="Create & recheck"
        busy={creatingLookups}
        onAction={() => void createMissingLookups()}
      />

      <AlertDialog
        open={showDiscardConfirmation}
        onOpenChange={setShowDiscardConfirmation}
        title={isCommitted ? "Start another import?" : "Discard this unfinished import?"}
        description={
          isCommitted
            ? "You are leaving this completed import and starting a new one. Its products will remain in your catalog."
            : "Starting another upload will permanently discard this import session and its staged rows. Products already imported will not be removed."
        }
        cancelText="Keep reviewing"
        actionText="Discard and continue"
        destructive
        busy={discarding}
        onAction={() => void confirmStartAnotherImport()}
      />

      <Dialog
        open={issueSnapshot !== null}
        onOpenChange={(open) => { if (!open) setIssueSnapshot(null); }}
        title={issueSnapshot ? `Row ${issueSnapshot.rowNumber} needs fixes` : "Row issues"}
        description="Fix these fields directly in the grid. Your changes save automatically."
      >
        {issueSnapshot && (
          <ul className="space-y-2">
            {Object.entries(issueSnapshot.fieldErrors).flatMap(([field, messages]) =>
              messages.map((message) => (
                <li key={`${field}-${message}`} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm dark:border-red-900/60 dark:bg-red-950/30">
                  <span className="font-medium text-red-900 dark:text-red-200">{fieldLabels[field] ?? field}</span>
                  <span className="text-red-700 dark:text-red-300"> — {message}</span>
                </li>
              )),
            )}
          </ul>
        )}
      </Dialog>
    </section>
  );
}
