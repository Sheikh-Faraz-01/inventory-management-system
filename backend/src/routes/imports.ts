import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { Router } from "express";
import multer from "multer";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireTrustedOrigin } from "../middleware/auth.js";
import { readImportRows } from "../lib/import-parser.js";

const router = Router();
const uploadDirectory = join(tmpdir(), "inventory-import-uploads");
await mkdir(uploadDirectory, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadDirectory),
    filename: (_req, file, callback) => callback(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = extname(file.originalname).toLowerCase();
    if (extension !== ".csv" && extension !== ".xlsx") {
      callback(new Error("Only CSV and XLSX files are supported."));
      return;
    }
    callback(null, true);
  },
});

router.use(requireTrustedOrigin, requireAuth);

async function hashFile(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

router.post("/", upload.single("file"), async (req, res, next) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ success: false, message: "Choose a CSV or XLSX file to upload." });
    return;
  }

  const tenantId = res.locals.auth.tenantId as string;
  const extension = extname(file.originalname).toLowerCase();
  let importId: string | undefined;

  try {
    const fileHash = await hashFile(file.path);
    const existing = await prisma.importSession.findUnique({
      where: { tenantId_fileHash: { tenantId, fileHash } },
      select: { id: true, fileName: true, status: true, totalRows: true, validRows: true, invalidRows: true, duplicateRows: true, createdAt: true },
    });

    if (existing) {
      res.status(200).json({
        success: true,
        duplicateUpload: true,
        message: "This exact file has already been uploaded for this business.",
        import: existing,
      });
      return;
    }

    const session = await prisma.importSession.create({
      data: { tenantId, fileName: file.originalname, fileHash, status: "PROCESSING" },
    });
    importId = session.id;

    const batch: Array<{
      tenantId: string; importId: string; rowNumber: number; sku: string | null;
      barcode: string | null; name: string | null; status: "PENDING"; data: object;
    }> = [];
    const batchSize = 500;
    let totalRows = 0;

    for await (const row of readImportRows(file.path, extension)) {
      batch.push({
        tenantId,
        importId: session.id,
        rowNumber: row.rowNumber,
        sku: row.sku,
        barcode: row.barcode,
        name: row.name,
        status: "PENDING",
        data: row.data,
      });
      totalRows += 1;

      if (batch.length >= batchSize) {
        await prisma.importRow.createMany({ data: batch });
        batch.length = 0;
      }
    }

    if (batch.length) await prisma.importRow.createMany({ data: batch });

    const completed = await prisma.importSession.update({
      where: { id: session.id },
      data: { totalRows, status: "READY_FOR_REVIEW" },
      select: { id: true, fileName: true, status: true, totalRows: true, validRows: true, invalidRows: true, duplicateRows: true, createdAt: true },
    });

    res.status(201).json({
      success: true,
      duplicateUpload: false,
      message: "File uploaded and rows staged successfully. Validation is the next step.",
      import: completed,
    });
  } catch (error: any) {
    if (importId) {
      await prisma.importRow.deleteMany({ where: { tenantId, importId } }).catch(() => undefined);
      await prisma.importSession.update({
        where: { id: importId },
        data: { status: "FAILED" },
      }).catch(() => undefined);
    }

    if (error?.code === "P2002") {
      const duplicate = await prisma.importSession.findUnique({
        where: { tenantId_fileHash: { tenantId, fileHash: await hashFile(file.path) } },
        select: { id: true, fileName: true, status: true, totalRows: true, createdAt: true },
      });
      if (duplicate) {
        res.status(200).json({ success: true, duplicateUpload: true, message: "This exact file has already been uploaded.", import: duplicate });
        return;
      }
    }
    next(error);
  } finally {
    await unlink(file.path).catch(() => undefined);
  }
});


const headerKey = (value: string) => value.trim().toLowerCase().replace(/[\\s_-]+/g, "").replace(/[^a-z0-9]/g, "");

function readValue(data: Record<string, unknown>, aliases: string[]): string {
  const keys = new Set(aliases);
  for (const [key, value] of Object.entries(data)) {
    if (keys.has(headerKey(key)) && value !== null && value !== undefined) return String(value).trim();
  }
  return "";
}

function addError(errors: Record<string, string[]>, field: string, message: string) {
  errors[field] ??= [];
  errors[field].push(message);
}

function normalizeLookup(value: string) {
  return value.trim().toLocaleLowerCase();
}

function validMoney(value: string) {
  return /^(?:0|[1-9]\\d{0,9})(?:\\.\\d{1,2})?$/.test(value);
}

