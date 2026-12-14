import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AgGridReact } from "ag-grid-react";
import { AllCommunityModule, ModuleRegistry, themeQuartz, type CellValueChangedEvent, type ColDef, type ICellRendererParams } from "ag-grid-community";
import {
  createCategory, createUnit, deleteCategory, deleteProduct, deleteUnit,
  getCategories, getProducts, getUnits, updateCategory, updateProduct, updateUnit,
  createProductDraft, getProductDrafts, updateProductDraft, deleteProductDraft, finalizeProductDraft,
  type CatalogCategory, type CatalogProduct, type CatalogUnit, type ProductInput, type ProductDraft, type ProductDraftInput,
} from "../services/catalog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import { useToast } from "./ui/toaster";
import { Dialog } from "./ui/dialog";
import { AlertDialog } from "./ui/alert-dialog";
import { useTheme } from "../context/ThemeContext";

ModuleRegistry.registerModules([AllCommunityModule]);

type Section = "products" | "categories" | "units";
type ProductView = "all" | "active" | "drafts";
type DraftGridRow = {
  id: string;
  rowType: "draft";
  sku: string;
  barcode: string;
  name: string;
  description: string;
  categoryId: string;
  unitId: string;
  costPrice: string;
  sellingPrice: string;
  quantity: number | null;
  category: CatalogCategory;
  unit: CatalogUnit;
};
type ProductGridRow = (CatalogProduct & { rowType: "product" }) | DraftGridRow;

const validMoney = (value: unknown) => typeof value === "string" && /^\d{1,10}(\.\d{1,2})?$/.test(value.trim());
const fieldIsInvalid = (field: keyof ProductInput, value: unknown) => {
  if (field === "quantity") return value === null || value === undefined || value === "" || !Number.isSafeInteger(Number(value)) || Number(value) < 0;
  if (field === "costPrice" || field === "sellingPrice") return !validMoney(value);
  return !String(value ?? "").trim();
};
const draftIsInvalid = (row: DraftGridRow, categories: CatalogCategory[], units: CatalogUnit[]) =>
  (["sku", "name", "categoryId", "unitId", "costPrice", "sellingPrice", "quantity"] as (keyof ProductInput)[])
    .some((field) => fieldIsInvalid(field, row[field])) ||
  !categories.some((category) => category.id === row.categoryId) ||
  !units.some((unit) => unit.id === row.unitId);


