import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AgGridReact } from "ag-grid-react";
import { AllCommunityModule, ModuleRegistry, themeQuartz, type CellValueChangedEvent, type ColDef, type ICellRendererParams } from "ag-grid-community";
import {
  createCategory, createProduct, createUnit, deleteCategory, deleteProduct, deleteUnit,
  getCategories, getProducts, getUnits, updateCategory, updateProduct, updateUnit,
  type CatalogCategory, type CatalogProduct, type CatalogUnit, type ProductInput,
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
const emptyProduct: ProductInput = {
  sku: "", barcode: "", name: "", description: "", categoryId: "", unitId: "",
  costPrice: "", sellingPrice: "", quantity: 0,
};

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
  const [showProductForm, setShowProductForm] = useState(false);
  const [showCategoryDialog, setShowCategoryDialog] = useState(false);
  const [showUnitDialog, setShowUnitDialog] = useState(false);
  const [editingProduct, setEditingProduct] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<CatalogProduct | null>(null);
  const [productForm, setProductForm] = useState<ProductInput>(emptyProduct);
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

  const loadProducts = useCallback(async () => {
    const result = await getProducts({ page, pageSize: 10, search });
    setProducts(result.products);
    setTotal(result.pagination.total);
    setTotalPages(Math.max(1, result.pagination.totalPages));
  }, [page, search]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadLookups(), loadProducts()]);
    } catch (error) {
      notifyError(error);
    } finally {
      setLoading(false);
    }
  }, [loadLookups, loadProducts]);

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
      } else {
        const remaining = productDrafts.current[productId];
        if (remaining) {
          productDrafts.current[productId] = remaining;
          setProducts((current) => current.map((product) => product.id === productId ? { ...result.product, ...remaining,
            category: categories.find((item) => item.id === (remaining.categoryId ?? result.product.categoryId)) ?? result.product.category,
            unit: units.find((item) => item.id === (remaining.unitId ?? result.product.unitId)) ?? result.product.unit,
          } : product));
        }
      }
    } catch (error) {
      setProductSaveState((current) => ({ ...current, [productId]: "error" }));
      notifyError(error);
    } finally {
      productSaveInFlight.current[productId] = false;
      if (productDrafts.current[productId] && productDrafts.current[productId] !== patch) {
        void flushProductDraft(productId);
      }
    }
  }, [categories, units]);
  
  function handleProductCellChanged(event: CellValueChangedEvent<CatalogProduct>) {
    const field = event.colDef.field;
    if (!field || !event.data || event.newValue === event.oldValue) return;
    const productId = event.data.id;
    const value = field === "quantity" ? Number(event.newValue) : event.newValue;
    productDrafts.current[productId] = { ...productDrafts.current[productId], [field]: value };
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

  const productColumnDefs = useMemo<ColDef<CatalogProduct>[]>(() => {
    const lookupFormatter = (items: { id: string; name: string }[]) =>
      (params: { value: string }) => items.find((item) => item.id === params.value)?.name ?? "";
    return [
      { field: "sku", headerName: "SKU", minWidth: 120, width: 135, editable: true },
      { field: "name", headerName: "Product", minWidth: 170, flex: 1, editable: true },
      { field: "barcode", headerName: "Barcode", minWidth: 130, editable: true, valueFormatter: (params) => params.value ?? "" },
      { field: "categoryId", headerName: "Category", minWidth: 145, editable: true,
        cellEditor: "agSelectCellEditor", cellEditorParams: { values: categories.map((item) => item.id) },
        valueFormatter: lookupFormatter(categories) },
      { field: "unitId", headerName: "Unit", minWidth: 120, editable: true,
        cellEditor: "agSelectCellEditor", cellEditorParams: { values: units.map((item) => item.id) },
        valueFormatter: lookupFormatter(units) },
      { field: "quantity", headerName: "Stock", minWidth: 105, width: 110, editable: true, cellDataType: "number" },
      { field: "costPrice", headerName: "Cost price", minWidth: 125, editable: true },
      { field: "sellingPrice", headerName: "Selling price", minWidth: 135, editable: true },
      { field: "description", headerName: "Description", minWidth: 180, editable: true, valueFormatter: (params) => params.value ?? "" },
      { headerName: "Save status", minWidth: 125, width: 130, editable: false,
        cellRenderer: (params: ICellRendererParams<CatalogProduct>) => {
          const state = params.data ? productSaveState[params.data.id] : undefined;
          if (state === "saving") return <span className="text-xs text-neutral-500">Saving…</span>;
          if (state === "error") return <span className="text-xs font-medium text-red-600 dark:text-red-400">Save failed · edit to retry</span>;
          return <span className="text-xs text-emerald-700 dark:text-emerald-400">Saved</span>;
        } },
    ];
  }, [categories, units, productSaveState]);

  const startNewProduct = () => {
    setEditingProduct(null);
    setProductForm({ ...emptyProduct, categoryId: categories[0]?.id ?? "", unitId: units[0]?.id ?? "" });
    setShowProductForm(true);
  };

  const startEditProduct = (product: CatalogProduct) => {
    setEditingProduct(product.id);
    setProductForm({
      sku: product.sku, barcode: product.barcode ?? "", name: product.name,
      description: product.description ?? "", categoryId: product.categoryId, unitId: product.unitId,
      costPrice: product.costPrice, sellingPrice: product.sellingPrice, quantity: product.quantity,
    });
    setShowProductForm(true);
  };

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      if (editingProduct) await updateProduct(editingProduct, productForm);
      else await createProduct(productForm);
      setShowProductForm(false);
      setEditingProduct(null);
      setProductForm(emptyProduct);
      await loadProducts();
      toast({ title: editingProduct ? "Product updated" : "Product created", description: "Your catalogue has been saved.", variant: "success" });
    } catch (error) { notifyError(error); }
    finally { setSaving(false); }
  }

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

  function removeProduct(id: string) {
    setPendingDelete({ kind: "product", id });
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
        {section === "products" && <Button onClick={startNewProduct}>Add product</Button>}
        {section === "categories" && <Button onClick={() => { setEditingCatalog(null); setCategoryName(""); setShowCategoryDialog(true); }}>Add category</Button>}
        {section === "units" && <Button onClick={() => { setEditingCatalog(null); setUnitName(""); setUnitSymbol(""); setShowUnitDialog(true); }}>Add unit</Button>}
      </div>

      <div className="mb-4 flex w-full flex-wrap gap-1 rounded-lg border border-neutral-200 bg-neutral-100/80 p-1 dark:border-neutral-800 dark:bg-neutral-900 sm:w-fit">
        {tabs.map((tab) => <button key={tab.id} onClick={() => setSection(tab.id)} className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${section === tab.id ? "bg-white text-slate-950 shadow-sm dark:bg-neutral-700 dark:text-white" : "text-slate-500 hover:bg-white/70 hover:text-slate-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"}`}>{tab.label}</button>)}
      </div>

      {section === "products" && <>
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <Input className="sm:max-w-sm" placeholder="Search by SKU, barcode, or product name..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          <div className="flex items-center gap-2">
            {selectedProductIds.length > 0 && (
              <>
                <span className="text-xs text-neutral-500">{selectedProductIds.length} selected</span>
                <Button size="sm" variant="destructive" onClick={removeSelectedProducts}>Delete selected</Button>
              </>
            )}
            <Badge variant="muted">{total.toLocaleString()} products</Badge>
          </div>
        </div>

        <Dialog open={selectedProduct !== null} onOpenChange={(open) => { if (!open) setSelectedProduct(null); }} title="Product details" description="Complete product information, including fields kept out of the compact catalogue table.">
          {selectedProduct && (
            <div className="space-y-4">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900">
                <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">Product</p>
                <h3 className="mt-1 text-lg font-semibold text-neutral-950 dark:text-neutral-50">{selectedProduct.name}</h3>
                <p className="mt-1 font-mono text-xs text-neutral-500">{selectedProduct.sku}</p>
              </div>
              <dl className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Category", selectedProduct.category.name],
                  ["Unit", selectedProduct.unit.name + (selectedProduct.unit.symbol ? ` (${selectedProduct.unit.symbol})` : "")],
                  ["Stock quantity", String(selectedProduct.quantity)],
                  ["Cost price", selectedProduct.costPrice],
                  ["Selling price", selectedProduct.sellingPrice],
                  ["Barcode", selectedProduct.barcode || "Not provided"],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-neutral-200 px-3 py-2.5 dark:border-neutral-800">
                    <dt className="text-xs text-neutral-500">{label}</dt>
                    <dd className="mt-1 text-sm font-medium text-neutral-900 dark:text-neutral-100">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="rounded-lg border border-neutral-200 px-3 py-3 dark:border-neutral-800">
                <dt className="text-xs text-neutral-500">Description</dt>
                <dd className="mt-1 whitespace-pre-wrap text-sm text-neutral-800 dark:text-neutral-200">{selectedProduct.description?.trim() || "No description provided."}</dd>
              </div>
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setSelectedProduct(null)}>Close</Button>
              </div>
            </div>
          )}
        </Dialog>

        <Dialog open={showProductForm} onOpenChange={setShowProductForm} title={editingProduct ? "Edit product" : "Add a product"} description="Complete the required fields to add this product. Optional details can be added later.">
          <form onSubmit={submitProduct}>
          {categories.length === 0 || units.length === 0 ? <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Add at least one category and one unit before creating products.</p> : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-medium text-slate-600">SKU <span className="text-red-600">*</span><Input className="mt-1" value={productForm.sku} onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })} required /></label>
            <label className="text-xs font-medium text-slate-600">Product name <span className="text-red-600">*</span><Input className="mt-1" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} required /></label>
            <label className="text-xs font-medium text-slate-600">Barcode (optional)<Input className="mt-1" value={productForm.barcode ?? ""} onChange={(e) => setProductForm({ ...productForm, barcode: e.target.value })} /></label>
            <label className="text-xs font-medium text-slate-600">Category <span className="text-red-600">*</span><select className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" value={productForm.categoryId} onChange={(e) => setProductForm({ ...productForm, categoryId: e.target.value })} required><option value="">Select category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="text-xs font-medium text-slate-600">Unit <span className="text-red-600">*</span><select className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm" value={productForm.unitId} onChange={(e) => setProductForm({ ...productForm, unitId: e.target.value })} required><option value="">Select unit</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}{u.symbol ? ` (${u.symbol})` : ""}</option>)}</select></label>
            <label className="text-xs font-medium text-slate-600">Quantity <span className="text-red-600">*</span><Input className="mt-1" type="number" min="0" step="1" value={productForm.quantity} onChange={(e) => setProductForm({ ...productForm, quantity: Number(e.target.value) })} required /></label>
            <label className="text-xs font-medium text-slate-600">Cost price <span className="text-red-600">*</span><Input className="mt-1" type="number" min="0" step="0.01" value={productForm.costPrice} onChange={(e) => setProductForm({ ...productForm, costPrice: e.target.value })} required /></label>
            <label className="text-xs font-medium text-slate-600">Selling price <span className="text-red-600">*</span><Input className="mt-1" type="number" min="0" step="0.01" value={productForm.sellingPrice} onChange={(e) => setProductForm({ ...productForm, sellingPrice: e.target.value })} required /></label>
            <label className="text-xs font-medium text-slate-600 sm:col-span-2 lg:col-span-1">Description (optional)<Input className="mt-1" value={productForm.description ?? ""} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} /></label>
          </div>
          <div className="mt-4 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setShowProductForm(false)}>Cancel</Button><Button type="submit" disabled={saving || !categories.length || !units.length}>{saving ? "Saving..." : editingProduct ? "Save changes" : "Create product"}</Button></div>

          </form>
        </Dialog>

        {loading ? (
          <div className="py-14 text-center text-sm text-neutral-500">Loading products…</div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-950">
            <div className="inventory-grid inventory-grid-compact">
              <AgGridReact<CatalogProduct>
                theme={gridTheme}
                rowData={products}
                columnDefs={productColumnDefs}
                defaultColDef={{ resizable: true, sortable: true, suppressMovable: true, minWidth: 100, wrapHeaderText: true, autoHeaderHeight: true }}
                rowHeight={44}
                headerHeight={42}
                getRowId={(params) => params.data.id}
                singleClickEdit
                stopEditingWhenCellsLoseFocus
                onCellValueChanged={handleProductCellChanged}
                rowSelection={{ mode: "multiRow", checkboxes: true, headerCheckbox: true, enableClickSelection: false }}
                onSelectionChanged={(event) => setSelectedProductIds(event.api.getSelectedRows().map((product) => product.id))}
                alwaysShowHorizontalScroll
                suppressHorizontalScroll={false}
                overlayNoRowsTemplate={search ? "No matching products." : "Your catalogue is empty. Add your first product to get started."}
              />
            </div>
            <div className="flex flex-col justify-between gap-3 border-t border-neutral-100 px-4 py-3 dark:border-neutral-800 sm:flex-row sm:items-center">
              <p className="text-xs text-neutral-500">Showing {products.length} of {total.toLocaleString()} products · Page {page} of {totalPages}</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</Button>
              </div>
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
        <div className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"><div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Product categories</h3><p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">Organize products into easy-to-manage groups.</p></div><Badge variant="muted">{categories.length} {categories.length === 1 ? "category" : "categories"}</Badge></div><div className="divide-y divide-slate-100 dark:divide-neutral-800">{categories.filter((c) => c.name.toLowerCase().includes(catalogSearch.trim().toLowerCase())).map((c) => <div key={c.id} className="group flex w-full items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-neutral-800/80"><span className="text-sm font-medium text-slate-800 dark:text-neutral-100">{c.name}</span><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => { setEditingCatalog({ id: c.id, kind: "category", name: c.name, symbol: "" }); setCategoryName(c.name); setShowCategoryDialog(true); }}>Edit</Button><Button size="sm" variant="ghost" onClick={() => void removeCatalog("category", c.id)}>Delete</Button></div></div>)}{!categories.length && <div className="px-6 py-14 text-center"><p className="text-sm font-medium text-slate-800 dark:text-neutral-100">No categories yet</p><p className="mt-1 text-sm text-slate-500 dark:text-neutral-400">Add your first category to organize products.</p></div>}</div>
      </div></div>}

      {section === "units" && <div className="w-full">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Your measurement units</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Search and maintain the units used to track stock.</p>
          </div>
          <Input className="sm:max-w-xs" placeholder="Search units…" value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} />
        </div>
        <div className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"><div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Measurement units</h3><p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">Define how product quantities are measured.</p></div><Badge variant="muted">{units.length} {units.length === 1 ? "unit" : "units"}</Badge></div><div className="divide-y divide-slate-100 dark:divide-neutral-800">{units.filter((u) => u.name.toLowerCase().includes(catalogSearch.trim().toLowerCase()) || (u.symbol ?? "").toLowerCase().includes(catalogSearch.trim().toLowerCase())).map((u) => <div key={u.id} className="group flex w-full items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-neutral-800/80"><div><span className="text-sm font-medium text-slate-800 dark:text-neutral-100">{u.name}</span>{u.symbol && <span className="ml-2 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-neutral-800 dark:text-neutral-300">{u.symbol}</span>}</div><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => { setEditingCatalog({ id: u.id, kind: "unit", name: u.name, symbol: u.symbol ?? "" }); setUnitName(u.name); setUnitSymbol(u.symbol ?? ""); setShowUnitDialog(true); }}>Edit</Button><Button size="sm" variant="ghost" onClick={() => void removeCatalog("unit", u.id)}>Delete</Button></div></div>)}{!units.length && <div className="px-6 py-14 text-center"><p className="text-sm font-medium text-slate-800 dark:text-neutral-100">No units yet</p><p className="mt-1 text-sm text-slate-500 dark:text-neutral-400">Add a measurement unit to define product quantities.</p></div>}</div>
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
