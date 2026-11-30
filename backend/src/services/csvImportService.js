// This service will:
// 1. Parse CSV content.
// 2. Read column headers.
// 3. Map different header formats to our standard field names.
// 4. Convert rows into staged records.
// 5. Identify basic import issues.



import { parse } from "csv-parse/sync";
import { randomUUID } from "node:crypto";

const headerMap = {
  sku: "sku",
  productname: "productName",
  category: "category",
  brand: "brand",
  costprice: "costPrice",
  sellingprice: "sellingPrice",
  quantity: "quantity",
  warehouse: "warehouse",
  supplier: "supplier",
  status: "status",
};

const requiredHeaders = [
  "sku",
  "productName",
  "category",
  "costPrice",
  "sellingPrice",
  "quantity",
  "warehouse",
  "status",
];

// We remove spaces, underscores and other special characters before matching headers.
const normalizeHeader = (header) => {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
};

export const parseCSV = (fileBuffer) => {

  // parse() converts the uploaded CSV buffer into an array of rows.
  const rows = parse(fileBuffer, {
    bom: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  });

  if (rows.length < 2) {
    throw Object.assign(
      new Error("CSV must contain headers and at least one record"),
      { statusCode: 400 }
    );
  }

  const headers = rows[0].map((header) => {
    const normalized = normalizeHeader(header);
    return headerMap[normalized] || null;
  });

  const missingHeaders = requiredHeaders.filter(
    (header) => !headers.includes(header)
  );

  if (missingHeaders.length > 0) {
    throw Object.assign(
      new Error(`Missing required columns: ${missingHeaders.join(", ")}`),
      { statusCode: 400 }
    );
  }

  
  const records = rows.slice(1).map((row) => {

    // Every staged row gets a unique rowId, which will help us identify and update individual spreadsheet rows later.
    const record = {
      rowId: randomUUID(),
      action: "new",
      validationErrors: [],
    };

    headers.forEach((field, index) => {
      if (field) {
        record[field] = String(row[index] ?? "").trim();
      }
    });

    return record;
  });

  const skuCounts = new Map();

  records.forEach((record) => {
    if (!record.sku) return;

    const sku = record.sku.toLowerCase();

    skuCounts.set(sku, (skuCounts.get(sku) || 0) + 1);
  });

  records.forEach((record) => {
    if (record.sku && skuCounts.get(record.sku.toLowerCase()) > 1) {
      record.validationErrors.push({
        field: "sku",
        message: "Duplicate SKU found in uploaded CSV",
      });
    }
  });

  return {
    headers: headers.filter(Boolean),
    records,
    totalRecords: records.length,
  };
};