router.post("/:id/validate", async (req, res, next) => {
  const tenantId = res.locals.auth.tenantId as string;
  const importId = req.params.id;

  try {
    const session = await prisma.importSession.findFirst({
      where: { id: importId, tenantId },
      select: { id: true, status: true, totalRows: true },
    });

    if (!session) {
      res.status(404).json({ success: false, message: "Import session not found." });
      return;
    }
    if (["COMMITTING", "COMMITTED", "PARTIALLY_COMMITTED"].includes(session.status)) {
      res.status(409).json({ success: false, message: "This import can no longer be validated." });
      return;
    }
    if (session.status === "PROCESSING") {
      res.status(409).json({ success: false, message: "This import is already being processed." });
      return;
    }

    await prisma.importSession.update({
      where: { id: session.id },
      data: { status: "PROCESSING" },
    });

    const [categories, units, duplicateSkus, duplicateBarcodes] = await Promise.all([
      prisma.category.findMany({ where: { tenantId }, select: { id: true, name: true } }),
      prisma.unit.findMany({ where: { tenantId }, select: { id: true, name: true } }),
      prisma.$queryRaw<Array<{ value: string; count: bigint }>>`
        SELECT LOWER(BTRIM("sku")) AS value, COUNT(*)::bigint AS count
        FROM "ImportRow"
        WHERE "tenantId" = ${tenantId} AND "importId" = ${importId}
          AND "sku" IS NOT NULL AND BTRIM("sku") <> ''
        GROUP BY LOWER(BTRIM("sku")) HAVING COUNT(*) > 1
      `,
      prisma.$queryRaw<Array<{ value: string; count: bigint }>>`
        SELECT LOWER(BTRIM("barcode")) AS value, COUNT(*)::bigint AS count
        FROM "ImportRow"
        WHERE "tenantId" = ${tenantId} AND "importId" = ${importId}
          AND "barcode" IS NOT NULL AND BTRIM("barcode") <> ''
        GROUP BY LOWER(BTRIM("barcode")) HAVING COUNT(*) > 1
      `,
    ]);

    const categoryMap = new Map(categories.map((item) => [normalizeLookup(item.name), item.id]));
    const unitMap = new Map(units.map((item) => [normalizeLookup(item.name), item.id]));
    const duplicateSkuSet = new Set(duplicateSkus.map((item) => item.value));
    const duplicateBarcodeSet = new Set(duplicateBarcodes.map((item) => item.value));

    let validRows = 0;
    let invalidRows = 0;
    let duplicateRows = 0;
    let cursor: string | undefined;

    while (true) {
      const rows = await prisma.importRow.findMany({
        where: { tenantId, importId, status: { not: "IMPORTED" } },
        orderBy: { rowNumber: "asc" },
        take: 500,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true, data: true, sku: true, barcode: true, rowNumber: true },
      });
      if (!rows.length) break;
      cursor = rows[rows.length - 1].id;

      const skuConditions = rows
        .map((row) => row.sku?.trim())
        .filter((value): value is string => Boolean(value))
        .map((value) => ({ sku: { equals: value, mode: "insensitive" as const } }));
      const barcodeConditions = rows
        .map((row) => row.barcode?.trim())
        .filter((value): value is string => Boolean(value))
        .map((value) => ({ barcode: { equals: value, mode: "insensitive" as const } }));
      const existingProducts = skuConditions.length || barcodeConditions.length
        ? await prisma.product.findMany({
            where: { tenantId, OR: [...skuConditions, ...barcodeConditions] },
            select: { sku: true, barcode: true },
          })
        : [];
      const existingSkuSet = new Set(existingProducts.map((item) => item.sku.trim().toLowerCase()));
      const existingBarcodeSet = new Set(existingProducts.map((item) => item.barcode?.trim().toLowerCase()).filter(Boolean));

      const updates = rows.map((row) => {
        const data = row.data as Record<string, unknown>;
        const errors: Record<string, string[]> = {};
        const sku = readValue(data, ["sku", "productsku", "itemsku", "code", "productcode"]);
        const name = readValue(data, ["name", "productname", "itemname", "title"]);
        const barcode = readValue(data, ["barcode", "ean", "upc", "gtin"]);
        const category = readValue(data, ["category", "categoryname", "productcategory"]);
        const unit = readValue(data, ["unit", "unitname", "uom"]);
        const costPrice = readValue(data, ["costprice", "cost", "purchaseprice", "buyingprice"]);
        const sellingPrice = readValue(data, ["sellingprice", "saleprice", "retailprice", "price"]);
        const quantity = readValue(data, ["quantity", "qty", "stock", "openingstock"]);

        if (!sku) addError(errors, "sku", "SKU is required.");
        if (!name) addError(errors, "name", "Product name is required.");
        if (!category) addError(errors, "category", "Category is required.");
        else if (!categoryMap.has(normalizeLookup(category))) addError(errors, "category", `Category "${category}" does not exist in your business.`);
        if (!unit) addError(errors, "unit", "Unit is required.");
        else if (!unitMap.has(normalizeLookup(unit))) addError(errors, "unit", `Unit "${unit}" does not exist in your business.`);
        if (!costPrice) addError(errors, "costPrice", "Cost price is required.");
        else if (!validMoney(costPrice)) addError(errors, "costPrice", "Enter a non-negative amount with up to 2 decimal places.");
        if (!sellingPrice) addError(errors, "sellingPrice", "Selling price is required.");
        else if (!validMoney(sellingPrice)) addError(errors, "sellingPrice", "Enter a non-negative amount with up to 2 decimal places.");
        if (quantity && (!/^\\d+$/.test(quantity) || !Number.isSafeInteger(Number(quantity)))) {
          addError(errors, "quantity", "Quantity must be a non-negative whole number.");
        }

        const normalizedSku = sku.toLowerCase();
        const normalizedBarcode = barcode.toLowerCase();
        const duplicateSku = Boolean(sku) && (duplicateSkuSet.has(normalizedSku) || existingSkuSet.has(normalizedSku));
        const duplicateBarcode = Boolean(barcode) && (duplicateBarcodeSet.has(normalizedBarcode) || existingBarcodeSet.has(normalizedBarcode));
        if (duplicateSku) addError(errors, "sku", "This SKU is duplicated in the file or already exists in your products.");
        if (duplicateBarcode) addError(errors, "barcode", "This barcode is duplicated in the file or already exists in your products.");

        const isDuplicate = duplicateSku || duplicateBarcode;
        const status = isDuplicate ? "DUPLICATE" : Object.keys(errors).length ? "INVALID" : "VALID";
        if (status === "DUPLICATE") duplicateRows += 1;
        else if (status === "INVALID") invalidRows += 1;
        else validRows += 1;

        return prisma.importRow.update({
          where: { id: row.id },
          data: { status, fieldErrors: Object.keys(errors).length ? errors : Prisma.JsonNull },
        });
      });

      await prisma.$transaction(updates);
    }

    const updated = await prisma.importSession.update({
      where: { id: session.id },
      data: { status: "READY_FOR_REVIEW", validRows, invalidRows, duplicateRows },
      select: { id: true, fileName: true, status: true, totalRows: true, validRows: true, invalidRows: true, duplicateRows: true },
    });

    res.json({ success: true, message: "Import rows validated.", import: updated });
  } catch (error) {
    await prisma.importSession.updateMany({
      where: { id: importId, tenantId, status: "PROCESSING" },
      data: { status: "FAILED" },
    }).catch(() => undefined);
    next(error);
  }
});


