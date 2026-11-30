import { useEffect, useMemo, useState } from "react";
import { getInventory, updateInventory } from "../services/api";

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

export default function InventoryManagement() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("updatedAt");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Partial<InventoryItem>>({});
  const [saving, setSaving] = useState(false);

  const loadInventory = async () => {
    try {
      setLoading(true);
      const result = await getInventory();
      setItems(result.data);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load inventory.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventory();
  }, []);

  const filteredItems = useMemo(() => {
    let result = items.filter((item) => {
      const searchMatch = [
        item.sku,
        item.productName,
        item.category,
        item.brand,
        item.warehouse,
      ].some((value) =>
        String(value ?? "").toLowerCase().includes(search.toLowerCase())
      );

      const statusMatch =
        statusFilter === "All" || item.status === statusFilter;

      return searchMatch && statusMatch;
    });

    result = [...result].sort((a, b) => {
      const first = a[sortBy as keyof InventoryItem];
      const second = b[sortBy as keyof InventoryItem];

      if (typeof first === "number" && typeof second === "number") {
        return first - second;
      }

      return String(first ?? "").localeCompare(String(second ?? ""));
    });

    return result;
  }, [items, search, statusFilter, sortBy]);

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
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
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
  ) => {
    setEditValues((current) => ({
      ...current,
      [field]: value,
    }));
  };

  if (loading) return <p>Loading inventory...</p>;

  return (
    <section className="inventory-management">
      <div className="inventory-heading">
        <div>
          <h2>Saved Inventory</h2>
          <p>Manage your existing inventory records.</p>
        </div>

        <span>{items.length} products</span>
      </div>

      <div className="inventory-filters">
        <input
          placeholder="Search SKU, product, category..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="All">All statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
        >
          <option value="updatedAt">Recently updated</option>
          <option value="productName">Product name</option>
          <option value="sku">SKU</option>
          <option value="quantity">Quantity</option>
          <option value="sellingPrice">Selling price</option>
        </select>
      </div>

      {error && <p className="inventory-error">{error}</p>}

      <div className="inventory-table-wrapper">
        <table className="inventory-table">
          <thead>
            <tr>
              <th>SKU</th>
              <th>Product</th>
              <th>Category</th>
              <th>Cost Price</th>
              <th>Selling Price</th>
              <th>Quantity</th>
              <th>Warehouse</th>
              <th>Status</th>
              <th>Last Updated</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {filteredItems.map((item) => {
              const isEditing = editingId === item._id;

              return (
                <tr key={item._id}>
                  <td>
                    {isEditing ? (
                      <input
                        value={editValues.sku ?? ""}
                        onChange={(e) => handleFieldChange("sku", e.target.value)}
                      />
                    ) : item.sku}
                  </td>

                  <td>
                    {isEditing ? (
                      <input
                        value={editValues.productName ?? ""}
                        onChange={(e) => handleFieldChange("productName", e.target.value)}
                      />
                    ) : item.productName}
                  </td>

                  <td>
                    {isEditing ? (
                      <input
                        value={editValues.category ?? ""}
                        onChange={(e) => handleFieldChange("category", e.target.value)}
                      />
                    ) : item.category}
                  </td>

                  <td>
                    {isEditing ? (
                      <input
                        type="number"
                        min="0"
                        value={editValues.costPrice ?? ""}
                        onChange={(e) => handleFieldChange("costPrice", e.target.value)}
                      />
                    ) : item.costPrice}
                  </td>

                  <td>
                    {isEditing ? (
                      <input
                        type="number"
                        min="0"
                        value={editValues.sellingPrice ?? ""}
                        onChange={(e) => handleFieldChange("sellingPrice", e.target.value)}
                      />
                    ) : item.sellingPrice}
                  </td>

                  <td>
                    {isEditing ? (
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={editValues.quantity ?? ""}
                        onChange={(e) => handleFieldChange("quantity", e.target.value)}
                      />
                    ) : item.quantity}
                  </td>

                  <td>
                    {isEditing ? (
                      <input
                        value={editValues.warehouse ?? ""}
                        onChange={(e) => handleFieldChange("warehouse", e.target.value)}
                      />
                    ) : item.warehouse}
                  </td>

                  <td>
                    {isEditing ? (
                      <select
                        value={editValues.status ?? "Active"}
                        onChange={(e) => handleFieldChange("status", e.target.value)}
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                      </select>
                    ) : item.status}
                  </td>

                  <td>
                    {new Date(item.updatedAt).toLocaleDateString()}
                  </td>

                  <td>
                    {isEditing ? (
                      <>
                        <button onClick={handleSave} disabled={saving}>
                          {saving ? "Saving..." : "Save"}
                        </button>
                        <button onClick={handleCancel} disabled={saving}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button onClick={() => startEditing(item)}>
                        Edit
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}

            {filteredItems.length === 0 && (
              <tr>
                <td colSpan={10}>No inventory records found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}