// We use it to convert CSV data into JavaScript arrays. synchronous version of the parser. It processes the supplied data and returns the parsed result immediately
import { parse } from "csv-parse/sync";     

import { randomUUID } from "node:crypto"; // generates a unique identifier.


// This object maps CSV column names to the field names used in our application.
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

// This array defines which CSV columns must be present for the file to be accepted.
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

// We remove spaces, underscores and other special characters before matching against headerMap.
const normalizeHeader = (header) => {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
};


export const parseCSV = (fileBuffer) => {

  // parse() converts the uploaded CSV buffer into an array of rows. The rows variable contains an array of arrays.
  const rows = parse(fileBuffer, {
    bom: true,               // Handles a Byte Order Mark (BOM), which can appear at the beginning of CSV files exported by spreadsheet applications.
    skip_empty_lines: true,  // Ignores completely empty lines.
    trim: true,              // Removes surronding whitespaces from the CSV fields.
  });

  // Checking whether the CSV has enough rows, if not then creating an Error object and attach an additional property to it.
  if (rows.length < 2) {
    throw Object.assign(
      new Error("CSV must contain headers and at least one record"),
      { statusCode: 400 }
    );
  }

  // We normalize the headers from the first row of the CSV and map them to our application's field names using headerMap. If a header doesn't match, we set it to null.
  const headers = rows[0].map((header) => {
    const normalized = normalizeHeader(header);   // We normalize the header by converting it to lowercase and removing any non-alphanumeric characters. This helps in matching the header against our predefined headerMap. 
    return headerMap[normalized] || null;         // If the normalized header matches a key in headerMap, we use the corresponding value; otherwise, we set it to null.
  });

  // It filters the requiredHeaders array to find any headers that are not present in the normalized headers array and add them to the missingHeaders array.
  const missingHeaders = requiredHeaders.filter(
    (header) => !headers.includes(header)
  );

  // If there are any missing required headers, we throw an error with a message listing the missing headers and set the statusCode to 400 (Bad Request).
  if (missingHeaders.length > 0) {
    throw Object.assign(
      new Error(`Missing required columns: ${missingHeaders.join(", ")}`),
      { statusCode: 400 }
    );
  }

  // slice(1) returns everything starting from index 1, excluding the headers and .map() processes each remaining row and converts it into an object.
  const records = rows.slice(1).map((row) => {

    // Create individual record, Every staged row gets a unique rowId, which will help us identify and update individual spreadsheet rows later.
    const record = {
      rowId: randomUUID(),
      action: "new",
      validationErrors: [],
    };

    // For each header, we assign the corresponding value from the row to the record object. If a header is null (i.e., it didn't match any expected header), we skip it.
    headers.forEach((field, index) => {
      if (field) {
        record[field] = String(row[index] ?? "").trim();
      }
    });

    // After all rows are processed, records contains an array of these objects.
    return record;
  });


  // Checking whether the uploaded file contains duplicate SKUs.
  // We create a JavaScript Map to keep track of how many times each SKU appears. A Map stores key-value pairs.
  const skuCounts = new Map();

  records.forEach((record) => {
    if (!record.sku) return;

    const sku = record.sku.toLowerCase();
    
    skuCounts.set(sku, (skuCounts.get(sku) || 0) + 1);  // If the SKU is already in the Map, we increment its count; if not, we initialize it to 1.
  });

  // Mark records with duplicate SKUs by adding a validation error to their validationErrors array. This will help us identify and handle duplicates later in the process.
  records.forEach((record) => {
    if (record.sku && skuCounts.get(record.sku.toLowerCase()) > 1) {
      record.validationErrors.push({
        field: "sku",
        message: "Duplicate SKU found in uploaded CSV",
      });
    }
  });

  return {
    headers: headers.filter(Boolean), // Filter out any null headers, leaving only valid ones.
    records,
    totalRecords: records.length,
  };
};
