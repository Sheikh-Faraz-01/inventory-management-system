import { useMemo, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type ColDef,
  type CellValueChangedEvent,
  type SelectionChangedEvent,
} from "ag-grid-community";

import type { InventoryRecord, ImportSession } from "../types/inventory";
import {
  updateImportRecords,
  validateImportSession,
  getImportSummary, 
  finalizeImport,
} from "../services/api";

ModuleRegistry.registerModules([AllCommunityModule]);

interface InventoryGridProps {
  session: ImportSession;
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

export default function InventoryGrid({ session }: InventoryGridProps) {
  const [rows, setRows] = useState<InventoryRecord[]>(session.records);
  
  const [savedRows, setSavedRows] = useState<InventoryRecord[]>(
    session.records
  );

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
        valueGetter: (params) =>
          params.node?.rowIndex != null ? params.node.rowIndex + 1 : "",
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
        valueGetter: (params) =>
            params.data?.validationErrors.length || 0,
        cellStyle: (params) =>
            params.value > 0
            ? { color: "#dc2626", fontWeight: "bold" }
            : { color: "#15803d" },
        },
    ],
    []
  );

  const defaultColDef = useMemo<ColDef>(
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
        },
    }),
    []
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
        setValidationSummary(null);
    };

  const onSelectionChanged = (
    event: SelectionChangedEvent<InventoryRecord>
  ) => {
    setSelectedRows(event.api.getSelectedRows());
  };

  const handleAddRow = () => {
    const newRecord = emptyRecord();

    setRows((previous) => [...previous, newRecord]);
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

    setRows((previous) => [...previous, duplicatedRecord]);
    trackChanges([duplicatedRecord]);
  };

  const handleDeleteRows = () => {
    if (selectedRows.length === 0) return;

    const selectedIds = new Set(selectedRows.map((row) => row.rowId));

    const updatedRecords = rows.map((row) => {
      if (!selectedIds.has(row.rowId)) return row;

      return {
        ...row,
        action: "deleted" as const,
      };
    });

    setRows(updatedRecords);

    trackChanges(
      updatedRecords.filter((row) => selectedIds.has(row.rowId))
    );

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
      };
    });

    const changedRecords = updatedRecords.filter((row) =>
      selectedIds.has(row.rowId)
    );

    setRows(updatedRecords);
    trackChanges(changedRecords);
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
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save changes."
      );
    } finally {
      setIsSaving(false);
    }
  };

  // const handleSave = async () => {
  //   if (dirtyRows.size === 0) return;

  //   try {
  //     setIsSaving(true);
  //     setError("");
  //     setMessage("");

  //     const records = Array.from(dirtyRows.values()).map((record) => {
  //       const fields: Record<string, string> = {};

  //       editableFields.forEach((field) => {
  //         fields[field] = String(record[field] ?? "");
  //       });

  //       return {
  //         rowId: record.rowId,
  //         action:
  //           record.action === "new" || record.action === "deleted"
  //             ? record.action
  //             : undefined,
  //         fields,
  //       };
  //     });

  //     const result = await updateImportRecords(session.importId, records);

  //     setRows(result.data);
  //     setDirtyRows(new Map());
  //     setMessage("All changes saved successfully.");
  //   } catch (err) {
  //     setError(
  //       err instanceof Error ? err.message : "Failed to save changes."
  //     );
  //   } finally {
  //     setIsSaving(false);
  //   }
  // };

  const visibleRecords = rows.filter((row) => row.action !== "deleted");

  const handleValidate = async () => {
    if (dirtyRows.size > 0) {
        setError("Please save your changes before validating.");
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
    } catch (err) {
        setError(
        err instanceof Error ? err.message : "Validation failed."
        );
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
        } catch (error) {
            setMessage(
            error instanceof Error ? error.message : "Failed to review import."
            );
        }
    };

    const handleFinalize = async () => {
        try {
            setIsFinalizing(true);

            const result = await finalizeImport(session.importId);

            setIsFinalized(true);
            setShowFinalizeReview(false);
            setMessage(result.message);
        } catch (error) {
            setMessage(
            error instanceof Error ? error.message : "Failed to finalize import."
            );
        } finally {
            setIsFinalizing(false);
        }
    };


  return (
    <section className="grid-section">
      <div className="grid-toolbar">
        <div>
          <h2>Inventory spreadsheet</h2>
          <p className="muted">
            {visibleRecords.length} active rows · {dirtyRows.size} unsaved changes
          </p>
        </div>

        <button
          className="primary-button"
          disabled={dirtyRows.size === 0 || isSaving}
          onClick={handleSave}
        >
          {isSaving ? "Saving..." : "Save changes"}
        </button>

        <button
          className="secondary-button"
          disabled={isValidating || isSaving || dirtyRows.size > 0}
          onClick={handleValidate}
        >
          {isValidating ? "Validating..." : "Validate records"}
        </button>

        <button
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
        </button>

      </div>

      {validationSummary && (
        <div className="validation-summary">
            <div className="validation-stat">
            Total records
            <strong>{validationSummary.totalRecords}</strong>
            </div>

            <div className="validation-stat valid">
            Valid records
            <strong>{validationSummary.validRecords}</strong>
            </div>

            <div className="validation-stat invalid">
            Invalid records
            <strong>{validationSummary.invalidRecords}</strong>
            </div>
        </div>
      )}

      {validationSummary && validationSummary.invalidRecords > 0 && (
        <div className="validation-error-list">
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
        <div className="finalize-review">
            <h3>Review Import</h3>

            <p>Please review these changes before applying them to your inventory.</p>

            <div className="finalize-stats">
            <div>
                <span>Total Records</span>
                <strong>{importSummary.totalRecords}</strong>
            </div>

            <div>
                <span>New</span>
                <strong>{importSummary.newRecords}</strong>
            </div>

            <div>
                <span>Modified</span>
                <strong>{importSummary.modifiedRecords}</strong>
            </div>

            <div>
                <span>Deleted</span>
                <strong>{importSummary.deletedRecords}</strong>
            </div>

            <div>
                <span>Unchanged</span>
                <strong>{importSummary.unchangedRecords}</strong>
            </div>

            <div>
                <span>Invalid</span>
                <strong>{importSummary.invalidRecords}</strong>
            </div>
            </div>

            <div className="finalize-actions">
            <button
                onClick={() => setShowFinalizeReview(false)}
                disabled={isFinalizing}
            >
                Go Back
            </button>

            <button
                onClick={handleFinalize}
                disabled={isFinalizing || importSummary.invalidRecords > 0}
            >
                {isFinalizing ? "Finalizing..." : "Confirm & Finalize"}
            </button>
            </div>
        </div>
        )}

        {isFinalized && (
            <div className="finalized-message">
                <h3>Import Completed Successfully</h3>
                <p>Your changes have been applied to the inventory.</p>
            </div>
        )}

      <div className="row-actions">
        <button className="secondary-button" onClick={handleAddRow}>
          + Add row
        </button>

        <button
          className="secondary-button"
          disabled={selectedRows.length !== 1}
          onClick={handleDuplicateRow}
        >
          Duplicate selected
        </button>

        <button
          className="danger-button"
          disabled={selectedRows.length === 0}
          onClick={handleDeleteRows}
        >
          Delete selected ({selectedRows.length})
        </button>
      </div>

      <div className="bulk-edit-toolbar">
        <strong>Bulk edit selected rows</strong>

        <select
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
            value={bulkValue}
            onChange={(event) => setBulkValue(event.target.value)}
          >
            <option value="">Choose status</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        ) : (
          <input
            value={bulkValue}
            onChange={(event) => setBulkValue(event.target.value)}
            placeholder="Enter value"
          />
        )}

        <button
          className="secondary-button"
          disabled={
            selectedRows.length === 0 ||
            !bulkValue.trim()
          }
          onClick={handleBulkEdit}
        >
          Apply to {selectedRows.length} selected
        </button>
      </div>

      {message && <p className="success-message">{message}</p>}
      {error && <p className="error-message">{error}</p>}

      <div className="inventory-grid">
        <AgGridReact<InventoryRecord>
          theme={themeQuartz}
          rowData={rows}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          rowSelection={rowSelection}
          getRowId={(params) => params.data.rowId}
          onCellValueChanged={onCellValueChanged}
          onSelectionChanged={onSelectionChanged}
          getRowStyle={(params) =>
            params.data?.action === "deleted"
              ? { background: "#fee2e2", color: "#991b1b" }
              : undefined
          }
          pagination={true}
          paginationPageSize={50}
          paginationPageSizeSelector={[25, 50, 100]}
          animateRows={true}
          stopEditingWhenCellsLoseFocus={true}
        />
      </div>

      <p className="muted grid-note">
        Double-click a cell to edit it. Select rows to perform bulk operations.
        Deleted rows are retained in staging until finalization.
      </p>
    </section>
  );
}
