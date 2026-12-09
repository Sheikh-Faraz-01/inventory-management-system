import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { parse } from "csv-parse";
import ExcelJS from "exceljs";


// Converts different Excel cell value formats into simple, usable JavaScript values.
function cellValue(value) {
  if (value === null || value === undefined) {
    return null;
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map(cellValue);
  }

  if (typeof value === "object") {
    const item = value;

    // ExcelJS uses different object shapes for rich text, formulas, and links.
    if (Array.isArray(item.richText)) {
      return item.richText
        .map((part) => part.text ?? "")
        .join("");
    }

    if ("text" in item && typeof item.text === "string") {
      return item.text;
    }

    if ("result" in item) {
      return cellValue(item.result);
    }

    if ("hyperlink" in item && "text" in item) {
      return String(item.text ?? item.hyperlink);
    }

    return JSON.stringify(item);
  }

  return String(value);
}

// Treat common header variations (spaces, underscores, and punctuation)
// consistently so files from different sources can use familiar column names.
function normalizeHeader(header) {
  return header
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "")
    .replace(/[^a-z0-9]/g, "");
}

// Extracts a field value using possible column name aliases and returns a trimmed string or null.
function getField(data, aliases) {
  const wanted = new Set(aliases);

  for (const [key, value] of Object.entries(data)) {
    if (wanted.has(normalizeHeader(key)) && value !== null && value !== undefined) {
      const text = String(value).trim();
      return text || null;
    }
  }

  return null;
}

// Creates a normalized row object with the original row number, a data object, and common fields (sku, barcode, name) extracted from the data.
function makeParsedRow(rowNumber, source) {
  const data = {};

  for (const [key, value] of Object.entries(source)) {
    const cleanKey = key.trim();

    if (cleanKey) {
      data[cleanKey] = cellValue(value);
    }
  }

  return {
    rowNumber,
    data,
    sku: getField(data, ["sku", "productsku", "itemsku", "code", "productcode"]),
    barcode: getField(data, ["barcode", "ean", "upc", "gtin"]),
    name: getField(data, ["name", "productname", "itemname", "title"]),
  };
}

// Yield one normalized row at a time. This keeps large imports from requiring
// the entire CSV/XLSX workbook to be loaded into memory.
export async function* readImportRows(fileBuffer, extension) {

  // This is for a CSV file. It uses the csv-parse library to read the file in a streaming manner, yielding one row at a time. It also checks for the presence of headers and data rows, throwing errors if they are missing or invalid.
  if (extension === ".csv") {
    let rowNumber = 1;
    let dataRows = 0;
    let foundHeader = false;

    const parser = parse({
      columns: (headers) => {
        foundHeader = true;

        const normalizedHeaders = headers.map((header) =>
          String(header ?? "").trim()
        );

        if (!normalizedHeaders.some(Boolean)) {
          throw new Error(
            "The CSV file's first row must contain column headers."
          );
        }

        return normalizedHeaders;
      },
      bom: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: false,
    });

    const parsing = pipeline(Readable.from([fileBuffer]), parser);

    try {
      for await (const record of parser) {
        rowNumber += 1;
        dataRows += 1;

        yield makeParsedRow(rowNumber, record);
      }

      await parsing;
    } catch (error) {
      // Stop the stream as well as the parser when parsing or row consumption
      // fails, then rethrow the original error for the upload route to handle.
      parser.destroy();
      await parsing.catch(() => {});
      throw error;
    }

    if (!foundHeader) {
      throw new Error("The CSV file is empty or has no header row.");
    }

    if (dataRows === 0) {
      throw new Error("The CSV file contains headers but no data rows.");
    }

    return;
  }

  // This is for an XLSX file. It uses the ExcelJS library to read the file in a streaming manner, yielding one row at a time. It also checks for the presence of headers and data rows, throwing errors if they are missing or invalid.
  if (extension !== ".xlsx") {
    throw new Error("Unsupported file type. Upload a .csv or .xlsx file.");
  }

  const workbook = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([fileBuffer]), {
    worksheets: "emit",
    sharedStrings: "cache",
    hyperlinks: "ignore",
    styles: "ignore",
    entries: "ignore",
  });

  let foundHeader = false;
  let headers = [];
  let dataRows = 0;
  let processedFirstWorksheet = false;

  for await (const worksheet of workbook) {
    // The import format reads the first worksheet only.
    if (processedFirstWorksheet) {
      break;
    }

    processedFirstWorksheet = true;

    for await (const row of worksheet) {
      const values = row.values;

      if (!foundHeader) {
        headers = values
          .slice(1)
          .map((value) => String(cellValue(value) ?? "").trim());

        if (!headers.some(Boolean)) {
          throw new Error(
            "The spreadsheet's first row must contain column headers."
          );
        }

        foundHeader = true;
        continue;
      }

      const source = {};

      headers.forEach((header, index) => {
        if (header) {
          source[header] = cellValue(values[index + 1]);
        }
      });

      // Ignore completely blank spreadsheet rows without changing source row
      // numbering, so validation messages still point to the worksheet row.
      if (
        Object.values(source).every(
          (value) => value === null || value === undefined || value === ""
        )
      ) {
        continue;
      }

      dataRows += 1;
      yield makeParsedRow(row.number, source);
    }
  }

  if (!foundHeader) {
    throw new Error("The spreadsheet is empty or has no header row.");
  }

  if (dataRows === 0) {
    throw new Error("The spreadsheet contains headers but no data rows.");
  }
}