router.get("/:id/rows", async (req, res, next) => {
  try {
    const tenantId = res.locals.auth.tenantId as string;
    const importId = req.params.id;
    const session = await prisma.importSession.findFirst({
      where: { id: importId, tenantId },
      select: { id: true },
    });
    if (!session) {
      res.status(404).json({ success: false, message: "Import session not found." });
      return;
    }

    const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(req.query.pageSize ?? "25"), 10) || 25));
    const status = typeof req.query.status === "string" ? req.query.status.toUpperCase() : "ALL";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const allowedStatuses = ["PENDING", "VALID", "INVALID", "DUPLICATE", "IMPORTED", "FAILED"];

    if (status !== "ALL" && !allowedStatuses.includes(status)) {
      res.status(400).json({ success: false, message: "Unsupported row status filter." });
      return;
    }

    const where: Prisma.ImportRowWhereInput = {
      tenantId,
      importId,
      ...(status !== "ALL" ? { status: status as any } : {}),
      ...(search ? {
        OR: [
          { sku: { contains: search, mode: "insensitive" } },
          { name: { contains: search, mode: "insensitive" } },
        ],
      } : {}),
    };

    const [rows, total] = await prisma.$transaction([
      prisma.importRow.findMany({
        where,
        orderBy: { rowNumber: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { id: true, rowNumber: true, sku: true, barcode: true, name: true, data: true, fieldErrors: true, status: true },
      }),
      prisma.importRow.count({ where }),
    ]);

    res.json({
      success: true,
      rows,
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
