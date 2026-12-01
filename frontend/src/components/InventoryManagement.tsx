import { useEffect, useMemo, useState } from "react";

import { getInventory, updateInventory } from "../services/api";

import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";

import { useToast } from "./ui/toaster";

interface InventoryItem {
  _id: string;
  sku: string;
  productName: string;
  category: string;
  brand: string;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  warehouse: string;
  supplier: string;
  status: "Active" | "Inactive";
  updatedAt: string;
}

const fields = [
  "SKU",
  "Product",
  "Category",
  "Cost price",
  "Selling price",
  "Quantity",
  "Warehouse",
  "Status",
  "Last updated",
];

export default function InventoryManagement() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [brandFilter, setBrandFilter] = useState("All");
  const [warehouseFilter, setWarehouseFilter] = useState("All");
  const [stockFilter, setStockFilter] = useState("All");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [sortBy, setSortBy] = useState("updatedAt");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Partial<InventoryItem>>({});
  const [saving, setSaving] = useState(false);

  const { toast } = useToast();

  const loadInventory = async () => {
    try {
      setLoading(true);

      const result = await getInventory();

      setItems(result.data);
      setError("");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to load inventory.";

      setError(message);

      toast({
        title: "Could not load inventory",
        description: message,
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInventory();
  }, []);

  const filteredItems = useMemo(() => {
    const result = items.filter((item) => {
      const matchesSearch = [
        item.sku,
        item.productName,
        item.category,
        item.brand,
        item.warehouse,
        item.supplier,
      ].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(search.toLowerCase())
      );

      const matchesStock =
        stockFilter === "All" ||
        (stockFilter === "Low"
          ? item.quantity < 10
          : item.quantity === 0);

      return (
        matchesSearch &&
        matchesStock &&
        (statusFilter === "All" || item.status === statusFilter) &&
        (categoryFilter === "All" || item.category === categoryFilter) &&
        (brandFilter === "All" || item.brand === brandFilter) &&
        (warehouseFilter === "All" || item.warehouse === warehouseFilter)
      );
    });

    return result.sort((a, b) => {
      const first = a[sortBy as keyof InventoryItem];
      const second = b[sortBy as keyof InventoryItem];

      const compared =
        typeof first === "number" && typeof second === "number"
          ? first - second
          : String(first ?? "").localeCompare(String(second ?? ""));

      return sortDirection === "asc" ? compared : -compared;
    });
  }, [
    items,
    search,
    statusFilter,
    categoryFilter,
    brandFilter,
    warehouseFilter,
    stockFilter,
    sortBy,
    sortDirection,
  ]);

  const startEditing = (item: InventoryItem) => {
    setEditingId(item._id);
    setEditValues({ ...item });
  };

  const handleSave = async () => {
    if (!editingId) return;

    try {
      setSaving(true);

      const result = await updateInventory(editingId, editValues);

      setItems((current) =>
        current.map((item) =>
          item._id === editingId ? result.data : item
        )
      );

      setEditingId(null);
      setEditValues({});

      toast({
        title: "Product updated",
        description: "Your inventory changes have been saved.",
        variant: "success",
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Update failed.";

      setError(message);

      toast({
        title: "Update failed",
        description: message,
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setEditValues({});
  };

  const handleFieldChange = (
    field: keyof InventoryItem,
    value: string
  ) =>
    setEditValues((current) => ({
      ...current,
      [field]: value,
    }));

  if (loading)
    return (
      <div className="flex min-h-56 items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <span className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
          Loading inventory…
        </div>
      </div>
    );

  return (
    <section>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
            Product catalogue
          </p>

          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-950">
            Saved inventory
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Search, filter, and update existing product records.
          </p>
        </div>

        <Badge variant="muted">
          {items.length.toLocaleString()} products
        </Badge>
      </div>

      <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <div className="relative">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <circle cx="10.8" cy="10.8" r="6.8" />
            <path d="m16 16 4 4" strokeLinecap="round" />
          </svg>

          <Input
            className="pl-9"
            placeholder="Search SKU, product, category, brand…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <select
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:ring-4 focus:ring-slate-100"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="All">All statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>

        <select
          aria-label="Filter category"
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
          value={categoryFilter}
          onChange={(event) => setCategoryFilter(event.target.value)}
        >
          <option value="All">All categories</option>
          {Array.from(new Set(items.map((item) => item.category)))
            .sort()
            .map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
        </select>

        <select
          aria-label="Filter brand"
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
          value={brandFilter}
          onChange={(event) => setBrandFilter(event.target.value)}
        >
          <option value="All">All brands</option>
          {Array.from(
            new Set(items.map((item) => item.brand).filter(Boolean))
          )
            .sort()
            .map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
        </select>

        <select
          aria-label="Filter warehouse"
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
          value={warehouseFilter}
          onChange={(event) => setWarehouseFilter(event.target.value)}
        >
          <option value="All">All warehouses</option>
          {Array.from(new Set(items.map((item) => item.warehouse)))
            .sort()
            .map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
        </select>

        <select
          aria-label="Filter stock quantity"
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
          value={stockFilter}
          onChange={(event) => setStockFilter(event.target.value)}
        >
          <option value="All">Any stock quantity</option>
          <option value="Low">Low stock (&lt; 10)</option>
          <option value="Out">Out of stock</option>
        </select>

        <select
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:ring-4 focus:ring-slate-100"
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value)}
        >
          <option value="updatedAt">Recently updated</option>
          <option value="productName">Product name</option>
          <option value="sku">SKU</option>
          <option value="quantity">Quantity</option>
          <option value="sellingPrice">Selling price</option>
        </select>

        <Button
          variant="outline"
          onClick={() =>
            setSortDirection((direction) =>
              direction === "asc" ? "desc" : "asc"
            )
          }
        >
          Sort: {sortDirection === "asc" ? "Ascending" : "Descending"}
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-262.5 border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                {fields.map((field) => (
                  <th
                    key={field}
                    className="border-b border-slate-200 px-4 py-3"
                  >
                    {field}
                  </th>
                ))}

                <th className="border-b border-slate-200 px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredItems.map((item) => {
                const isEditing = editingId === item._id;

                const cell = (field: keyof InventoryItem, type = "text") =>
                  isEditing ? (
                    <Input
                      className="h-8 min-w-24 px-2 text-xs"
                      type={type}
                      value={String(editValues[field] ?? "")}
                      onChange={(event) =>
                        handleFieldChange(field, event.target.value)
                      }
                    />
                  ) : null;

                return (
                  <tr
                    key={item._id}
                    className="transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {cell("sku") ?? item.sku}
                    </td>

                    <td className="px-4 py-3 font-medium text-slate-900">
                      {cell("productName") ?? item.productName}
                    </td>

                    <td className="px-4 py-3 text-slate-600">
                      {cell("category") ?? item.category}
                    </td>

                    <td className="px-4 py-3 tabular-nums text-slate-600">
                      {cell("costPrice", "number") ?? item.costPrice}
                    </td>

                    <td className="px-4 py-3 tabular-nums text-slate-600">
                      {cell("sellingPrice", "number") ?? item.sellingPrice}
                    </td>

                    <td className="px-4 py-3 tabular-nums text-slate-600">
                      {cell("quantity", "number") ?? item.quantity}
                    </td>

                    <td className="px-4 py-3 text-slate-600">
                      {cell("warehouse") ?? item.warehouse}
                    </td>

                    <td className="px-4 py-3">
                      {isEditing ? (
                        <select
                          className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                          value={editValues.status ?? "Active"}
                          onChange={(event) =>
                            handleFieldChange("status", event.target.value)
                          }
                        >
                          <option value="Active">Active</option>
                          <option value="Inactive">Inactive</option>
                        </select>
                      ) : (
                        <Badge
                          variant={
                            item.status === "Active" ? "success" : "muted"
                          }
                        >
                          {item.status}
                        </Badge>
                      )}
                    </td>

                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(item.updatedAt).toLocaleString()}
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        {isEditing ? (
                          <>
                            <Button
                              size="sm"
                              disabled={saving}
                              onClick={handleSave}
                            >
                              {saving ? "Saving…" : "Save"}
                            </Button>

                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={saving}
                              onClick={handleCancel}
                            >
                              Cancel
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => startEditing(item)}
                          >
                            Edit
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-14 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      No products found
                    </p>

                    <p className="mt-1 text-xs text-slate-400">
                      Try adjusting your search or filters.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-400">
        Showing {filteredItems.length.toLocaleString()} of{" "}
        {items.length.toLocaleString()} products
      </p>
    </section>
  );
}