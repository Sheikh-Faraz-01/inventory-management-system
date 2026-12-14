import { useState, type DragEvent } from "react";
import { Button } from "../ui/button";

export function ImportSteps({ current }: { current: 1 | 2 | 3 }) {
  const steps = ["Upload", "Review and fix", "Done"] as const;

  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium" aria-label="Import progress">
      {steps.map((label, index) => {
        const step = (index + 1) as 1 | 2 | 3;
        const done = step < current;
        const active = step === current;
        return (
          <li key={label} className="flex items-center gap-1.5">
            <span
              className={`flex size-4.5 items-center justify-center rounded-full text-[10px] font-semibold ${
                done
                  ? "bg-emerald-600 text-white"
                  : active
                    ? "bg-slate-900 text-white dark:bg-white dark:text-neutral-950"
                    : "bg-slate-200 text-slate-500 dark:bg-neutral-800 dark:text-neutral-400"
              }`}
              aria-hidden="true"
            >
              {done ? "✓" : step}
            </span>
            <span className={active ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-neutral-400"}>{label}</span>
            {step < steps.length && <span className="h-px w-3 bg-slate-300 dark:bg-neutral-700" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

const requiredColumns = ["SKU", "Name", "Category", "Unit", "Cost price", "Selling price", "Quantity"];
const optionalColumns = ["Barcode", "Brand", "Description"];

function downloadTemplate() {
  const csv = [
    "SKU,Name,Barcode,Brand,Description,Category,Unit,Cost Price,Selling Price,Quantity",
    'SKU-001,Example product,012345678901,Acme,A short description,Beverages,Piece,10.50,15.00,25',
  ].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "inventory-import-template.csv";
  link.click();
  URL.revokeObjectURL(url);
}

interface ImportUploadPanelProps {
  file: File | null;
  uploading: boolean;
  validating: boolean;
  error: string;
  onChooseFile: (file: File | null) => void;
  onUpload: () => void;
}

export function ImportUploadPanel({ file, uploading, validating, error, onChooseFile, onUpload }: ImportUploadPanelProps) {
  const [dragging, setDragging] = useState(false);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    if (dropped) onChooseFile(dropped);
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
          dragging
            ? "border-slate-900 bg-slate-100 dark:border-white dark:bg-neutral-800"
            : "border-slate-300 bg-slate-50/70 dark:border-neutral-700 dark:bg-neutral-900/60"
        }`}
      >
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Drag and drop your file here</p>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">CSV or XLSX · up to 50 MB</p>
        <label className="mt-3 inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800">
          Browse files
          <input
            className="sr-only"
            type="file"
            accept=".csv,.xlsx"
            onChange={(event) => onChooseFile(event.target.files?.[0] ?? null)}
          />
        </label>
        {file && (
          <p className="mt-3 break-all text-xs text-slate-700 dark:text-slate-200">
            <span className="font-medium">{file.name}</span>
            <span className="text-slate-400 dark:text-slate-500"> · {(file.size / 1024 / 1024).toFixed(2)} MB</span>
          </p>
        )}
      </div>

      <details className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-neutral-800 dark:bg-neutral-950">
        <summary className="cursor-pointer select-none text-xs font-medium text-slate-600 dark:text-neutral-300">
          What columns do I need?
        </summary>
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap gap-1">
            {requiredColumns.map((column) => (
              <span key={column} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-neutral-800 dark:text-neutral-200">
                {column}
              </span>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Required. Optional: {optionalColumns.join(", ")}.</p>
          <button
            type="button"
            onClick={downloadTemplate}
            className="text-xs font-medium text-slate-600 underline-offset-2 hover:text-slate-950 hover:underline dark:text-neutral-300 dark:hover:text-white"
          >
            Download a template
          </button>
        </div>
      </details>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </p>
      )}

      <Button
        type="button"
        disabled={!file || uploading}
        onClick={onUpload}
        className="w-full"
      >
        {uploading ? (validating ? "Checking your rows…" : "Uploading…") : "Upload and check rows"}
      </Button>
    </div>
  );
}
