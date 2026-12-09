import { useCallback, useEffect, useState, type FormEvent } from "react";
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

type Section = "products" | "categories" | "units";
const emptyProduct: ProductInput = {
  sku: "", barcode: "", name: "", description: "", categoryId: "", unitId: "",
  costPrice: "", sellingPrice: "", quantity: 0,
};

export default function CatalogManagement() {
  const [section, setSection] = useState<Section>("products");
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [units, setUnits] = useState<CatalogUnit[]>([]);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [showCategoryDialog, setShowCategoryDialog] = useState(false);
  const [showUnitDialog, setShowUnitDialog] = useState(false);
  const [editingProduct, setEditingProduct] = useState<string | null>(null);
  const [productForm, setProductForm] = useState<ProductInput>(emptyProduct);
  const [categoryName, setCategoryName] = useState("");
  const [unitName, setUnitName] = useState("");
  const [unitSymbol, setUnitSymbol] = useState("");
  const [editingCatalog, setEditingCatalog] = useState<{ id: string; kind: "category" | "unit"; name: string; symbol: string } | null>(null);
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

  async function removeCatalog(kind: "category" | "unit", id: string) {
    if (!window.confirm(`Delete this ${kind}? It may be in use by products.`)) return;
    try {
      if (kind === "category") await deleteCategory(id);
      else await deleteUnit(id);
      await loadLookups();
      toast({ title: `${kind === "category" ? "Category" : "Unit"} deleted`, variant: "success" });
    } catch (error) { notifyError(error); }
  }

  async function removeProduct(id: string) {
    if (!window.confirm("Delete this product? This action cannot be undone.")) return;
    try {
      await deleteProduct(id);
      await loadProducts();
      toast({ title: "Product deleted", variant: "success" });
    } catch (error) { notifyError(error); }
  }

  const tabs: { id: Section; label: string }[] = [
    { id: "products", label: "Products" }, { id: "categories", label: "Categories" }, { id: "units", label: "Units" },
  ];

  return (
    <section>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">Business catalogue</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-950">Products & settings</h2>
          <p className="mt-1 text-sm text-slate-500">Manage your products, categories, and measurement units.</p>
        </div>
        {section === "products" && <Button onClick={startNewProduct}>Add product</Button>}
        {section === "categories" && <Button onClick={() => { setEditingCatalog(null); setCategoryName(""); setShowCategoryDialog(true); }}>Add category</Button>}
        {section === "units" && <Button onClick={() => { setEditingCatalog(null); setUnitName(""); setUnitSymbol(""); setShowUnitDialog(true); }}>Add unit</Button>}
      </div>

      <div className="mb-5 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 sm:w-fit">
        {tabs.map((tab) => <button key={tab.id} onClick={() => setSection(tab.id)} className={`rounded-lg px-4 py-2 text-sm font-medium transition ${section === tab.id ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{tab.label}</button>)}
      </div>

      {section === "products" && <>
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <Input className="sm:max-w-sm" placeholder="Search by SKU, barcode, or product name..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          <Badge variant="muted">{total.toLocaleString()} products</Badge>
        </div>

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

        {loading ? <div className="py-16 text-center text-sm text-slate-500">Loading catalogue...</div> : <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>{["SKU","Product","Category","Unit","Cost","Selling","Qty","Actions"].map((h) => <th key={h} className="border-b border-slate-200 px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {products.map((p) => <tr key={p.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.sku}</td><td className="px-4 py-3 font-medium text-slate-900">{p.name}<div className="text-xs font-normal text-slate-400">{p.barcode || "No barcode"}</div></td><td className="px-4 py-3 text-slate-600">{p.category.name}</td><td className="px-4 py-3 text-slate-600">{p.unit.name}</td><td className="px-4 py-3 tabular-nums">{p.costPrice}</td><td className="px-4 py-3 tabular-nums">{p.sellingPrice}</td><td className="px-4 py-3 tabular-nums">{p.quantity}</td><td className="px-4 py-3"><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => startEditProduct(p)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => void removeProduct(p.id)}>Delete</Button></div></td>
              </tr>)}
              {!products.length && <tr><td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">No products found. Add your first product to get started.</td></tr>}
            </tbody>
          </table></div>
          <div className="flex flex-col justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-center"><p className="text-xs text-slate-500">Page {page} of {totalPages} · {total.toLocaleString()} products</p><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button></div></div>
        </div>}
      </>}

      {section === "categories" && <div className="max-w-3xl">
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">{categories.map((c) => <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-3"><span className="text-sm font-medium text-slate-800">{c.name}</span><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => { setEditingCatalog({ id: c.id, kind: "category", name: c.name, symbol: "" }); setCategoryName(c.name); setShowCategoryDialog(true); }}>Edit</Button><Button size="sm" variant="ghost" onClick={() => void removeCatalog("category", c.id)}>Delete</Button></div></div>)}{!categories.length && <p className="p-8 text-center text-sm text-slate-500">No categories yet.</p>}</div>
      </div>}

      {section === "units" && <div className="max-w-3xl">
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">{units.map((u) => <div key={u.id} className="flex items-center justify-between gap-3 px-4 py-3"><div><span className="text-sm font-medium text-slate-800">{u.name}</span>{u.symbol && <span className="ml-2 text-xs text-slate-400">{u.symbol}</span>}</div><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => { setEditingCatalog({ id: u.id, kind: "unit", name: u.name, symbol: u.symbol ?? "" }); setUnitName(u.name); setUnitSymbol(u.symbol ?? ""); setShowUnitDialog(true); }}>Edit</Button><Button size="sm" variant="ghost" onClick={() => void removeCatalog("unit", u.id)}>Delete</Button></div></div>)}{!units.length && <p className="p-8 text-center text-sm text-slate-500">No units yet.</p>}</div>
      </div>}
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
    </section>
  );
}