export default function CatalogManagement() {
  const { theme } = useTheme();
  const gridTheme = useMemo(() => themeQuartz.withParams(theme === "dark" ? {
    backgroundColor: "#111111", foregroundColor: "#eeeeee", borderColor: "#303030",
    headerBackgroundColor: "#1b1b1b", oddRowBackgroundColor: "#151515",
    rowHoverColor: "#202020", accentColor: "#d4d4d4", browserColorScheme: "dark",
  } : {
    backgroundColor: "#ffffff", foregroundColor: "#171717", borderColor: "#e5e5e5",
    headerBackgroundColor: "#fafafa", oddRowBackgroundColor: "#ffffff",
    rowHoverColor: "#f5f5f5", accentColor: "#171717", browserColorScheme: "light",
  }), [theme]);
  const [section, setSection] = useState<Section>("products");
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [units, setUnits] = useState<CatalogUnit[]>([]);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [drafts, setDrafts] = useState<ProductDraft[]>([]);
  const [productView, setProductView] = useState<ProductView>("all");
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [finalizingDraftIds, setFinalizingDraftIds] = useState<string[]>([]);
  const [draftSaveState, setDraftSaveState] = useState<Record<string, "saving" | "error">>({});
  const draftPending = useRef<Record<string, ProductDraftInput>>({});
  const draftTimers = useRef<Record<string, number>>({});
  const draftInFlight = useRef<Record<string, boolean>>({});
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [productSaveState, setProductSaveState] = useState<Record<string, "saving" | "error">>({});
  const productDrafts = useRef<Record<string, Partial<ProductInput>>>({});
  const productSaveTimers = useRef<Record<string, number>>({});
  const productSaveInFlight = useRef<Record<string, boolean>>({});
  const [showCategoryDialog, setShowCategoryDialog] = useState(false);
  const [showUnitDialog, setShowUnitDialog] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [unitName, setUnitName] = useState("");
  const [unitSymbol, setUnitSymbol] = useState("");
  const [editingCatalog, setEditingCatalog] = useState<{ id: string; kind: "category" | "unit"; name: string; symbol: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ kind: "product" | "category" | "unit"; id: string; ids?: string[] } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { toast } = useToast();

  const notifyError = (error: unknown) => toast({
    title: "Something went wrong",
    description: error instanceof Error ? error.message : "Please try again.",
    variant: "error",
  });

  const loadLookups = useCallback(async () => {
    const [categoryResult, unitResult] = await Promise.all([getCategories(), getUnits()]);
    setCategories(categoryResult.categories);
    setUnits(unitResult.units);
  }, []);


  const loadDrafts = useCallback(async () => {
    const result = await getProductDrafts();
    setDrafts(result.drafts);
  }, []);

  const loadProducts = useCallback(async () => {
    const result = await getProducts({ page, pageSize: 10, search });
    setProducts(result.products);
    setTotal(result.pagination.total);
    setTotalPages(Math.max(1, result.pagination.totalPages));
  }, [page, search]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadLookups(), loadProducts(), loadDrafts()]);
    } catch (error) {
      notifyError(error);
    } finally {
      setLoading(false);
    }
  }, [loadLookups, loadProducts, loadDrafts]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void loadProducts().catch(notifyError);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [search, page, loadProducts]);

  const flushProductDraft = useCallback(async function flushProductDraft(productId: string) {
    const patch = productDrafts.current[productId];
    if (!patch || productSaveInFlight.current[productId]) return;
    productSaveInFlight.current[productId] = true;
    const snapshot = { ...patch };
    setProductSaveState((current) => ({ ...current, [productId]: "saving" }));
    try {
      const result = await updateProduct(productId, snapshot);
      if (productDrafts.current[productId] === patch) {
        delete productDrafts.current[productId];
        setProducts((current) => current.map((product) => product.id === productId ? result.product : product));
        setProductSaveState((current) => { const next = { ...current }; delete next[productId]; return next; });
      }
    } catch (error) {
      setProductSaveState((current) => ({ ...current, [productId]: "error" }));
      notifyError(error);
    } finally {
      productSaveInFlight.current[productId] = false;
      if (productDrafts.current[productId] && productDrafts.current[productId] !== patch) void flushProductDraft(productId);
    }
  }, []);

  const flushDraft = useCallback(async function flushDraft(id: string) {
    const patch = draftPending.current[id];
    if (!patch || draftInFlight.current[id]) return;
    draftInFlight.current[id] = true;
    const snapshot = { ...patch };
    setDraftSaveState((current) => ({ ...current, [id]: "saving" }));
    try {
      const result = await updateProductDraft(id, snapshot);
      if (draftPending.current[id] === patch) {
        delete draftPending.current[id];
        setDrafts((current) => current.map((draft) => draft.id === id ? result.draft : draft));
        setDraftSaveState((current) => { const next = { ...current }; delete next[id]; return next; });
      }
    } catch (error) {
      setDraftSaveState((current) => ({ ...current, [id]: "error" }));
      notifyError(error);
    } finally {
      draftInFlight.current[id] = false;
      if (draftPending.current[id] && draftPending.current[id] !== patch) void flushDraft(id);
    }
  }, []);

  const draftRows = useMemo<DraftGridRow[]>(() => drafts.map((draft) => {
    const data = { ...draft.data, ...draftPending.current[draft.id] };
    return {
      id: draft.id, rowType: "draft",
      sku: data.sku ?? "", barcode: data.barcode ?? "", name: data.name ?? "",
      description: data.description ?? "", categoryId: data.categoryId ?? "",
      unitId: data.unitId ?? "", costPrice: data.costPrice ?? "",
      sellingPrice: data.sellingPrice ?? "", quantity: data.quantity ?? null,
      category: categories.find((item) => item.id === data.categoryId) ?? { id: "", name: "" },
      unit: units.find((item) => item.id === data.unitId) ?? { id: "", name: "", symbol: null },
    };
  }), [drafts, categories, units]);

  function handleProductCellChanged(event: CellValueChangedEvent<ProductGridRow>) {
    const field = event.colDef.field as keyof ProductInput | undefined;
    if (!field || !event.data || event.newValue === event.oldValue) return;
    const row = event.data;
    const value = field === "quantity"
      ? (event.newValue === "" || event.newValue === null ? null : Number(event.newValue))
      : String(event.newValue ?? "");
    if (row.rowType === "draft") {
      const current = drafts.find((draft) => draft.id === row.id);
      if (!current) return;
      const next = { ...current.data, ...draftPending.current[row.id], [field]: value } as ProductDraftInput;
      draftPending.current[row.id] = next;
      setDrafts((all) => all.map((draft) => draft.id === row.id ? { ...draft, data: next } : draft));
      setDraftSaveState((all) => ({ ...all, [row.id]: "saving" }));
      if (draftTimers.current[row.id]) window.clearTimeout(draftTimers.current[row.id]);
      draftTimers.current[row.id] = window.setTimeout(() => {
        delete draftTimers.current[row.id];
        void flushDraft(row.id);
      }, 500);
      return;
    }

    const productId = row.id;
    productDrafts.current[productId] = { ...productDrafts.current[productId], [field]: value } as Partial<ProductInput>;
    setProducts((current) => current.map((product) => {
      if (product.id !== productId) return product;
      if (field === "categoryId") {
        const category = categories.find((item) => item.id === value);
        return { ...product, categoryId: String(value), category: category ?? product.category };
      }
      if (field === "unitId") {
        const unit = units.find((item) => item.id === value);
        return { ...product, unitId: String(value), unit: unit ?? product.unit };
      }
      return { ...product, [field]: value } as CatalogProduct;
    }));
    setProductSaveState((current) => ({ ...current, [productId]: "saving" }));
    if (productSaveTimers.current[productId]) window.clearTimeout(productSaveTimers.current[productId]);
    productSaveTimers.current[productId] = window.setTimeout(() => {
      delete productSaveTimers.current[productId];
      void flushProductDraft(productId);
    }, 500);
  }

  async function addProductDraft() {
    setCreatingDraft(true);
    try {
      const result = await createProductDraft();
      setDrafts((current) => [result.draft, ...current]);
      setProductView("all");
      toast({ title: "Draft added", description: "Fill in the required fields directly in the Products table.", variant: "success" });
    } catch (error) { notifyError(error); }
    finally { setCreatingDraft(false); }
  }

  async function createProductFromDraft(id: string) {
    if (finalizingDraftIds.includes(id)) return;
    if (draftTimers.current[id]) {
      window.clearTimeout(draftTimers.current[id]);
      delete draftTimers.current[id];
    }
    // Wait for any debounced autosave already in progress before flushing the latest edits.
    while (draftInFlight.current[id]) {
      await new Promise((resolve) => window.setTimeout(resolve, 25));
    }
    if (draftPending.current[id]) {
      try {
        const snapshot = draftPending.current[id];
        const saved = await updateProductDraft(id, snapshot);
        if (draftPending.current[id] === snapshot) delete draftPending.current[id];
        setDrafts((current) => current.map((draft) => draft.id === id ? saved.draft : draft));
      } catch (error) { notifyError(error); return; }
    }
    setFinalizingDraftIds((current) => [...current, id]);
    try {
      const result = await finalizeProductDraft(id);
      setDrafts((current) => current.filter((draft) => draft.id !== id));
      delete draftPending.current[id];
      await loadProducts();
      toast({ title: "Product created", description: result.product.name + " has been added to your catalogue.", variant: "success" });
    } catch (error) { notifyError(error); }
    finally { setFinalizingDraftIds((current) => current.filter((draftId) => draftId !== id)); }
  }

  async function removeProductDraft(id: string) {
    if (!window.confirm("Delete this unfinished product draft? No active product will be affected.")) return;
    try {
      await deleteProductDraft(id);
      setDrafts((current) => current.filter((draft) => draft.id !== id));
      delete draftPending.current[id];
      if (draftTimers.current[id]) window.clearTimeout(draftTimers.current[id]);
      setDraftSaveState((current) => { const next = { ...current }; delete next[id]; return next; });
      toast({ title: "Draft deleted", variant: "success" });
    } catch (error) { notifyError(error); }
  }

  const productColumnDefs = useMemo<ColDef<ProductGridRow>[]>(() => {
    const lookupFormatter = (items: { id: string; name: string }[]) =>
      (params: { value: string }) => items.find((item) => item.id === params.value)?.name ?? "";
    const invalid = (field: keyof ProductInput) => ({
      "draft-cell-invalid": (params: { data?: ProductGridRow; value: unknown }) =>
        params.data?.rowType === "draft" && fieldIsInvalid(field, params.value),
    });
    return [
      { headerName: "#", width: 64, minWidth: 64, maxWidth: 64, sortable: false, pinned: "left",
        cellRenderer: (params: ICellRendererParams<ProductGridRow>) => {
          if (!params.data) return null;
          if (params.data.rowType === "draft" && draftIsInvalid(params.data, categories, units)) {
            return <span title="This draft has missing or invalid required fields" aria-label="Draft has errors" className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-red-600 text-[10px] font-bold leading-none text-red-600 dark:border-red-400 dark:text-red-400">!</span>;
          }
          return <span className="text-xs text-neutral-500">{params.node.rowIndex === null ? "" : params.node.rowIndex + 1}</span>;
        } },
      { headerName: "Status", width: 112, minWidth: 112, sortable: false,
        cellRenderer: (params: ICellRendererParams<ProductGridRow>) => {
          if (!params.data) return null;
          if (params.data.rowType === "product") return <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Active</span>;
          const state = draftSaveState[params.data.id];
          return <span className="text-xs font-medium text-amber-700 dark:text-amber-400">{state === "saving" ? "Draft · Saving" : state === "error" ? "Draft · Error" : "Draft"}</span>;
        } },
      { field: "sku", headerName: "SKU *", minWidth: 120, width: 135, editable: true, valueFormatter: (params) => params.value || (params.data?.rowType === "draft" ? "Required" : ""), cellClassRules: invalid("sku") },
      { field: "name", headerName: "Product *", minWidth: 170, flex: 1, editable: true, valueFormatter: (params) => params.value || (params.data?.rowType === "draft" ? "Required" : ""), cellClassRules: invalid("name") },
      { field: "barcode", headerName: "Barcode", minWidth: 130, editable: true, valueFormatter: (params) => params.value ?? "" },
      { field: "categoryId", headerName: "Category *", minWidth: 145, editable: true,
        cellEditor: "agSelectCellEditor", cellEditorParams: { values: categories.map((item) => item.id) },
        valueFormatter: (params) => lookupFormatter(categories)(params) || (params.data?.rowType === "draft" ? "Select category" : ""), cellClassRules: invalid("categoryId") },
      { field: "unitId", headerName: "Unit *", minWidth: 120, editable: true,
        cellEditor: "agSelectCellEditor", cellEditorParams: { values: units.map((item) => item.id) },
        valueFormatter: (params) => lookupFormatter(units)(params) || (params.data?.rowType === "draft" ? "Select unit" : ""), cellClassRules: invalid("unitId") },
      { field: "quantity", headerName: "Stock *", minWidth: 105, width: 110, editable: true, cellDataType: "number", valueFormatter: (params) => params.value == null ? (params.data?.rowType === "draft" ? "Required" : "") : String(params.value), cellClassRules: invalid("quantity") },
      { field: "costPrice", headerName: "Cost price *", minWidth: 125, editable: true, valueFormatter: (params) => params.value || (params.data?.rowType === "draft" ? "Required" : ""), cellClassRules: invalid("costPrice") },
      { field: "sellingPrice", headerName: "Selling price *", minWidth: 135, editable: true, valueFormatter: (params) => params.value || (params.data?.rowType === "draft" ? "Required" : ""), cellClassRules: invalid("sellingPrice") },
      { field: "description", headerName: "Description", minWidth: 180, editable: true, valueFormatter: (params) => params.value ?? "" },
      { headerName: "Save status", minWidth: 125, width: 130, editable: false,
        cellRenderer: (params: ICellRendererParams<ProductGridRow>) => {
          if (!params.data) return null;
          if (params.data.rowType === "draft") {
            const state = draftSaveState[params.data.id];
            return <span className="text-xs text-neutral-500">{state === "saving" ? "Saving…" : state === "error" ? "Save failed" : "Draft saved"}</span>;
          }
          const state = productSaveState[params.data.id];
          if (state === "saving") return <span className="text-xs text-neutral-500">Saving…</span>;
          if (state === "error") return <span className="text-xs font-medium text-red-600 dark:text-red-400">Save failed · edit to retry</span>;
          return <span className="text-xs text-emerald-700 dark:text-emerald-400">Saved</span>;
        } },
      { headerName: "Actions", minWidth: 155, width: 165, editable: false, sortable: false,
        cellRenderer: (params: ICellRendererParams<ProductGridRow>) => {
          if (params.data?.rowType !== "draft") return null;
          const id = params.data.id;
          const busy = finalizingDraftIds.includes(id);
          return <div className="flex h-full items-center gap-1">
            <button type="button" disabled={busy} onClick={() => void createProductFromDraft(id)} className="rounded-md bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">{busy ? "Creating…" : "Create"}</button>
            <button type="button" disabled={busy} onClick={() => void removeProductDraft(id)} className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800">Delete</button>
          </div>;
        } },
    ];
  }, [categories, units, productSaveState, draftSaveState, finalizingDraftIds]);

  async function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      if (editingCatalog?.kind === "category") await updateCategory(editingCatalog.id, categoryName);
      else await createCategory(categoryName);
      setCategoryName(""); setEditingCatalog(null); setShowCategoryDialog(false); await loadLookups();
      toast({ title: "Category saved", variant: "success" });
    } catch (error) { notifyError(error); }
    finally { setSaving(false); }
  }

  async function submitUnit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      if (editingCatalog?.kind === "unit") await updateUnit(editingCatalog.id, unitName, unitSymbol);
      else await createUnit(unitName, unitSymbol);
      setUnitName(""); setUnitSymbol(""); setEditingCatalog(null); setShowUnitDialog(false); await loadLookups();
      toast({ title: "Unit saved", variant: "success" });
    } catch (error) { notifyError(error); }
    finally { setSaving(false); }
  }

  function removeCatalog(kind: "category" | "unit", id: string) {
    setPendingDelete({ kind, id });
  }

  function removeSelectedProducts() {
    if (!selectedProductIds.length) return;
    setPendingDelete({ kind: "product", id: "", ids: selectedProductIds });
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      if (pendingDelete.kind === "product") {
        const ids = pendingDelete.ids ?? [pendingDelete.id];
        const results = await Promise.allSettled(ids.map((id) => deleteProduct(id)));
        const deletedCount = results.filter((result) => result.status === "fulfilled").length;
        const failedCount = results.length - deletedCount;
        setSelectedProductIds([]);
        await loadProducts();
        if (failedCount) {
          toast({ title: `${deletedCount} deleted, ${failedCount} failed`, description: "Some selected products could not be deleted.", variant: "error" });
        } else {
          toast({ title: deletedCount === 1 ? "Product deleted" : `${deletedCount} products deleted`, variant: "success" });
        }
      } else {
        if (pendingDelete.kind === "category") await deleteCategory(pendingDelete.id);
        else await deleteUnit(pendingDelete.id);
        await loadLookups();
        toast({ title: `${pendingDelete.kind === "category" ? "Category" : "Unit"} deleted`, variant: "success" });
      }
      setPendingDelete(null);
    } catch (error) { notifyError(error); }
    finally { setDeleting(false); }
  }

  const tabs: { id: Section; label: string }[] = [
    { id: "products", label: "Products" }, { id: "categories", label: "Categories" }, { id: "units", label: "Units" },
  ];

  return (
    <section>
      <div className="mb-5 flex flex-col justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-950 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-neutral-500">Business catalogue</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-950 dark:text-white">Products & settings</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-neutral-400">Manage your products, categories, and measurement units.</p>
        </div>
        {section === "products" && <span className="text-xs text-neutral-500">Manage active products and unfinished drafts</span>}
        {section === "categories" && <span className="text-xs text-neutral-500">Organize products into categories</span>}
        {section === "units" && <span className="text-xs text-neutral-500">Manage product measurement units</span>}
      </div>

      <div className="mb-4 flex w-full flex-wrap gap-1 rounded-lg border border-neutral-200 bg-neutral-100/80 p-1 dark:border-neutral-800 dark:bg-neutral-900 sm:w-fit">
        {tabs.map((tab) => <button key={tab.id} onClick={() => setSection(tab.id)} className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${section === tab.id ? "bg-white text-slate-950 shadow-sm dark:bg-neutral-700 dark:text-white" : "text-slate-500 hover:bg-white/70 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"}`}>{tab.label}</button>)}
      </div>


      {section === "products" && <>
        <div className="mb-4 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Input className="sm:max-w-sm" placeholder="Search by SKU, barcode, or product name..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <span>View</span>
                <select
                  value={productView}
                  onChange={(event) => setProductView(event.target.value as ProductView)}
                  className="h-9 min-w-32 rounded-md border border-neutral-200 bg-white px-3 text-sm font-medium text-neutral-900 outline-none transition focus:border-neutral-400 focus:ring-2 focus:ring-neutral-200 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:focus:border-neutral-500 dark:focus:ring-neutral-800"
                  aria-label="Filter products by status"
                >
                  <option value="all">All products</option>
                  <option value="active">Active only</option>
                  <option value="drafts">Drafts only</option>
                </select>
              </label>
              <Button size="sm" onClick={() => void addProductDraft()} disabled={creatingDraft}>
                {creatingDraft ? "Adding…" : "Add product draft"}
              </Button>
              {selectedProductIds.length > 0 && (
                <Button size="sm" variant="destructive" onClick={removeSelectedProducts}>
                  Delete selected ({selectedProductIds.length})
                </Button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-800 dark:bg-neutral-950">
              <span className="text-xs text-neutral-500 dark:text-neutral-400">Active products</span>
              <span className="text-sm font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">{total.toLocaleString()}</span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-800 dark:bg-neutral-950">
              <span className="text-xs text-neutral-500 dark:text-neutral-400">Drafts</span>
              <span className="text-sm font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">{drafts.length.toLocaleString()}</span>
            </div>
            {selectedProductIds.length > 0 && (
              <span className="text-xs text-neutral-500 dark:text-neutral-400" aria-live="polite">
                {selectedProductIds.length} active {selectedProductIds.length === 1 ? "product" : "products"} selected
              </span>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-14 text-center text-sm text-neutral-500">Loading products…</div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-950">
            <div className="inventory-grid inventory-grid-compact">
              <AgGridReact<ProductGridRow>
                theme={gridTheme}
                rowData={[
                  ...(productView !== "active" ? draftRows.filter((row) => {
                    const term = search.trim().toLowerCase();
                    return !term || [row.sku, row.barcode, row.name].some((value) => value.toLowerCase().includes(term));
                  }) : []),
                  ...(productView !== "drafts" ? products.map((product) => ({ ...product, rowType: "product" as const })) : []),
                ]}
                columnDefs={productColumnDefs}
                defaultColDef={{ resizable: true, sortable: true, suppressMovable: true, minWidth: 100, wrapHeaderText: true, autoHeaderHeight: true }}
                rowHeight={44}
                headerHeight={42}
                getRowId={(params) => params.data.id}
                singleClickEdit
                stopEditingWhenCellsLoseFocus
                onCellValueChanged={handleProductCellChanged}
                rowSelection={{ mode: "multiRow", checkboxes: true, headerCheckbox: true, enableClickSelection: false }}
                onSelectionChanged={(event) => setSelectedProductIds(event.api.getSelectedRows().filter((row) => row.rowType === "product").map((row) => row.id))}
                getRowClass={(params) => params.data?.rowType === "draft" ? "product-draft-row" : undefined}
                isRowSelectable={(params) => params.data?.rowType === "product"}
                alwaysShowHorizontalScroll
                suppressHorizontalScroll={false}
                overlayNoRowsTemplate={productView === "drafts" ? "No unfinished drafts. Select Add product draft to begin." : search ? "No matching products or drafts." : "Your catalogue is empty. Add a product draft to get started."}
              />
            </div>
            <div className="flex flex-col justify-between gap-3 border-t border-neutral-100 px-4 py-3 dark:border-neutral-800 sm:flex-row sm:items-center">
              <p className="text-xs text-neutral-500">
                {productView === "drafts"
                  ? `Showing ${draftRows.length} drafts`
                  : `Showing ${products.length} of ${total.toLocaleString()} products${productView === "all" && drafts.length ? ` + ${drafts.length} drafts` : ""} · Page ${page} of ${totalPages}`}
              </p>
              {productView !== "drafts" && <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</Button>
              </div>}
            </div>
          </div>
        )}
      </>}

      {section === "categories" && <div className="w-full">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Your categories</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Search and maintain the groups used by your products.</p>
          </div>
          <Input className="sm:max-w-xs" placeholder="Search categories…" value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} />
        </div>
        <div className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Product categories</h3><p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">Organize products into easy-to-manage groups.</p></div><div className="flex items-center gap-2"><Badge variant="muted">{categories.length} {categories.length === 1 ? "category" : "categories"}</Badge><Button size="sm" onClick={() => { setEditingCatalog(null); setCategoryName(""); setShowCategoryDialog(true); }}>Add category</Button></div></div><div className="divide-y divide-slate-100 dark:divide-neutral-800">{categories.filter((c) => c.name.toLowerCase().includes(catalogSearch.trim().toLowerCase())).map((c) => <div key={c.id} className="group flex w-full items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-neutral-800/80"><span className="text-sm font-medium text-slate-800 dark:text-neutral-100">{c.name}</span><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => { setEditingCatalog({ id: c.id, kind: "category", name: c.name, symbol: "" }); setCategoryName(c.name); setShowCategoryDialog(true); }}>Edit</Button><Button size="sm" variant="ghost" onClick={() => void removeCatalog("category", c.id)}>Delete</Button></div></div>)}{!categories.length && <div className="px-6 py-14 text-center"><p className="text-sm font-medium text-slate-800 dark:text-neutral-100">No categories yet</p><p className="mt-1 text-sm text-slate-500 dark:text-neutral-400">Add your first category to organize products.</p></div>}</div>
      </div></div>}

      {section === "units" && <div className="w-full">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Your measurement units</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Search and maintain the units used to track stock.</p>
          </div>
          <Input className="sm:max-w-xs" placeholder="Search units…" value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} />
        </div>
        <div className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Measurement units</h3><p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">Define how product quantities are measured.</p></div><div className="flex items-center gap-2"><Badge variant="muted">{units.length} {units.length === 1 ? "unit" : "units"}</Badge><Button size="sm" onClick={() => { setEditingCatalog(null); setUnitName(""); setUnitSymbol(""); setShowUnitDialog(true); }}>Add unit</Button></div></div><div className="divide-y divide-slate-100 dark:divide-neutral-800">{units.filter((u) => u.name.toLowerCase().includes(catalogSearch.trim().toLowerCase()) || (u.symbol ?? "").toLowerCase().includes(catalogSearch.trim().toLowerCase())).map((u) => <div key={u.id} className="group flex w-full items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-neutral-800/80"><div><span className="text-sm font-medium text-slate-800 dark:text-neutral-100">{u.name}</span>{u.symbol && <span className="ml-2 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-neutral-800 dark:text-neutral-300">{u.symbol}</span>}</div><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => { setEditingCatalog({ id: u.id, kind: "unit", name: u.name, symbol: u.symbol ?? "" }); setUnitName(u.name); setUnitSymbol(u.symbol ?? ""); setShowUnitDialog(true); }}>Edit</Button><Button size="sm" variant="ghost" onClick={() => void removeCatalog("unit", u.id)}>Delete</Button></div></div>)}{!units.length && <div className="px-6 py-14 text-center"><p className="text-sm font-medium text-slate-800 dark:text-neutral-100">No units yet</p><p className="mt-1 text-sm text-slate-500 dark:text-neutral-400">Add a measurement unit to define product quantities.</p></div>}</div>
      </div></div>}
      <Dialog open={showCategoryDialog} onOpenChange={setShowCategoryDialog} title={editingCatalog?.kind === "category" ? "Edit category" : "Add category"} description="A category name is required. Use a clear name to organize related products.">
        <form onSubmit={submitCategory} className="space-y-4">
          <label className="block text-sm font-medium text-slate-700">Category name <span className="text-red-600">*</span>
            <Input className="mt-1.5" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} placeholder="e.g. Electronics" required autoFocus />
          </label>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowCategoryDialog(false); setEditingCatalog(null); setCategoryName(""); }}>Cancel</Button>
            <Button type="submit" disabled={saving || !categoryName.trim()}>{saving ? "Saving..." : editingCatalog?.kind === "category" ? "Save changes" : "Create category"}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={showUnitDialog} onOpenChange={setShowUnitDialog} title={editingCatalog?.kind === "unit" ? "Edit unit" : "Add unit"} description="Enter the unit name. A symbol is optional.">
        <form onSubmit={submitUnit} className="space-y-4">
          <label className="block text-sm font-medium text-slate-700">Unit name <span className="text-red-600">*</span>
            <Input className="mt-1.5" value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="e.g. Kilogram" required autoFocus />
          </label>
          <label className="block text-sm font-medium text-slate-700">Symbol <span className="text-xs font-normal text-slate-400">(optional)</span>
            <Input className="mt-1.5" value={unitSymbol} onChange={(e) => setUnitSymbol(e.target.value)} placeholder="e.g. kg, pcs, L" />
          </label>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => { setShowUnitDialog(false); setEditingCatalog(null); setUnitName(""); setUnitSymbol(""); }}>Cancel</Button>
            <Button type="submit" disabled={saving || !unitName.trim()}>{saving ? "Saving..." : editingCatalog?.kind === "unit" ? "Save changes" : "Create unit"}</Button>
          </div>
        </form>
      </Dialog>
      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => { if (!open && !deleting) setPendingDelete(null); }}
        title={pendingDelete?.kind === "product" ? (pendingDelete.ids?.length ? `Delete ${pendingDelete.ids.length} selected products?` : "Delete this product?") : `Delete this ${pendingDelete?.kind ?? "item"}?`}
        description={
          pendingDelete?.kind === "product"
            ? pendingDelete.ids?.length
              ? `${pendingDelete.ids.length} selected products will be permanently removed from your catalogue. This action cannot be undone.`
              : "This product will be permanently removed from your catalogue. This action cannot be undone."
            : "This item may be referenced by existing products. If it is in use, the server may prevent deletion."
        }
        cancelText="Keep it"
        actionText="Delete"
        destructive
        busy={deleting}
        onAction={() => void confirmDelete()}
      />
    </section>
  );
}
