import { useMemo, useState } from "react";

import type { InventoryRecord, ImportSession } from "../types/inventory";
import {
  updateImportRecords,
  validateImportSession,
  getImportSummary, 
  finalizeImport,
} from "../services/api";

import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { useToast } from "./ui/toaster";

import { AgGridReact } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type ColDef,
  type CellValueChangedEvent,
  type SelectionChangedEvent,
  type RowStyle,
} from "ag-grid-community";


ModuleRegistry.registerModules([AllCommunityModule]);

interface InventoryGridProps {
  session: ImportSession;
  onStartNewImport: () => void;
}

const editableFields = [
  "sku",
  "productName",
  "category",
  "brand",
  "costPrice",
  "sellingPrice",
  "quantity",
  "warehouse",
  "supplier",
  "status",
] as const;

type EditableField = (typeof editableFields)[number];

const emptyRecord = (): InventoryRecord => ({
  rowId: crypto.randomUUID(),
  sku: "",
  productName: "",
  category: "",
  brand: "",
  costPrice: "",
  sellingPrice: "",
  quantity: "",
  warehouse: "",
  supplier: "",
  status: "Active",
  action: "new",
  validationErrors: [],
});

export default function InventoryGrid({ session, onStartNewImport }: InventoryGridProps) {

  const { toast } = useToast();
  const [rows, setRows] = useState<InventoryRecord[]>(session.records);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [brandFilter, setBrandFilter] = useState("All");
  const [warehouseFilter, setWarehouseFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [stockFilter, setStockFilter] = useState("All");
  
  const [savedRows, setSavedRows] = useState<InventoryRecord[]>(
    session.records
  );
  const [changedCells, setChangedCells] = useState<Set<string>>(new Set());

  const [dirtyRows, setDirtyRows] = useState<Map<string, InventoryRecord>>(
    new Map()
  );
  const [selectedRows, setSelectedRows] = useState<InventoryRecord[]>([]);

  const [bulkField, setBulkField] = useState<EditableField>("category");
  const [bulkValue, setBulkValue] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [validationSummary, setValidationSummary] = useState<{
    status: string;
    totalRecords: number;
    validRecords: number;
    invalidRecords: number;
  } | null>(null);

  const [isValidating, setIsValidating] = useState(false);

  const [importSummary, setImportSummary] = useState<any>(null);
  const [showFinalizeReview, setShowFinalizeReview] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [isFinalized, setIsFinalized] = useState(false);

  const columnDefs = useMemo<ColDef<InventoryRecord>[]>(
    () => [
      {
        headerName: "#",
        valueGetter: (params) => params.node?.rowIndex != null ? params.node.rowIndex + 1 : "",
        width: 75,
        pinned: "left",
        editable: false,
        filter: false,
        sortable: false,
      },
      { field: "sku", headerName: "SKU", minWidth: 130 },
      { field: "productName", headerName: "Product Name", minWidth: 180 },
      { field: "category", minWidth: 140 },
      { field: "brand", minWidth: 130 },
      { field: "costPrice", headerName: "Cost Price", minWidth: 120 },
      { field: "sellingPrice", headerName: "Selling Price", minWidth: 130 },
      { field: "quantity", minWidth: 110 },
      { field: "warehouse", minWidth: 150 },
      { field: "supplier", minWidth: 150 },
      {
        field: "status",
        minWidth: 120,
        cellEditor: "agSelectCellEditor",
        cellEditorParams: {
          values: ["Active", "Inactive"],
        },
      },
      {
        headerName: "Issues",
        minWidth: 100,
        editable: false,
        sortable: true,
        filter: true,
        valueGetter: (params) =>  params.data?.validationErrors.length || 0,
        cellStyle: (params) => ({
          color: params.value > 0 ? "#dc2626" : "#15803d",
          fontWeight: params.value > 0 ? "bold" : "normal",
        }),
      },
    ],
    []
  );

  const defaultColDef = useMemo<ColDef<InventoryRecord>>(
    () => ({
      editable: (params) => params.data?.action !== "deleted",
      sortable: true,
      filter: true,
      resizable: true,
      minWidth: 110,

      cellClassRules: {
        "invalid-cell": (params) =>
            !!params.data?.validationErrors.some(
            (issue) => issue.field === params.colDef.field
            ),
        "changed-cell": (params) => {
          if (!params.data || !params.colDef.field) return false;
          if (params.data.action === "new") return true;
          return changedCells.has(`${params.data.rowId}:${params.colDef.field}`);
        },
      },
    }),
    [changedCells]
  );

  const rowSelection = useMemo(
    () => ({
      mode: "multiRow" as const,
    }),
    []
  );


  const trackChanges = (updatedRecords: InventoryRecord[]) => {  
    setDirtyRows((previous) => {
      const updated = new Map(previous);

      updatedRecords.forEach((record) => {
        updated.set(record.rowId, record);
      });

      return updated;
    });
    
    setMessage("");
    setError("");
    setValidationSummary(null);
  };


    const onCellValueChanged = (
        event: CellValueChangedEvent<InventoryRecord>
    ) => {
        if (!event.data || event.oldValue === event.newValue) return;

        const field = event.colDef.field;

        const updatedRecord = {
            ...event.data,
            action: event.data.action === "new" ? "new" as const : "modified" as const,
            validationErrors: event.data.validationErrors.filter(
            (issue) => issue.field !== field
            ),
        };

        setRows((previous) =>
            previous.map((row) =>
            row.rowId === updatedRecord.rowId ? updatedRecord : row
          )
        );

        trackChanges([updatedRecord]);
        if (field) setChangedCells((previous) => new Set(previous).add(`${updatedRecord.rowId}:${field}`));
        setValidationSummary(null);
    };

  const onSelectionChanged = (
    event: SelectionChangedEvent<InventoryRecord>
  ) => {
    setSelectedRows(event.api.getSelectedRows());
  };

  const handleAddRow = () => {
    const newRecord = emptyRecord();

    setRows((previous) => [
      newRecord,
      ...previous, 
    ]);

    trackChanges([newRecord]);
  };

  const handleDuplicateRow = () => {
    const source = selectedRows[0];

    if (!source || source.action === "deleted") return;

    const duplicatedRecord: InventoryRecord = {
      ...source,
      rowId: crypto.randomUUID(),
      sku: "",
      action: "new",
      validationErrors: [],
    };

    setRows((previous) => [
      duplicatedRecord,
      ...previous, 
    ]);

    trackChanges([duplicatedRecord]);
  };

  const handleDeleteRows = () => {
    if (selectedRows.length === 0) return;

    const selectedIds = new Set(selectedRows.map((row) => row.rowId));

    const unsavedNewIds = new Set(selectedRows.filter((row) => row.action === "new" && !savedRows.some((saved) => saved.rowId === row.rowId)).map((row) => row.rowId));
    const updatedRecords = rows.filter((row) => !unsavedNewIds.has(row.rowId)).map((row) => {
      
      if (!selectedIds.has(row.rowId)) return row;
      return { ...row, action: "deleted" as const };
      
    });

    setRows(updatedRecords);
    setDirtyRows((previous) => {
      const next = new Map(previous);
      unsavedNewIds.forEach((id) => next.delete(id));
      updatedRecords.filter((row) => selectedIds.has(row.rowId)).forEach((row) => next.set(row.rowId, row));
      return next;
    });
    setMessage("");
    setError("");
    setValidationSummary(null);

    setSelectedRows([]);
  };

  const handleBulkEdit = () => {
    if (selectedRows.length === 0 || !bulkValue.trim()) return;

    const selectedIds = new Set(
      selectedRows
        .filter((row) => row.action !== "deleted")
        .map((row) => row.rowId)
    );

    const updatedRecords = rows.map((row) => {
      if (!selectedIds.has(row.rowId)) return row;

      return {
        ...row,
        [bulkField]: bulkValue,
        action: row.action === "new" ? "new" as const : "modified" as const,
      };
    });

    const changedRecords = updatedRecords.filter((row) =>
      selectedIds.has(row.rowId)
    );

    setRows(updatedRecords);
    trackChanges(changedRecords);
    setChangedCells((previous) => {
      const next = new Set(previous);
      changedRecords.forEach((record) => next.add(`${record.rowId}:${bulkField}`));
      return next;
    });

    setBulkValue("");
  };



  const handleSave = async () => {
    if (dirtyRows.size === 0) return;

    try {
      setIsSaving(true);
      setError("");
      setMessage("");

      const records = Array.from(dirtyRows.values()).map((record) => {
        const savedRecord = savedRows.find(
          (saved) => saved.rowId === record.rowId
        );

        const fields: Record<string, string> = {};

        // New rows need all their fields.
        if (!savedRecord) {
          editableFields.forEach((field) => {
            fields[field] = String(record[field] ?? "");
          });
        } else {
          // Existing rows only send fields that actually changed.
          editableFields.forEach((field) => {
            const currentValue = String(record[field] ?? "");
            const savedValue = String(savedRecord[field] ?? "");

            if (currentValue !== savedValue) {
              fields[field] = currentValue;
            }
          });
        }

        return {
          rowId: record.rowId,
          action:
            record.action === "new" || record.action === "deleted"
              ? record.action
              : undefined,
          fields,
        };
      });

      const result = await updateImportRecords(
        session.importId,
        records
      );

      setRows(result.data);
      setSavedRows(result.data);
      setDirtyRows(new Map());

      setMessage("All changes saved successfully.");
      toast({ 
        title: "Changes saved", 
        description: "Your staged inventory updates are saved.", 
        variant: "success" 
      });

    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save changes.";
      setError(message);
      toast({ 
        title: "Could not save changes", 
        description: message, 
        variant: "error" 
      });

    } finally {
      setIsSaving(false);
    }
  };

;

  const visibleRecords = rows.filter((row) => row.action !== "deleted");
  const uniqueValues = (field: "category" | "brand" | "warehouse") => Array.from(new Set(visibleRecords.map((row) => row[field]).filter(Boolean))).sort();

  const displayedRows = visibleRecords.filter((row) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [row.sku, row.productName, row.brand, row.category].some((value) => String(value ?? "").toLowerCase().includes(query));
    const matchesStock = stockFilter === "All" || (stockFilter === "Low" ? Number(row.quantity) < 10 : Number(row.quantity) === 0);
    return matchesSearch && (categoryFilter === "All" || row.category === categoryFilter) && (brandFilter === "All" || row.brand === brandFilter) && (warehouseFilter === "All" || row.warehouse === warehouseFilter) && (statusFilter === "All" || row.status === statusFilter) && matchesStock;
  });

  const handleValidate = async () => {
    if (dirtyRows.size > 0) {
        setError("Please save your changes before validating.");
        toast({ 
          title: "Save changes first", 
          description: "Your staged edits must be saved before validation.", 
          variant: "error" 
        });

        return;
    }

    try {
        setIsValidating(true);
        setError("");
        setMessage("");

        const result = await validateImportSession(session.importId);

        setRows(result.data.records);

        setValidationSummary({
          status: result.data.status,
          totalRecords: result.data.totalRecords,
          validRecords: result.data.validRecords,
          invalidRecords: result.data.invalidRecords,
        });

        setMessage(result.message);
        toast({ 
          title: "Validation complete", 
          description: result.message, 
          variant: result.data.invalidRecords > 0 ? "error" : "success" 
        });

    } catch (err) {
        const message = err instanceof Error ? err.message : "Validation failed.";
        setError(message);
        toast({ 
          title: "Validation failed", 
          description: message, variant: "error", 
        });

    } finally {
        setIsValidating(false);
    }
    };

    const handleReviewFinalization = async () => {
        try {
            const result = await getImportSummary(session.importId);

            if (!result.canFinalize) {
              setMessage("Please fix all validation errors before finalizing.");
              return;
            }

            setImportSummary(result.summary);
            setShowFinalizeReview(true);
            setMessage("");
            toast({ 
              title: "Import is ready", 
              description: "Review the summary before finalizing.", 
              variant: "success" 
            });

        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Failed to review import.");
        }
    };

    const handleFinalize = async () => {
        try {
            setIsFinalizing(true);

            const result = await finalizeImport(session.importId);

            setIsFinalized(true);
            setShowFinalizeReview(false);
            setMessage(result.message);
            toast({ 
              title: "Import finalized", 
              description: result.message, 
              variant: "success" 
            });

        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Failed to finalize import.");

        } finally {
            setIsFinalizing(false);
        }
    };


  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-950">Inventory spreadsheet</h2>
          <p className="mt-1 text-sm text-slate-500">
            {visibleRecords.length} active rows · {dirtyRows.size} unsaved changes
          </p>
        </div>

        <Button
          disabled={dirtyRows.size === 0 || isSaving}
          onClick={handleSave}
        >
          {isSaving ? "Saving..." : "Save changes"}
        </Button>

        <Button variant="outline"
          disabled={isValidating || isSaving || dirtyRows.size > 0}
          onClick={handleValidate}
        >
          {isValidating ? "Validating..." : "Validate records"}
        </Button>

        <Button variant="default"
            onClick={handleReviewFinalization}
            disabled={
                !validationSummary ||
                validationSummary.status !== "validated" ||
                dirtyRows.size > 0 ||
                isSaving ||
                isValidating ||
                isFinalized
            }
        >
            Review & Finalize
        </Button>

      </div>

      {validationSummary && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="p-4 shadow-none">
            <p className="text-xs font-medium text-slate-500">Total records</p>
            <strong className="mt-2 block text-2xl font-semibold text-slate-950">{validationSummary.totalRecords}</strong>
          </Card>
          <Card className="p-4 shadow-none">
            <p className="text-xs font-medium text-slate-500">Valid records</p>
            <strong className="mt-2 block text-2xl font-semibold text-emerald-700">{validationSummary.validRecords}</strong>
          </Card>
          <Card className="p-4 shadow-none">
            <p className="text-xs font-medium text-slate-500">Invalid records</p>
            <strong className="mt-2 block text-2xl font-semibold text-red-700">{validationSummary.invalidRecords}</strong>
          </Card>
        </div>
      )}

      {validationSummary && validationSummary.invalidRecords > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <strong>Please correct the following issues:</strong>

            <ul>
            {rows.flatMap((row) =>
                row.validationErrors.map((issue, index) => (
                <li key={`${row.rowId}-${issue.field}-${index}`}>
                    Row {rows.findIndex((item) => item.rowId === row.rowId) + 1}
                    {" — "}
                    {issue.field}: {issue.message}
                </li>
                ))
            )}
            </ul>
        </div>
      )}


      {showFinalizeReview && importSummary && (
        <Card className="p-5 sm:p-6">
            <h3 className="text-lg font-semibold text-slate-950">Review import</h3>

            <p className="mt-1 text-sm text-slate-500">Please review these changes before applying them to your inventory.</p>

            <div className="my-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><span className="text-xs text-slate-500">Total records</span>
                <strong className="mt-2 block text-xl font-semibold text-slate-900">{importSummary.totalRecords}</strong>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><span className="text-xs text-slate-500">New</span>
                <strong className="mt-2 block text-xl font-semibold text-slate-900">{importSummary.newRecords}</strong>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><span className="text-xs text-slate-500">Modified</span>
                <strong className="mt-2 block text-xl font-semibold text-slate-900">{importSummary.modifiedRecords}</strong>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><span className="text-xs text-slate-500">Deleted</span>
                <strong className="mt-2 block text-xl font-semibold text-slate-900">{importSummary.deletedRecords}</strong>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><span className="text-xs text-slate-500">Unchanged</span>
                <strong className="mt-2 block text-xl font-semibold text-slate-900">{importSummary.unchangedRecords}</strong>
            </div>

            <div className="rounded-lg border border-red-100 bg-red-50 p-3"><span className="text-xs text-red-600">Invalid</span>
                <strong className="mt-2 block text-xl font-semibold text-red-700">{importSummary.invalidRecords}</strong>
            </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline"
                onClick={() => setShowFinalizeReview(false)}
                disabled={isFinalizing}
            >
                Go Back
            </Button>

            <Button
                onClick={handleFinalize}
                disabled={isFinalizing || importSummary.invalidRecords > 0}
            >
                {isFinalizing ? "Finalizing..." : "Confirm & Finalize"}
            </Button>
            </div>
        </Card>
        )}

        {isFinalized && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900">
                <h3 className="font-semibold">Import completed successfully</h3>
                <p className="mt-1 text-sm">Your changes have been applied to the inventory.</p>

                <Button 
                  className="mt-3"
                  onClick={onStartNewImport} 
                >
                  Import Another CSV
                </Button>
            </div>
        )}

      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-blue-500" /> New</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-amber-500" /> Modified</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-red-500" /> Deleted</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-red-700" /> Invalid cell</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={handleAddRow}>
          + Add row
        </Button>

        <Button variant="outline" size="sm"
          disabled={selectedRows.length !== 1}
          onClick={handleDuplicateRow}
        >
          Duplicate selected
        </Button>

        <Button variant="destructive" size="sm"
          disabled={selectedRows.length === 0}
          onClick={handleDeleteRows}
        >
          Delete selected ({selectedRows.length})
        </Button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <strong className="mr-1 text-sm font-semibold text-slate-700">Bulk edit selected rows</strong>

        <select
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:ring-4 focus:ring-slate-100"
          value={bulkField}
          onChange={(event) =>
            setBulkField(event.target.value as EditableField)
          }
        >
          {editableFields.map((field) => (
            <option key={field} value={field}>
              {field}
            </option>
          ))}
        </select>

        {bulkField === "status" ? (
          <select
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:ring-4 focus:ring-slate-100"
            value={bulkValue}
            onChange={(event) => setBulkValue(event.target.value)}
          >
            <option value="">Choose status</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        ) : (
          <input
            className="h-9 min-w-40 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none placeholder:text-slate-400 focus:ring-4 focus:ring-slate-100"
            value={bulkValue}
            onChange={(event) => setBulkValue(event.target.value)}
            placeholder="Enter value"
          />
        )}

        <Button variant="outline" size="sm"
          disabled={
            selectedRows.length === 0 ||
            !bulkValue.trim()
          }
          onClick={handleBulkEdit}
        >
          Apply to {selectedRows.length} selected
        </Button>
      </div>

      {message && 
        <p 
          role="status" 
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {message}
        </p>
      }
      
      {error && 
        <p 
          role="alert" 
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
            </p>
      }

      <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <input 
          aria-label="Search imported records" 
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-slate-200 xl:col-span-2" 
          placeholder="Search SKU, product, brand, category…" 
          value={search} 
          onChange={(event) => setSearch(event.target.value)} 
        />

        {(
          [
            ["Category", categoryFilter, setCategoryFilter, uniqueValues("category")],
            ["Brand", brandFilter, setBrandFilter, uniqueValues("brand")],
            ["Warehouse", warehouseFilter, setWarehouseFilter, uniqueValues("warehouse")],
          ] as const
        ).map(([label, value, setter, options]) => (
          <select
            key={label}
            aria-label={`${label} filter`}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm"
            value={value}
            onChange={(event) => setter(event.target.value)}
          >
            <option value="All">All {label.toLowerCase()}s</option>

            {options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        ))}
        
        <select 
          aria-label="Status filter" 
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" 
          value={statusFilter} 
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="All">All statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>

        <select 
          aria-label="Stock quantity filter" 
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" 
          value={stockFilter} 
          onChange={(event) => setStockFilter(event.target.value)}
        >
          <option value="All">Any stock</option>
          <option value="Low">Low stock (&lt; 10)</option>
          <option value="Out">Out of stock</option>
        </select>

      </div>

      <p className="text-xs text-slate-400">Showing {displayedRows.length} of {visibleRecords.length} active rows</p>

      <div className="inventory-grid overflow-hidden rounded-xl">
        <AgGridReact<InventoryRecord>
          theme={themeQuartz}
          rowData={rows.filter((row) => row.action === "deleted" || displayedRows.some((visible) => visible.rowId === row.rowId))}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          rowSelection={rowSelection}
          getRowId={(params) => params.data.rowId}
          onCellValueChanged={onCellValueChanged}
          onSelectionChanged={onSelectionChanged}
          getRowStyle={(params): RowStyle | undefined => {
            if (params.data?.action === "deleted") return { background: "#fee2e2", color: "#991b1b" };
            if (params.data?.action === "new") return { background: "#eff6ff", borderLeft: "3px solid #3b82f6" };
            if (params.data?.action === "modified") return { background: "#fffbeb", borderLeft: "3px solid #f59e0b" };
            return undefined;
          }}
          pagination={true}
          paginationPageSize={50}
          paginationPageSizeSelector={[25, 50, 100]}
          animateRows={true}
          stopEditingWhenCellsLoseFocus={true}
        />
      </div>

      <p className="text-xs leading-5 text-slate-400">
        Double-click a cell to edit it. Select rows to perform bulk operations. New and modified rows are colour-coded; deleted rows remain staged until finalization. Filters and search apply to the visible grid.
      </p>
    </section>
  );
}
