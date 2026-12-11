import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { AgGridReact } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type CellValueChangedEvent,
  type ColDef,
  type ICellRendererParams,
} from "ag-grid-community";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { AlertDialog } from "./ui/alert-dialog";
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

ModuleRegistry.registerModules([AllCommunityModule]);

const statuses = ["ALL", "VALID", "INVALID", "DUPLICATE", "IMPORTED", "FAILED"] as const;
const statusVariant = (status: string) =>
  status === "VALID" || status === "IMPORTED"
    ? "success" as const
    : status === "INVALID" || status === "DUPLICATE" || status === "FAILED"
      ? "danger" as const
      : "muted" as const;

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
  issues: string;
  rawData: Record<string, unknown>;
  sourceKeys: Record<EditableField, string>;
  fieldErrors: Record<string, string[]>;
  dirtyFields: string[];
};

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function sourceKey(data: Record<string, unknown>, aliases: readonly string[]) {
  return Object.keys(data).find((key) => aliases.includes(normalizeHeader(key))) ?? aliases[0];
}

function makeGridRow(
  row: ImportRowView,
  rawData: Record<string, unknown>,
  dirtyFields: string[],
): GridRow {
  const sourceKeys = Object.fromEntries(
    Object.entries(fieldAliases).map(([field, aliases]) => [field, sourceKey(rawData, aliases)]),
  ) as Record<EditableField, string>;
  const value = (field: EditableField) => {
    const current = rawData[sourceKeys[field]];
    return current === null || current === undefined ? "" : String(current);
  };
  const fieldErrors = row.fieldErrors ?? {};
  const issues = Object.entries(fieldErrors)
    .flatMap(([field, messages]) => messages.map((message) => `${field}: ${message}`))
    .join("\n");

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
    issues,
    rawData,
    sourceKeys,
    fieldErrors,
    dirtyFields,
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
  const [showDiscardConfirmation, setShowDiscardConfirmation] = useState(false);
  const [showDiscardEditsConfirmation, setShowDiscardEditsConfirmation] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<ImportRowView[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [showOptionalColumns, setShowOptionalColumns] = useState(false);
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [dirtyRows, setDirtyRows] = useState<Record<string, Record<string, unknown>>>({});
  const [dirtyFields, setDirtyFields] = useState<Record<string, string[]>>({});
  const [savingRows, setSavingRows] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [units, setUnits] = useState<CatalogUnit[]>([]);
  const [loadingLookups, setLoadingLookups] = useState(false);
  const [missingCategories, setMissingCategories] = useState<string[]>([]);
  const [missingUnits, setMissingUnits] = useState<string[]>([]);
  const [showMissingLookups, setShowMissingLookups] = useState(false);
  const [creatingLookups, setCreatingLookups] = useState(false);
  const [checkingMissingLookups, setCheckingMissingLookups] = useState(false);
  const handlingMissingLookups = useRef(false);
  const { toast } = useToast();

  // Restore only the active session reference. Unsaved cell edits intentionally
  // remain in React state and are lost if the page is refreshed before saving.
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

        // Support the previous JSON format once so existing users can recover
        // their active session after this update. Ignore its old unsaved drafts.
        let sessionId = savedValue;
        try {
          const parsed = JSON.parse(savedValue) as { sessionId?: string };
          if (parsed && typeof parsed === "object") {
            sessionId = parsed.sessionId ?? "";
          }
        } catch {
          // The new format stores the session ID as a plain string.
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
        toast({ title: "Could not restore import", description: message, variant: "error" });
      } finally {
        if (!cancelled) setIsRestoring(false);
      }
    }

    void restoreSession();
    return () => { cancelled = true; };
  }, [storageKey, toast]);

  // Keep only the active session ID in localStorage; row edits are never persisted here.
  useEffect(() => {
    if (!storageKey || !session || isRestoring) return;
    try {
      window.localStorage.setItem(storageKey, session.id);
    } catch {
      setError("Session recovery storage is unavailable in this browser. Your saved rows remain in the database, but this browser may not remember which import session to reopen after a refresh.");
    }
  }, [storageKey, session?.id, isRestoring]);

  // Warn before a browser refresh or navigation would discard unsaved cell edits.
  useEffect(() => {
    if (Object.keys(dirtyRows).length === 0) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirtyRows]);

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

  const loadRows = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const result = await getImportRows(id, { page, pageSize, status, search });
      setRows(result.rows);
      setTotal(result.pagination.total);
      setTotalPages(Math.max(1, result.pagination.totalPages));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load import rows.";
      setError(message);
      toast({ title: "Could not load rows", description: message, variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, status, search, toast]);

  useEffect(() => {
    if (session) void loadRows(session.id);
  }, [session, loadRows]);

  const gridRows = useMemo(
    () => rows.map((row) => makeGridRow(
      row,
      dirtyRows[row.id] ?? row.data,
      dirtyFields[row.id] ?? [],
    )),
    [rows, dirtyRows, dirtyFields],
  );

  const editable = useCallback(
    (params: { data?: GridRow }) =>
      Boolean(params.data) &&
      params.data?.status !== "IMPORTED" &&
      session?.status !== "COMMITTED",
    [session?.status],
  );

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
        "changed-cell": (params) => Boolean(params.data?.dirtyFields.includes(field)),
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
        tooltipValueGetter: (params) => params.data?.fieldErrors?.category?.join("\n") ?? "Choose a category from your business catalogue.",
      }),
      fieldColumn("unit", "Unit", 112, {
        cellEditor: "agSelectCellEditor",
        cellEditorParams: { values: ["", ...units.map((item) => item.name)] },
        tooltipValueGetter: (params) => params.data?.fieldErrors?.unit?.join("\n") ?? "Choose a unit from your business catalogue.",
      }),
      fieldColumn("costPrice", "Cost", 104),
      fieldColumn("sellingPrice", "Selling", 112),
      fieldColumn("quantity", "Qty", 84),
      {
        field: "status",
        headerName: "Status",
        width: 108,
        editable: false,
        cellRenderer: (params: ICellRendererParams<GridRow, string>) => {
          const value = params.value ?? "UNKNOWN";
          return (
            <span className="inline-flex h-full items-center">
              <Badge variant={statusVariant(value)}>{value}</Badge>
            </span>
          );
        },
      },
      {
        field: "issues",
        headerName: "Validation issues",
        width: 220,
        minWidth: 220,
        maxWidth: 220,
        editable: false,
        tooltipValueGetter: (params) => params.value ?? "",
        wrapText: true,
        autoHeight: true,
        cellClass: "text-rose-700 text-xs",
      },
    ];
  }, [editable, categories, units, showOptionalColumns]);

  function handleCellValueChanged(event: CellValueChangedEvent<GridRow>) {
    const field = event.colDef.field as EditableField | undefined;
    if (!field || !(field in fieldAliases) || !event.data || event.newValue === event.oldValue) return;

    const key = event.data.sourceKeys[field];
    const nextRawData = { ...event.data.rawData, [key]: event.newValue };
    setDirtyRows((current) => ({ ...current, [event.data.id]: nextRawData }));
    setDirtyFields((current) => ({
      ...current,
      [event.data.id]: [...new Set([...(current[event.data.id] ?? []), field])],
    }));
  }

  async function handleUpload() {
    if (!file) return;
    setUploading(true);
    setError("");
    setDirtyRows({});
    setDirtyFields({});
    try {
      const result = await uploadImportFile(file);
      setSession(result.import);
      setPage(1);
      setStatus("ALL");
      setSearch("");
      toast({ title: "File staged", description: result.message, variant: "success" });

      if (result.lookups.missingCategories.length || result.lookups.missingUnits.length) {
        setMissingCategories(result.lookups.missingCategories);
        setMissingUnits(result.lookups.missingUnits);
        setShowMissingLookups(true);
      } else {
        setValidating(true);
        const validated = await validateImport(result.import.id);
        setSession(validated.import);
        toast({ title: "Validation complete", description: validated.message, variant: "success" });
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

  async function validateStagedImport(importId: string) {
    setValidating(true);
    try {
      const validated = await validateImport(importId);
      setSession(validated.import);
      toast({ title: "Validation complete", description: validated.message, variant: "success" });
    } finally {
      setValidating(false);
    }
  }

  async function findMissingLookups() {
    if (!session || dirtyCount > 0 || checkingMissingLookups || creatingLookups) return;
    setCheckingMissingLookups(true);
    setError("");
    try {
      const result = await getMissingImportLookups(session.id);
      setMissingCategories(result.missingCategories);
      setMissingUnits(result.missingUnits);
      if (!result.missingCategories.length && !result.missingUnits.length) {
        toast({ title: "Catalogue is up to date", description: "All category and unit values in the saved import rows already exist in your business catalogue.", variant: "success" });
        return;
      }
      setShowMissingLookups(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not check for missing categories and units.";
      setError(message);
      toast({ title: "Could not check catalogue options", description: message, variant: "error" });
    } finally {
      setCheckingMissingLookups(false);
    }
  }

  async function createMissingLookupsAndContinue() {
    if (!session || handlingMissingLookups.current) return;
    handlingMissingLookups.current = true;
    setCreatingLookups(true);
    setError("");
    try {
      const result = await resolveImportLookups(session.id);
      setShowMissingLookups(false);
      setMissingCategories([]);
      setMissingUnits([]);
      await loadLookups();
      toast({
        title: "Catalogue options created",
        description: `${result.created.categories} categor(ies) and ${result.created.units} unit(s) created. Continuing import validation.`,
        variant: "success",
      });
      await validateStagedImport(session.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not create missing categories and units.";
      setError(message);
      toast({ title: "Could not resolve catalogue options", description: message, variant: "error" });
    } finally {
      setCreatingLookups(false);
      handlingMissingLookups.current = false;
    }
  }

  async function continueWithoutCreatingLookups() {
    if (!session || handlingMissingLookups.current) return;
    handlingMissingLookups.current = true;
    setShowMissingLookups(false);
    try {
      await validateStagedImport(session.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Validation failed.";
      setError(message);
      toast({ title: "Validation failed", description: message, variant: "error" });
    } finally {
      handlingMissingLookups.current = false;
    }
  }

  async function rerunValidation() {
    if (!session) return;
    setValidating(true);
    try {
      const result = await validateImport(session.id);
      setSession(result.import);
      await loadRows(session.id);
      toast({ title: "Validation complete", description: result.message, variant: "success" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Validation failed.";
      setError(message);
      toast({ title: "Validation failed", description: message, variant: "error" });
    } finally {
      setValidating(false);
    }
  }

  async function saveChanges() {
    if (!session || Object.keys(dirtyRows).length === 0) return;
    setSavingRows(true);
    setError("");
    let savedCount = 0;
    try {
      for (const [rowId, data] of Object.entries(dirtyRows)) {
        const result = await updateImportRow(session.id, rowId, data);
        setRows((current) => current.map((row) => row.id === rowId ? result.row : row));
        setDirtyRows((current) => {
          const next = { ...current };
          delete next[rowId];
          return next;
        });
        setDirtyFields((current) => {
          const next = { ...current };
          delete next[rowId];
          return next;
        });
        savedCount += 1;
      }
      setSession((current) => current ? {
        ...current,
        status: "UPLOADED",
        validRows: 0,
        invalidRows: 0,
        duplicateRows: 0,
      } : current);
      toast({
        title: "Changes saved",
        description: `Saved changes to ${savedCount} row(s). Revalidate to refresh validation results.`,
        variant: "success",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save all row changes.";
      setError(message);
      toast({
        title: savedCount ? "Some changes were saved" : "Could not save changes",
        description: `${savedCount} row(s) saved. Remaining edits are still available to retry. ${message}`,
        variant: "error",
      });
    } finally {
      setSavingRows(false);
    }
  }

  async function handleCommit() {
    if (!session) return;
    setCommitting(true);
    setError("");
    try {
      const result = await commitImport(session.id);
      setSession(result.import);
      setPage(1);
      setStatus("ALL");
      setDirtyRows({});
      setDirtyFields({});
      await loadRows(session.id);
      toast({
        title: result.import.status === "COMMITTED" ? "Import completed" : "Import partially completed",
        description: result.message,
        variant: result.import.status === "COMMITTED" ? "success" : "error",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not commit this import.";
      setError(message);
      toast({ title: "Import could not be committed", description: message, variant: "error" });
    } finally {
      setCommitting(false);
    }
  }

  function resetImport() {
    if (storageKey) window.localStorage.removeItem(storageKey);
    setSession(null);
    setFile(null);
    setRows([]);
    setPage(1);
    setStatus("ALL");
    setSearch("");
    setError("");
    setDirtyRows({});
    setDirtyFields({});
    setShowDiscardConfirmation(false);
    setShowDiscardEditsConfirmation(false);
  }

  function confirmDiscardEdits() {
    setDirtyRows({});
    setDirtyFields({});
    setShowDiscardEditsConfirmation(false);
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
        description: "The previous unfinished import and its staged edits were discarded. Products already imported remain in your catalogue.",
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

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    if (selected && !/\.(csv|xlsx)$/i.test(selected.name)) {
      setError("Choose a .csv or .xlsx file.");
      setFile(null);
      return;
    }
    if (selected && selected.size > 50 * 1024 * 1024) {
      setError("File size must not exceed 50 MB.");
      setFile(null);
      return;
    }
    setError("");
    setFile(selected);
  };

  if (isRestoring) {
    return (
      <section className="mx-auto max-w-3xl py-12 text-center">
        <p className="text-sm text-slate-500">Restoring your previous import...</p>
      </section>
    );
  }

  if (!session) {
    return (
      <section className="mx-auto max-w-3xl space-y-5">
        <div>
          <Badge variant="default">Import · Step 1</Badge>
          <h2 className="mt-3 text-xl font-semibold text-slate-950">Upload product spreadsheet</h2>
          <p className="mt-1 text-sm text-slate-500">Upload CSV or XLSX. The server parses and stages rows without loading the whole file into the browser.</p>
        </div>
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 sm:p-9">
          <label className="block text-sm font-medium text-slate-700">
            Choose CSV or Excel file
            <input className="mt-3 block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white" type="file" accept=".csv,.xlsx" onChange={chooseFile} />
          </label>
          {file && <p className="mt-3 text-sm text-slate-600">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>}
          <p className="mt-3 text-xs text-slate-400">Maximum size: 50 MB</p>
          {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
          <Button className="mt-5 w-full" disabled={!file || uploading} onClick={handleUpload}>
            {uploading ? validating ? "Validating rows…" : "Uploading and staging…" : "Upload and validate"}
          </Button>
        </div>
      </section>
    );
  }

  const dirtyCount = Object.keys(dirtyRows).length;
  const canEdit = session.status !== "COMMITTED";

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <Badge variant="default">Import · Step 2</Badge>
          <h2 className="mt-2 text-xl font-semibold text-slate-950">Review imported rows</h2>
          <p className="mt-1 text-sm text-slate-500">{session.fileName} · {session.totalRows.toLocaleString()} rows staged</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={savingRows || committing || discarding} onClick={() => setShowDiscardConfirmation(true)}>Start another import</Button>
          <Button variant="outline" disabled={validating || committing || savingRows || dirtyCount > 0 || session.status === "COMMITTED"} onClick={rerunValidation}>
            {validating ? "Validating…" : "Revalidate"}
          </Button>
          <Button disabled={validating || committing || savingRows || dirtyCount > 0 || session.status === "COMMITTED" || session.validRows === 0 || !["READY_FOR_REVIEW", "PARTIALLY_COMMITTED"].includes(session.status)} onClick={() => void handleCommit()}>
            {committing ? "Committing…" : session.status === "PARTIALLY_COMMITTED" && (session.failedRows ?? 0) > 0 ? "Retry failed rows" : session.status === "PARTIALLY_COMMITTED" ? "Import remaining valid rows" : "Import valid rows"}
          </Button>
        </div>
      </div>

      <AlertDialog
        open={showMissingLookups}
        onOpenChange={(open) => {
          if (open) {
            setShowMissingLookups(true);
            return;
          }

          // Dismissing the prompt means "continue without creating".
          // Validation still runs so the review table never remains idle.
          if (!creatingLookups && !validating && !handlingMissingLookups.current) {
            void continueWithoutCreatingLookups();
          }
        }}
        title="Categories or units are missing"
        description={
          <div className="space-y-3">
            <p>Some names in your spreadsheet do not exist in your business catalogue. Create them automatically to map the rows and continue?</p>
            {missingCategories.length > 0 && (
              <div>
                <p className="mb-1 font-medium text-slate-900 dark:text-neutral-100">Categories to create</p>
                <ul className="list-inside list-disc space-y-1">
                  {missingCategories.map((name) => <li key={name}>{name}</li>)}
                </ul>
              </div>
            )}
            {missingUnits.length > 0 && (
              <div>
                <p className="mb-1 font-medium text-slate-900 dark:text-neutral-100">Units to create</p>
                <ul className="list-inside list-disc space-y-1">
                  {missingUnits.map((name) => <li key={name}>{name}</li>)}
                </ul>
              </div>
            )}
            <p className="text-xs">Existing categories and units will be matched automatically. Only the missing entries listed above will be created.</p>
          </div>
        }
        cancelText="Continue without creating"
        actionText="Create all & continue"
        busy={creatingLookups}
        onAction={() => void createMissingLookupsAndContinue()}
      />

      <AlertDialog
        open={showDiscardConfirmation}
        onOpenChange={setShowDiscardConfirmation}
        title={session.status === "COMMITTED" ? "Start another import?" : "Discard this unfinished import?"}
        description={
          session.status === "COMMITTED"
            ? "You are leaving this completed import and starting a new one. Its completed products will remain in your catalogue."
            : "Starting another upload will permanently discard this import session, its staged rows, and any unsaved cell edits. Products already imported into your catalogue will not be removed."
        }
        cancelText="Keep reviewing"
        actionText="Discard and continue"
        destructive
        busy={discarding}
        onAction={() => void confirmStartAnotherImport()}
      />

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-neutral-700 dark:bg-neutral-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total rows</p>
          <strong className="mt-0.5 block text-xl leading-6 text-slate-950 dark:text-white">
            {session.totalRows}
          </strong>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <p className="text-xs text-emerald-700 dark:text-emerald-400">Valid</p>
          <strong className="mt-0.5 block text-xl leading-6 text-emerald-700 dark:text-emerald-400">
            {session.validRows}
          </strong>
        </div>

        <div className="rounded-lg border border-red-200 bg-red-50/50 px-3 py-2.5 dark:border-red-900/60 dark:bg-red-950/30">
          <p className="text-xs text-red-700 dark:text-red-400">Invalid</p>
          <strong className="mt-0.5 block text-xl leading-6 text-red-700 dark:text-red-400">
            {session.invalidRows}
          </strong>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2.5 dark:border-amber-900/60 dark:bg-amber-950/30">
          <p className="text-xs text-amber-700 dark:text-amber-400">Duplicates</p>
          <strong className="mt-0.5 block text-xl leading-6 text-amber-700 dark:text-amber-400">
            {session.duplicateRows}
          </strong>
        </div>
      </div>

      {(session.importedRows !== undefined || session.failedRows !== undefined) && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <p className="text-xs text-emerald-700 dark:text-emerald-400">Imported</p>
            <strong className="mt-0.5 block text-xl leading-6 text-emerald-700 dark:text-emerald-400">
              {session.importedRows ?? 0}
            </strong>
          </div>

          <div className="rounded-lg border border-red-200 bg-red-50/50 px-3 py-2.5 dark:border-red-900/60 dark:bg-red-950/30">
            <p className="text-xs text-red-700 dark:text-red-400">Commit failures</p>
            <strong className="mt-0.5 block text-xl leading-6 text-red-700 dark:text-red-400">
              {session.failedRows ?? 0}
            </strong>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Input className="sm:max-w-sm" placeholder="Search SKU or product name…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-neutral-900">
          {statuses.map((item) => (
            <button key={item} onClick={() => { setStatus(item); setPage(1); }} className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${status === item ? "bg-white text-slate-900 shadow-sm dark:bg-neutral-700 dark:text-white" : "text-slate-500 hover:bg-white/70 hover:text-slate-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"}`}>
              {item === "ALL" ? "All rows" : item === "FAILED" ? "Commit failed" : item[0] + item.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5 dark:border-neutral-700 dark:bg-neutral-900/70 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-sm text-slate-600 dark:text-slate-300">
          <p>
            <strong className="font-semibold text-slate-900 dark:text-white">
              Edit directly in the grid.
            </strong>
            {" "}Click a cell to edit it. Category and Unit use your business catalogue options.
          </p>

          {dirtyCount > 0 && (
            <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-400">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              {dirtyCount} row(s) with unsaved edits
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!dirtyCount || savingRows}
            onClick={() => setShowDiscardEditsConfirmation(true)}
          >
            Discard edits
          </Button>

          <Button
            size="sm"
            disabled={!dirtyCount || savingRows || !canEdit}
            onClick={() => void saveChanges()}
          >
            {savingRows ? "Saving…" : `Save changes (${dirtyCount})`}
          </Button>

          <Button
            size="sm"
            variant="outline"
            aria-pressed={showOptionalColumns}
            onClick={() => setShowOptionalColumns((visible) => !visible)}
          >
            {showOptionalColumns ? "Hide optional columns" : "Show optional columns"}
          </Button>



          <Button
            size="sm"
            variant="outline"
            disabled={loadingLookups}
            onClick={() => void loadLookups()}
          >
            {loadingLookups ? "Refreshing…" : "Refresh options"}
          </Button>
        </div>
      </div>

      <AlertDialog
        open={showDiscardEditsConfirmation}
        onOpenChange={setShowDiscardEditsConfirmation}
        title="Discard unsaved cell edits?"
        description="These edits have not been saved to the database. If you discard them, they will be permanently lost. Previously saved row changes will remain."
        cancelText="Keep my edits"
        actionText="Discard edits"
        destructive
        onAction={confirmDiscardEdits}
      />

      {(categories.length === 0 || units.length === 0) && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {categories.length === 0 ? "No categories are available. " : ""}
          {units.length === 0 ? "No units are available. " : ""}
          Create them in Product catalog, then select Refresh options here.
        </p>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Missing categories or units?</p>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">Scan the saved import rows and add missing options to your business catalogue without restarting the import.</p>
          {dirtyCount > 0 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Save your {dirtyCount} unsaved row edit(s) before scanning.</p>}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="shrink-0"
          disabled={dirtyCount > 0 || checkingMissingLookups || creatingLookups || savingRows || committing || session.status === "COMMITTED"}
          onClick={() => void findMissingLookups()}
          title={dirtyCount > 0 ? "Save your edits before scanning the staged rows." : "Find categories and units missing from your business catalogue."}
        >
          {checkingMissingLookups ? "Checking catalogue…" : "Map categories & units"}
        </Button>
      </div>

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
            readOnlyEdit={false}
            onCellValueChanged={handleCellValueChanged}
            overlayNoRowsTemplate={loading ? "Loading rows…" : "No rows match these filters."}
            loading={loading}
          />
        </div>
        <div className="flex flex-col justify-between gap-3 border-t border-slate-100 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-950 sm:flex-row sm:items-center">
          <p className="text-xs text-slate-500">Showing {rows.length} of {total.toLocaleString()} rows · Page {page} of {totalPages}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages || loading} onClick={() => setPage((current) => current + 1)}>Next</Button>
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-400">
        Unsaved edits remain in this page until saved or discarded. Saved rows must be revalidated before they can be imported. Refreshing with unsaved edits will lose them. Imported rows cannot be edited.
      </p>
    </section>
  );
}
