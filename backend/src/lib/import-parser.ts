import { createReadStream } from "node:fs";
import { parse } from "csv-parse";
import ExcelJS from "exceljs";

export type ParsedImportRow = {
  rowNumber: number;
  data: Record<string, unknown>;
  sku: string | null;
  barcode: string | null;
  name: string | null;
};

function cellValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(cellValue);
  if (typeof value === "object") {
    const item = value as Record<string, unknown>;
    if (Array.isArray(item.richText)) {
      return item.richText.map((part) => (part as { text?: string }).text ?? "").join("");
    }
    if ("text" in item && typeof item.text === "string") return item.text;
    if ("result" in item) return cellValue(item.result);
    if ("hyperlink" in item && "text" in item) return String(item.text ?? item.hyperlink);
    return JSON.stringify(item);
  }
  return String(value);
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[\s_-]+/g, "").replace(/[^a-z0-9]/g, "");
}

function getField(data: Record<string, unknown>, aliases: string[]): string | null {
  const wanted = new Set(aliases);
  for (const [key, value] of Object.entries(data)) {
    if (wanted.has(normalizeHeader(key)) && value !== null && value !== undefined) {
      const text = String(value).trim();
      return text || null;
    }
  }
  return null;
}

function makeParsedRow(rowNumber: number, source: Record<string, unknown>): ParsedImportRow {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    const cleanKey = key.trim();
    if (cleanKey) data[cleanKey] = cellValue(value);
  }
  return {
    rowNumber,
    data,
    sku: getField(data, ["sku", "productsku", "itemsku", "code", "productcode"]),
    barcode: getField(data, ["barcode", "ean", "upc", "gtin"]),
    name: getField(data, ["name", "productname", "itemname", "title"]),
  };
}

export async function* readImportRows(filePath: string, extension: string): AsyncGenerator<ParsedImportRow> {
  if (extension === ".csv") {
    let rowNumber = 1;

    const parser = parse({
      columns: true,
      bom: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: false,
    });

    createReadStream(filePath).pipe(parser);

    for await (const record of parser) {
      rowNumber += 1;
      yield makeParsedRow(rowNumber, record as Record<string, unknown>);
    }

    return;
  }

  if (extension !== ".xlsx") {
    throw new Error("Unsupported file type. Upload a .csv or .xlsx file.");
  }

  const workbook = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
    worksheets: "emit",
    sharedStrings: "cache",
    hyperlinks: "ignore",
    styles: "ignore",
    entries: "ignore",
  });

  let foundHeader = false;
  let headers: string[] = [];
  for await (const worksheet of workbook) {
    for await (const row of worksheet) {
      const values = row.values as unknown[];
      if (!foundHeader) {
        headers = values.slice(1).map((value) => String(cellValue(value) ?? "").trim());
        if (!headers.some(Boolean)) throw new Error("The spreadsheet's first row must contain column headers.");
        foundHeader = true;
        continue;
      }

      const source: Record<string, unknown> = {};
      headers.forEach((header, index) => {
        if (header) source[header] = cellValue(values[index + 1]);
      });
      if (Object.values(source).every((value) => value === null || value === undefined || value === "")) continue;
      yield makeParsedRow(row.number, source);
    }
  }

  if (!foundHeader) throw new Error("The spreadsheet is empty or has no header row.");
}
