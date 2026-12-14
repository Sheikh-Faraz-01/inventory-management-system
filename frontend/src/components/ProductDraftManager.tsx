import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import { AllCommunityModule, ModuleRegistry, themeQuartz, type ColDef, type ICellRendererParams } from "ag-grid-community";
import {
  createProductDraft, deleteProductDraft, finalizeProductDraft, getProductDrafts, updateProductDraft,
  type CatalogCategory, type CatalogUnit, type ProductDraft, type ProductInput,
} from "../services/catalog";
import { Button } from "./ui/button";
import { useToast } from "./ui/toaster";
import { useTheme } from "../context/ThemeContext";

ModuleRegistry.registerModules([AllCommunityModule]);

type DraftRow = {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  description: string;
  categoryId: string;
  unitId: string;
  costPrice: string;
  sellingPrice: string;
  quantity: number | null;
};

type Props = { categories: CatalogCategory[]; units: CatalogUnit[] };

const isMoney = (value: unknown) => typeof value === "string" && /^\\d{1,10}(\\.\\d{1,2})?$/.test(value.trim());
const missing = (field: keyof ProductInput, value: unknown) => {
  if (field === "quantity") return value === null || value === undefined || value === "" || !Number.isInteger(Number(value)) || Number(value) < 0;
  if (field === "costPrice" || field === "sellingPrice") return !isMoney(value);
  return !String(value ?? "").trim();
};

