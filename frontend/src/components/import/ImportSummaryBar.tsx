import type { ImportSessionView } from "../../services/imports";
import type { RowFilter } from "./status";

interface ImportSummaryBarProps {
  session: ImportSessionView;
  filter: RowFilter;
  onChange: (filter: RowFilter) => void;
  orientation?: "horizontal" | "vertical";
}

const chipBase =
  "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400";

export function ImportSummaryBar({ session, filter, onChange, orientation = "horizontal" }: ImportSummaryBarProps) {
  const imported = session.importedRows ?? 0;
  const failed = session.failedRows ?? 0;
  const needsFixing = session.invalidRows + session.duplicateRows + failed;
  const vertical = orientation === "vertical";

  const chips: Array<{
    id: RowFilter;
    label: string;
    count: number;
    description: string;
    activeClass: string;
    countClass: string;
  }> = [
    {
      id: "ALL",
      label: "All rows",
      count: session.totalRows,
      description: "Every row in this import.",
      activeClass: "border-slate-300 bg-white text-slate-950 shadow-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-white",
      countClass: "bg-slate-100 text-slate-700 dark:bg-neutral-700 dark:text-neutral-100",
    },
    {
      id: "VALID",
      label: "Ready to import",
      count: session.validRows,
      description: "Rows that passed every check and can be imported now.",
      activeClass: "border-emerald-300 bg-emerald-50 text-emerald-900 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
      countClass: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200",
    },
    {
      id: "NEEDS_FIXING",
      label: "Needs fixing",
      count: needsFixing,
      description: `${session.invalidRows} invalid · ${session.duplicateRows} duplicated SKU · ${failed} failed to import`,
      activeClass: "border-amber-300 bg-amber-50 text-amber-900 shadow-sm dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
      countClass: "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200",
    },
    {
      id: "IMPORTED",
      label: "Imported",
      count: imported,
      description: "Rows already added to your product catalog.",
      activeClass: "border-slate-300 bg-white text-slate-950 shadow-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-white",
      countClass: "bg-slate-100 text-slate-700 dark:bg-neutral-700 dark:text-neutral-100",
    },
  ];

  return (
    <div
      className={vertical ? "flex flex-col gap-1.5" : "flex flex-wrap items-center gap-2"}
      role="group"
      aria-label="Filter rows by status"
    >
      {chips.map((chip) => {
        const active = filter === chip.id;
        return (
          <button
            key={chip.id}
            type="button"
            title={chip.description}
            aria-pressed={active}
            onClick={() => onChange(chip.id)}
            className={`${chipBase} ${vertical ? "w-full justify-between" : ""} ${active ? chip.activeClass : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:text-white"}`}
          >
            <span>{chip.label}</span>
            <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${chip.countClass}`}>
              {chip.count.toLocaleString()}
            </span>
          </button>
        );
      })}
    </div>
  );
}
