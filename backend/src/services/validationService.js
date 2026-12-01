import Inventory from "../models/Inventory.js";

// The requiredFields array defines which fields must be present in each record for it to be considered valid.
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

  // This Map will hold validation errors for each row, with the rowId as the key and an array of error objects as the value.
  const errorsByRow = new Map();

  // We create a Map to count how many times each SKU appears in the uploaded records.
  const skuCounts = new Map();

  records.forEach((record) => {
    if (record.action === "deleted") return;                    // Skip deleted records for SKU counting
    const sku = String(record.sku || "").trim().toLowerCase(); // Normalize SKU to lowercase for consistent counting
    if (sku) {
      skuCounts.set(sku, (skuCounts.get(sku) || 0) + 1);       // If the SKU is already in the Map, we increment its count; if not, we initialize it to 1.
    }
  });

  // We extract unique SKUs from the records that are not marked as deleted. This is done by filtering out deleted records, mapping to their SKUs, trimming whitespace, and using a Set to ensure uniqueness.
  const skus = [
    ...new Set(
      records
        .filter((record) => record.action !== "deleted")
        .map((record) => String(record.sku || "").trim())
        .filter(Boolean)
    ),
  ];

  // We query the database to find any existing inventory items that match the SKUs from the uploaded records. This helps us identify if any SKUs in the upload already exist in the inventory.
  const existingInventory = skus.length
    ? await Inventory.find({ sku: { $in: skus } })  // $in: skus finds documents whose SKU matches any value in the supplied array.
        .collation({ locale: "en", strength: 2 })   // Collation allows for case-insensitive matching of SKUs in the database query.
        .select("sku")                              // .select("sku") retrieves only the SKU field instead of the entire inventory document.
        .lean()                                     // .lean() returns plain JavaScript objects instead of Mongoose documents, which is more efficient for read-only operations.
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

    // If the record is marked as deleted, we skip further validation and just store any existing errors (if any) for that row.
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

    // SKU validation and normalization
    const sku = String(record.sku || "").trim().toLowerCase();

    // Check for duplicate SKUs in the uploaded records and existing inventory. If a duplicate is found, we add an error message to the errors array for that row.
    if (sku && skuCounts.get(sku) > 1) {
      errors.push({
        field: "sku",
        message: "Duplicate SKU found in uploaded CSV",
      });
    } else if (sku) {
      const existingItem = existingInventoryMap.get(sku);

      // If the SKU exists in the inventory and the originalInventoryId of the record does not match the existing item's ID, we add an error indicating that this SKU already exists in inventory.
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

    // Numeric validation, An array contains the two fields to validate.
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

    // Status validation, This ensures that the status is one of the two accepted values .includes() checks whether the value exists in the allowed array.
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