export default function ProductDraftManager({ categories, units }: Props) {
  const { theme } = useTheme();
  const { toast } = useToast();
  const [drafts, setDrafts] = useState<ProductDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [finalizing, setFinalizing] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<Record<string, "saving" | "error">>({});
  const [attempted, setAttempted] = useState<string[]>([]);
  const timers = useRef<Record<string, number>>({});
  const pending = useRef<Record<string, Partial<ProductInput>>>({});
  const inFlight = useRef<Record<string, boolean>>({});

  const notifyError = (error: unknown) => toast({
    title: "Something went wrong",
    description: error instanceof Error ? error.message : "Please try again.",
    variant: "error",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getProductDrafts();
      setDrafts(result.drafts);
    } catch (error) { notifyError(error); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const flush = useCallback(async (id: string) => {
    if (inFlight.current[id] || !pending.current[id]) return;
    const snapshot = pending.current[id];
    inFlight.current[id] = true;
    try {
      const result = await updateProductDraft(id, snapshot);
      if (pending.current[id] === snapshot) {
        delete pending.current[id];
        setDrafts((current) => current.map((draft) => draft.id === id ? result.draft : draft));
        setSaveStatus((current) => { const next = { ...current }; delete next[id]; return next; });
      }
    } catch (error) {
      setSaveStatus((current) => ({ ...current, [id]: "error" }));
      notifyError(error);
    } finally {
      inFlight.current[id] = false;
      if (pending.current[id] && pending.current[id] !== snapshot) void flush(id);
    }
  }, []);

  const rows = useMemo<DraftRow[]>(() => drafts.map((draft) => {
    const data = { ...draft.data, ...pending.current[draft.id] };
    return {
      id: draft.id, sku: data.sku ?? "", barcode: data.barcode ?? "", name: data.name ?? "",
      description: data.description ?? "", categoryId: data.categoryId ?? "", unitId: data.unitId ?? "",
      costPrice: data.costPrice ?? "", sellingPrice: data.sellingPrice ?? "",
      quantity: data.quantity ?? null,
    };
  }), [drafts]);

  const onCellValueChanged = (event: { data: DraftRow; colDef: { field?: string }; newValue: unknown; oldValue: unknown }) => {
    const field = event.colDef.field as keyof ProductInput | undefined;
    if (!field || event.newValue === event.oldValue) return;
    const value = field === "quantity"
      ? (event.newValue === "" || event.newValue === null ? null : Number(event.newValue))
      : String(event.newValue ?? "");
    const id = event.data.id;
    const current = drafts.find((draft) => draft.id === id);
    if (!current) return;
    const next = { ...current.data, ...pending.current[id], [field]: value };
    pending.current[id] = next;
    setDrafts((all) => all.map((draft) => draft.id === id ? { ...draft, data: next } : draft));
    setSaveStatus((all) => ({ ...all, [id]: "saving" }));
    if (timers.current[id]) window.clearTimeout(timers.current[id]);
    timers.current[id] = window.setTimeout(() => {
      delete timers.current[id];
      void flush(id);
    }, 500);
  };

  const addDraft = async () => {
    if (!categories.length || !units.length) {
      toast({ title: "Set up your catalogue first", description: "Add at least one category and one unit before creating a product.", variant: "error" });
      return;
    }
    setCreating(true);
    try {
      const result = await createProductDraft();
      const initial = { categoryId: categories[0].id, unitId: units[0].id };
      const saved = await updateProductDraft(result.draft.id, initial);
      setDrafts((current) => [saved.draft, ...current]);
    } catch (error) { notifyError(error); }
    finally { setCreating(false); }
  };

  const createProduct = async (id: string) => {
    if (finalizing.includes(id)) return;
    setAttempted((current) => current.includes(id) ? current : [...current, id]);
    if (timers.current[id]) {
      window.clearTimeout(timers.current[id]);
      delete timers.current[id];
    }
    if (pending.current[id]) {
      try {
        const saved = await updateProductDraft(id, pending.current[id]);
        delete pending.current[id];
        setDrafts((current) => current.map((draft) => draft.id === id ? saved.draft : draft));
      } catch (error) { notifyError(error); return; }
    }
    const draft = drafts.find((item) => item.id === id);
    if (!draft) return;
    const data = { ...draft.data, ...pending.current[id] };
    const required: (keyof ProductInput)[] = ["sku", "name", "categoryId", "unitId", "costPrice", "sellingPrice", "quantity"];
    if (required.some((field) => missing(field, data[field]))) {
      toast({ title: "Complete the required fields", description: "Fill every required cell highlighted in red. Quantity can be zero.", variant: "error" });
      return;
    }
    setFinalizing((current) => [...current, id]);
    try {
      const result = await finalizeProductDraft(id);
      setDrafts((current) => current.filter((item) => item.id !== id));
      delete pending.current[id];
      setAttempted((current) => current.filter((item) => item !== id));
      toast({ title: "Product created", description: result.product.name + " has been added to your catalogue.", variant: "success" });
    } catch (error) { notifyError(error); }
    finally { setFinalizing((current) => current.filter((item) => item !== id)); }
  };

  const removeDraft = async (id: string) => {
    if (!window.confirm("Delete this unfinished product draft? No product will be created or removed.")) return;
    try {
      await deleteProductDraft(id);
      setDrafts((current) => current.filter((item) => item.id !== id));
      delete pending.current[id];
      if (timers.current[id]) window.clearTimeout(timers.current[id]);
      setAttempted((current) => current.filter((item) => item !== id));
      toast({ title: "Draft deleted", variant: "success" });
    } catch (error) { notifyError(error); }
  };

  const columnDefs = useMemo<ColDef<DraftRow>[]>(() => {
    const invalid = (field: keyof ProductInput) => ({
      "draft-cell-invalid": (params: { data?: DraftRow; value: unknown }) =>
        !!params.data && attempted.includes(params.data.id) && missing(field, params.value),
    });
    const lookup = (items: { id: string; name: string }[]) => (params: { value: string }) =>
      items.find((item) => item.id === params.value)?.name ?? "";
    return [
      { field: "sku", headerName: "SKU *", minWidth: 120, editable: true, cellClassRules: invalid("sku") },
      { field: "name", headerName: "Product *", minWidth: 170, flex: 1, editable: true, cellClassRules: invalid("name") },
      { field: "barcode", headerName: "Barcode", minWidth: 125, editable: true },
      { field: "categoryId", headerName: "Category *", minWidth: 145, editable: true, cellEditor: "agSelectCellEditor", cellEditorParams: { values: categories.map((item) => item.id) }, valueFormatter: lookup(categories), cellClassRules: invalid("categoryId") },
      { field: "unitId", headerName: "Unit *", minWidth: 120, editable: true, cellEditor: "agSelectCellEditor", cellEditorParams: { values: units.map((item) => item.id) }, valueFormatter: lookup(units), cellClassRules: invalid("unitId") },
      { field: "quantity", headerName: "Stock *", minWidth: 100, editable: true, cellDataType: "number", cellClassRules: invalid("quantity") },
      { field: "costPrice", headerName: "Cost price *", minWidth: 125, editable: true, cellClassRules: invalid("costPrice") },
      { field: "sellingPrice", headerName: "Selling price *", minWidth: 135, editable: true, cellClassRules: invalid("sellingPrice") },
      { field: "description", headerName: "Description", minWidth: 165, editable: true },
      { headerName: "Status", width: 115, minWidth: 115, sortable: false, cellRenderer: (params: ICellRendererParams<DraftRow>) => {
        const status = params.data ? saveStatus[params.data.id] : undefined;
        return <span className="text-xs text-neutral-500">{status === "saving" ? "Saving…" : status === "error" ? "Save failed" : "Draft saved"}</span>;
      } },
      { headerName: "Actions", width: 155, minWidth: 155, sortable: false, cellRenderer: (params: ICellRendererParams<DraftRow>) => {
        const id = params.data?.id;
        if (!id) return null;
        return <div className="flex h-full items-center gap-1">
          <button type="button" disabled={finalizing.includes(id)} onClick={() => void createProduct(id)} className="rounded-md bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">{finalizing.includes(id) ? "Creating…" : "Create"}</button>
          <button type="button" disabled={finalizing.includes(id)} onClick={() => void removeDraft(id)} className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800">Delete</button>
        </div>;
      } },
    ];
  }, [categories, units, attempted, saveStatus, finalizing]);

  const gridTheme = useMemo(() => themeQuartz.withParams(theme === "dark" ? {
    backgroundColor: "#111111", foregroundColor: "#eeeeee", borderColor: "#303030",
    headerBackgroundColor: "#1b1b1b", oddRowBackgroundColor: "#151515", rowHoverColor: "#202020",
    accentColor: "#d4d4d4", browserColorScheme: "dark",
  } : {
    backgroundColor: "#ffffff", foregroundColor: "#171717", borderColor: "#e5e5e5",
    headerBackgroundColor: "#fafafa", oddRowBackgroundColor: "#ffffff", rowHoverColor: "#f5f5f5",
    accentColor: "#171717", browserColorScheme: "light",
  }), [theme]);

  return <section className="mb-5 overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
    <div className="flex flex-col justify-between gap-2 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800 sm:flex-row sm:items-center">
      <div><h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Unfinished product drafts</h3>
        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">Edits save automatically. Create a product only when all required fields are complete.</p></div>
      <Button size="sm" onClick={() => void addDraft()} disabled={creating}>{creating ? "Adding…" : "Add product draft"}</Button>
    </div>
    {loading ? <div className="px-4 py-8 text-center text-sm text-neutral-500">Loading drafts…</div> : drafts.length === 0 ?
      <div className="px-4 py-7 text-center text-sm text-neutral-500">No unfinished drafts. Select Add product draft to begin.</div> :
      <div className="inventory-grid inventory-grid-compact">
        <AgGridReact<DraftRow>
          theme={gridTheme} rowData={rows} columnDefs={columnDefs}
          defaultColDef={{ resizable: true, sortable: true, suppressMovable: true, minWidth: 100, wrapHeaderText: true, autoHeaderHeight: true }}
          rowHeight={44} headerHeight={42} getRowId={(params) => params.data.id}
          singleClickEdit stopEditingWhenCellsLoseFocus onCellValueChanged={onCellValueChanged}
          getRowStyle={() => ({ backgroundColor: theme === "dark" ? "#202020" : "#fafafa" })}
          domLayout="autoHeight" suppressHorizontalScroll={false}
        />
      </div>}
  </section>;
}
