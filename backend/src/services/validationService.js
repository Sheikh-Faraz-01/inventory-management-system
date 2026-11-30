import Inventory from "../models/Inventory.js";

const requiredFields = [
  "sku",
  "productName",
  "category",
  "costPrice",
  "sellingPrice",
  "quantity",
  "warehouse",
  "status",
];

export const validateImportRecords = async (records) => {
  const errorsByRow = new Map();

  // Check for duplicate SKUs inside this import
  const skuCounts = new Map();

  records.forEach((record) => {
    if (record.action === "deleted") return;

    const sku = String(record.sku || "").trim().toLowerCase();

    if (sku) {
      skuCounts.set(sku, (skuCounts.get(sku) || 0) + 1);
    }
  });

  // Find matching inventory records
  const skus = [
    ...new Set(
      records
        .filter((record) => record.action !== "deleted")
        .map((record) => String(record.sku || "").trim())
        .filter(Boolean)
    ),
  ];

  const existingInventory = skus.length
    ? await Inventory.find({ sku: { $in: skus } })
        .collation({ locale: "en", strength: 2 })
        .select("sku")
        .lean()
    : [];

  // Map SKU to its existing inventory record
  const existingInventoryMap = new Map(
    existingInventory.map((item) => [
      item.sku.toLowerCase(),
      item,
    ])
  );

  // Validate each row
  records.forEach((record) => {
    const errors = [];

    if (record.action === "deleted") {
      errorsByRow.set(record.rowId, errors);
      return;
    }

    // Required fields
    requiredFields.forEach((field) => {
      if (!String(record[field] ?? "").trim()) {
        errors.push({
          field,
          message: `${field} is required`,
        });
      }
    });

    // SKU validation
    const sku = String(record.sku || "").trim().toLowerCase();

    if (sku && skuCounts.get(sku) > 1) {
      errors.push({
        field: "sku",
        message: "Duplicate SKU found in uploaded CSV",
      });
    } else if (sku) {
      const existingItem = existingInventoryMap.get(sku);

      if (
        existingItem &&
        String(record.originalInventoryId || "") !==
          String(existingItem._id)
      ) {
        errors.push({
          field: "sku",
          message: "This SKU already exists in inventory",
        });
      }
    }

    // Numeric validation
    ["costPrice", "sellingPrice"].forEach((field) => {
      const value = String(record[field] ?? "").trim();
      const number = Number(value);

      if (value && (!Number.isFinite(number) || number < 0)) {
        errors.push({
          field,
          message: `${field} must be a non-negative number`,
        });
      }
    });

    // Quantity validation
    const quantityValue = String(record.quantity ?? "").trim();
    const quantity = Number(quantityValue);

    if (
      quantityValue &&
      (!Number.isInteger(quantity) || quantity < 0)
    ) {
      errors.push({
        field: "quantity",
        message: "Quantity must be a non-negative whole number",
      });
    }

    // Status validation
    if (
      record.status &&
      !["Active", "Inactive"].includes(record.status)
    ) {
      errors.push({
        field: "status",
        message: "Status must be Active or Inactive",
      });
    }

    errorsByRow.set(record.rowId, errors);
  });

  return errorsByRow;
};
