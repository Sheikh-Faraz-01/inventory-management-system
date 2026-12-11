import { extname } from "node:path";
import { Router } from "express";
import multer from "multer";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireTrustedOrigin } from "../middleware/auth.js";
import { readImportRows } from "../lib/import-parser.js";

const router = Router();

const upload = multer({
    storage: multer.memoryStorage(),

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

router.post("/", upload.single("file"), async (req, res, next) => {
    const file = req.file;
    if (!file) {
        res.status(400).json({
            success: false,
            message: "Choose a CSV or XLSX file to upload.",
        });
        return;
    }

    const tenantId = res.locals.auth.tenantId;
    const extension = extname(file.originalname).toLowerCase();
    let importId;

    try {
        const session = await prisma.importSession.create({
            data: {
                tenantId,
                fileName: file.originalname,
                status: "PROCESSING",
            },
        });

        importId = session.id;
        const batch = [];
        const batchSize = 500;
        let totalRows = 0;
        const categoryNames = new Map();
        const unitNames = new Map();

        for await (const row of readImportRows(file.buffer, extension)) {
            const categoryName = readValue(row.data, ["category", "categoryname", "productcategory"]);
            const unitName = readValue(row.data, ["unit", "unitname", "uom"]);
            if (categoryName) categoryNames.set(normalizeLookup(categoryName), categoryName);
            if (unitName) unitNames.set(normalizeLookup(unitName), unitName);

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

        if (batch.length) {
            await prisma.importRow.createMany({ data: batch });
        }

        const [existingCategories, existingUnits] = await Promise.all([
            prisma.category.findMany({ where: { tenantId }, select: { name: true } }),
            prisma.unit.findMany({ where: { tenantId }, select: { name: true } }),
        ]);
        const existingCategoryNames = new Set(existingCategories.map((item) => normalizeLookup(item.name)));
        const existingUnitNames = new Set(existingUnits.map((item) => normalizeLookup(item.name)));
        const missingCategories = [...categoryNames.entries()]
            .filter(([normalizedName]) => !existingCategoryNames.has(normalizedName))
            .map(([, name]) => name);
        const missingUnits = [...unitNames.entries()]
            .filter(([normalizedName]) => !existingUnitNames.has(normalizedName))
            .map(([, name]) => name);

        const completed = await prisma.importSession.update({
            where: { id: session.id },
            data: {
                totalRows,
                status: "READY_FOR_REVIEW",
            },
            select: {
                id: true,
                fileName: true,
                status: true,
                totalRows: true,
                validRows: true,
                invalidRows: true,
                duplicateRows: true,
                createdAt: true,
            },
        });

        res.status(201).json({
            success: true,
            message: "File uploaded and rows staged successfully.",
            import: completed,
            lookups: { missingCategories, missingUnits },
        });
    }
    catch (error) {
        if (importId) {
            await prisma.importRow
                .deleteMany({ where: { tenantId, importId } })
                .catch(() => undefined);
            await prisma.importSession
                .update({
                where: { id: importId },
                data: { status: "FAILED" },
            })
                .catch(() => undefined);
        }
        const message = error instanceof Error ? error.message : "";
        const isFileContentError =
            /file is empty|no header row|no data rows|first row must contain column headers|spreadsheet is empty|spreadsheet contains headers but no data rows/i.test(message);

        if (isFileContentError) {
            res.status(400).json({
                success: false,
                message,
            });
            return;
        }

        next(error);
    }
});

const headerKey = (value) => value.trim().toLowerCase().replace(/[\s_-]+/g, "").replace(/[^a-z0-9]/g, "");

function readValue(data, aliases) {
    const keys = new Set(aliases);
    for (const [key, value] of Object.entries(data)) {
        if (keys.has(headerKey(key)) && value !== null && value !== undefined)
            return String(value).trim();
    }
    return "";
}

function addError(errors, field, message) {
    errors[field] ??= [];
    errors[field].push(message);
}

function normalizeLookup(value) {
    return value.trim().toLocaleLowerCase();
}

router.get("/:id/missing-lookups", async (req, res, next) => {
    const tenantId = res.locals.auth.tenantId;
    const importId = req.params.id;

    try {
        const session = await prisma.importSession.findFirst({
            where: { id: importId, tenantId },
            select: { id: true, status: true },
        });

        if (!session) {
            res.status(404).json({ success: false, message: "Import session not found." });
            return;
        }

        if (["PROCESSING", "COMMITTING", "COMMITTED"].includes(session.status)) {
            res.status(409).json({ success: false, message: "This import cannot scan catalogue options in its current state." });
            return;
        }

        const categoryNames = new Map();
        const unitNames = new Map();
        let lastRowNumber = 0;

        while (true) {
            const rows = await prisma.importRow.findMany({
                where: { tenantId, importId, status: { not: "IMPORTED" }, rowNumber: { gt: lastRowNumber } },
                orderBy: { rowNumber: "asc" },
                take: 500,
                select: { rowNumber: true, data: true },
            });

            if (!rows.length) break;
            lastRowNumber = rows[rows.length - 1].rowNumber;

            for (const row of rows) {
                const categoryName = readValue(row.data, ["category", "categoryname", "productcategory"]);
                const unitName = readValue(row.data, ["unit", "unitname", "uom"]);
                if (categoryName) categoryNames.set(normalizeLookup(categoryName), categoryName);
                if (unitName) unitNames.set(normalizeLookup(unitName), unitName);
            }
        }

        const [existingCategories, existingUnits] = await Promise.all([
            prisma.category.findMany({ where: { tenantId }, select: { name: true } }),
            prisma.unit.findMany({ where: { tenantId }, select: { name: true } }),
        ]);
        const existingCategoryNames = new Set(existingCategories.map((item) => normalizeLookup(item.name)));
        const existingUnitNames = new Set(existingUnits.map((item) => normalizeLookup(item.name)));

        res.json({
            success: true,
            missingCategories: [...categoryNames.entries()]
                .filter(([normalizedName]) => !existingCategoryNames.has(normalizedName))
                .map(([, name]) => name),
            missingUnits: [...unitNames.entries()]
                .filter(([normalizedName]) => !existingUnitNames.has(normalizedName))
                .map(([, name]) => name),
        });
    } catch (error) {
        next(error);
    }
});

router.post("/:id/resolve-lookups", async (req, res, next) => {
    const tenantId = res.locals.auth.tenantId;
    const importId = req.params.id;

    if (req.body?.createMissing !== true) {
        res.status(400).json({ success: false, message: "Confirm creation of missing categories and units to continue." });
        return;
    }

    try {
        const session = await prisma.importSession.findFirst({
            where: { id: importId, tenantId },
            select: { id: true, status: true },
        });

        if (!session) {
            res.status(404).json({ success: false, message: "Import session not found." });
            return;
        }

        if (["PROCESSING", "COMMITTING", "COMMITTED"].includes(session.status)) {
            res.status(409).json({ success: false, message: "This import cannot create catalogue options in its current state." });
            return;
        }

        const categoryNames = new Map();
        const unitNames = new Map();
        let lastRowNumber = 0;

        while (true) {
            const rows = await prisma.importRow.findMany({
                where: { tenantId, importId, rowNumber: { gt: lastRowNumber } },
                orderBy: { rowNumber: "asc" },
                take: 500,
                select: { rowNumber: true, data: true },
            });

            if (!rows.length) break;
            lastRowNumber = rows[rows.length - 1].rowNumber;

            for (const row of rows) {
                const categoryName = readValue(row.data, ["category", "categoryname", "productcategory"]);
                const unitName = readValue(row.data, ["unit", "unitname", "uom"]);
                if (categoryName) categoryNames.set(normalizeLookup(categoryName), categoryName);
                if (unitName) unitNames.set(normalizeLookup(unitName), unitName);
            }
        }

        const created = await prisma.$transaction(async (tx) => {
            const [existingCategories, existingUnits] = await Promise.all([
                tx.category.findMany({ where: { tenantId }, select: { name: true } }),
                tx.unit.findMany({ where: { tenantId }, select: { name: true } }),
            ]);

            const existingCategoryNames = new Set(existingCategories.map((item) => normalizeLookup(item.name)));
            const existingUnitNames = new Set(existingUnits.map((item) => normalizeLookup(item.name)));
            const categoriesToCreate = [...categoryNames.entries()]
                .filter(([normalizedName]) => !existingCategoryNames.has(normalizedName))
                .map(([, name]) => ({ tenantId, name }));
            const unitsToCreate = [...unitNames.entries()]
                .filter(([normalizedName]) => !existingUnitNames.has(normalizedName))
                .map(([, name]) => ({ tenantId, name }));

            const [categoryResult, unitResult] = await Promise.all([
                categoriesToCreate.length
                    ? tx.category.createMany({ data: categoriesToCreate, skipDuplicates: true })
                    : Promise.resolve({ count: 0 }),
                unitsToCreate.length
                    ? tx.unit.createMany({ data: unitsToCreate, skipDuplicates: true })
                    : Promise.resolve({ count: 0 }),
            ]);

            return {
                categories: categoryResult.count,
                units: unitResult.count,
            };
        });

        res.json({
            success: true,
            message: "Missing categories and units have been created. You can now validate the import.",
            created,
        });
    } catch (error) {
        next(error);
    }
});

function validMoney(value) {
    return /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(value);
}


router.patch("/:id/rows/:rowId", async (req, res, next) => {
    const tenantId = res.locals.auth.tenantId;
    const importId = req.params.id;
    const rowId = req.params.rowId;

    try {
        const session = await prisma.importSession.findFirst({
            where: { id: importId, tenantId },
            select: { id: true, status: true },
        });

        if (!session) {
            res.status(404).json({ success: false, message: "Import session not found." });
            return;
        }

        if (["PROCESSING", "COMMITTING", "COMMITTED"].includes(session.status)) {
            res.status(409).json({ success: false, message: "Rows cannot be edited while this import is processing or after it has been committed." });
            return;
        }

        const data = req.body?.data;
        if (!data || typeof data !== "object" || Array.isArray(data)) {
            res.status(400).json({ success: false, message: "Provide the edited row data as an object." });
            return;
        }

        const entries = Object.entries(data);
        if (entries.length === 0 || entries.length > 100 || entries.some(([key, value]) =>
            !key.trim() ||
            (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean" && value !== null) ||
            (typeof value === "string" && value.length > 10000) ||
            (typeof value === "number" && !Number.isFinite(value))
        )) {
            res.status(400).json({ success: false, message: "The edited row contains unsupported or oversized values." });
            return;
        }

        const existingRow = await prisma.importRow.findFirst({
            where: { id: rowId, importId, tenantId },
            select: { id: true, status: true },
        });

        if (!existingRow) {
            res.status(404).json({ success: false, message: "Import row not found." });
            return;
        }

        if (existingRow.status === "IMPORTED") {
            res.status(409).json({ success: false, message: "An imported row cannot be edited." });
            return;
        }

        const updatedRow = await prisma.importRow.update({
            where: { id: existingRow.id },
            data: {
                data,
                sku: readValue(data, ["sku", "productsku", "itemsku", "code", "productcode"]) || null,
                name: readValue(data, ["name", "productname", "itemname", "title"]) || null,
                barcode: readValue(data, ["barcode", "ean", "upc", "gtin"]) || null,
                status: "PENDING",
                fieldErrors: Prisma.JsonNull,
            },
            select: {
                id: true,
                rowNumber: true,
                sku: true,
                barcode: true,
                name: true,
                data: true,
                fieldErrors: true,
                status: true,
            },
        });

        await prisma.importSession.update({
            where: { id: session.id },
            data: {
                status: "UPLOADED",
                validRows: 0,
                invalidRows: 0,
                duplicateRows: 0,
            },
        });

        res.json({
            success: true,
            message: "Row changes saved. Revalidate the import before proceeding.",
            row: updatedRow,
        });
    }
    catch (error) {
        next(error);
    }
});

router.post("/:id/validate", async (req, res, next) => {
    const tenantId = res.locals.auth.tenantId;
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
        if (["COMMITTING", "COMMITTED"].includes(session.status)) {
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

        const [categories, units, duplicateSkus] = await Promise.all([
            prisma.category.findMany({ where: { tenantId }, select: { id: true, name: true } }),
            prisma.unit.findMany({ where: { tenantId }, select: { id: true, name: true } }),
            prisma.$queryRaw `
                SELECT LOWER(BTRIM("sku")) AS value, COUNT(*)::bigint AS count
                FROM "ImportRow"
                WHERE "tenantId" = ${tenantId} AND "importId" = ${importId}
                AND "sku" IS NOT NULL AND BTRIM("sku") <> ''
                GROUP BY LOWER(BTRIM("sku")) HAVING COUNT(*) > 1
            `,
        ]);
        const categoryMap = new Map(categories.map((item) => [normalizeLookup(item.name), item.id]));
        const unitMap = new Map(units.map((item) => [normalizeLookup(item.name), item.id]));
        const duplicateSkuSet = new Set(duplicateSkus.map((item) => item.value));
        let validRows = 0;
        let invalidRows = 0;
        let duplicateRows = 0;
        let lastRowNumber = 0;
        while (true) {
            const rows = await prisma.importRow.findMany({
                where: { tenantId, importId, rowNumber: { gt: lastRowNumber }, status: { not: "IMPORTED" } },
                orderBy: { rowNumber: "asc" },
                take: 500,
                select: { id: true, data: true, sku: true, barcode: true, rowNumber: true },
            });
            if (!rows.length)
                break;
            
            lastRowNumber = rows[rows.length - 1].rowNumber;
            
            const candidateSkus = [...new Set(rows
                    .map((row) => row.sku?.trim().toLowerCase())
                    .filter((value) => Boolean(value)))];
            const existingSkus = candidateSkus.length
                ? await prisma.$queryRaw `
                        SELECT LOWER(BTRIM("sku")) AS sku
                        FROM "Product"
                        WHERE "tenantId" = ${tenantId}
                        AND LOWER(BTRIM("sku")) IN (${Prisma.join(candidateSkus)})
                    `
                : [];

            const existingSkuSet = new Set(existingSkus.map((item) => item.sku));
            const updates = rows.map((row) => {
                const data = row.data;
                const errors = {};
                const sku = readValue(data, ["sku", "productsku", "itemsku", "code", "productcode"]);
                const name = readValue(data, ["name", "productname", "itemname", "title"]);
                const barcode = readValue(data, ["barcode", "ean", "upc", "gtin"]);
                const category = readValue(data, ["category", "categoryname", "productcategory"]);
                const unit = readValue(data, ["unit", "unitname", "uom"]);
                const costPrice = readValue(data, ["costprice", "cost", "purchaseprice", "buyingprice"]);
                const sellingPrice = readValue(data, ["sellingprice", "saleprice", "retailprice", "price"]);
                const quantity = readValue(data, ["quantity", "qty", "stock", "openingstock"]);
                if (!sku)
                    addError(errors, "sku", "SKU is required.");
                if (!name)
                    addError(errors, "name", "Product name is required.");
                if (!category)
                    addError(errors, "category", "Category is required.");
                else if (!categoryMap.has(normalizeLookup(category)))
                    addError(errors, "category", `Category "${category}" does not exist in your business.`);
                if (!unit)
                    addError(errors, "unit", "Unit is required.");
                else if (!unitMap.has(normalizeLookup(unit)))
                    addError(errors, "unit", `Unit "${unit}" does not exist in your business.`);
                if (!costPrice)
                    addError(errors, "costPrice", "Cost price is required.");
                else if (!validMoney(costPrice))
                    addError(errors, "costPrice", "Enter a non-negative amount with up to 2 decimal places.");
                if (!sellingPrice)
                    addError(errors, "sellingPrice", "Selling price is required.");
                else if (!validMoney(sellingPrice))
                    addError(errors, "sellingPrice", "Enter a non-negative amount with up to 2 decimal places.");
                if (!quantity)
                    addError(errors, "quantity", "Quantity is required.");
                else if (!/^\d+$/.test(quantity) || !Number.isSafeInteger(Number(quantity)) || Number(quantity) > 2147483647) {
                    addError(errors, "quantity", "Quantity must be a non-negative whole number.");
                }
                
                const normalizedSku = sku.trim().toLowerCase();
                const duplicateSku = Boolean(sku) && (duplicateSkuSet.has(normalizedSku) || existingSkuSet.has(normalizedSku));

                if (duplicateSku)
                    addError(errors, "sku", "This SKU is duplicated in the file or already exists in your products.");
                
                const isDuplicate = duplicateSku;
                
                const status = isDuplicate ? "DUPLICATE" : Object.keys(errors).length ? "INVALID" : "VALID";
                if (status === "DUPLICATE") {
                    duplicateRows += 1;
                    // Duplicate rows can also have independent validation errors.
                    // Count those in invalidRows as well, while keeping DUPLICATE
                    // as the row's primary status for filtering and display.
                    if (Object.keys(errors).some((field) => field !== "sku"))
                        invalidRows += 1;
                } else if (status === "INVALID") {
                    invalidRows += 1;
                } else {
                    validRows += 1;
                }
                return prisma.importRow.update({
                    where: { id: row.id },
                    data: { status, fieldErrors: Object.keys(errors).length ? errors : Prisma.JsonNull },
                });
            });

            await prisma.$transaction(updates);
        }

        const updated = await prisma.importSession.update({
            where: { id: session.id },
            data: { status: "READY_FOR_REVIEW", validRows, invalidRows, duplicateRows, failedRows: 0 },
            select: { id: true, fileName: true, status: true, totalRows: true, validRows: true, invalidRows: true, duplicateRows: true, importedRows: true, failedRows: true },
        });
        
        res.json({ success: true, message: "Import rows validated.", import: updated });
    }
    catch (error) {
        await prisma.importSession.updateMany({
            where: { id: importId, tenantId, status: "PROCESSING" },
            data: { status: "FAILED" },
        }).catch(() => undefined);
        next(error);
    }
});


router.post("/:id/commit", async (req, res, next) => {
    const tenantId = res.locals.auth.tenantId;
    const importId = req.params.id;

    try {
        const session = await prisma.importSession.findFirst({
            where: { id: importId, tenantId },
            select: { id: true, status: true },
        });

        if (!session) {
            res.status(404).json({ success: false, message: "Import session not found." });
            return;
        }

        if (!["READY_FOR_REVIEW", "PARTIALLY_COMMITTED"].includes(session.status)) {
            res.status(409).json({
                success: false,
                message: "Validate this import before committing its valid rows.",
            });
            return;
        }

        const validCount = await prisma.importRow.count({
            where: { tenantId, importId, status: "VALID" },
        });

        if (validCount === 0) {
            res.status(409).json({
                success: false,
                message: "There are no valid, unimported rows to commit. Correct and revalidate the remaining rows first.",
            });
            return;
        }

        const claimed = await prisma.importSession.updateMany({
            where: {
                id: importId,
                tenantId,
                status: { in: ["READY_FOR_REVIEW", "PARTIALLY_COMMITTED"] },
            },
            data: { status: "COMMITTING" },
        });

        if (claimed.count !== 1) {
            res.status(409).json({
                success: false,
                message: "This import is already being processed. Refresh the import and try again.",
            });
            return;
        }

        const [categories, units] = await Promise.all([
            prisma.category.findMany({ where: { tenantId }, select: { id: true, name: true } }),
            prisma.unit.findMany({ where: { tenantId }, select: { id: true, name: true } }),
        ]);

        const categoryMap = new Map(categories.map((item) => [normalizeLookup(item.name), item.id]));
        const unitMap = new Map(units.map((item) => [normalizeLookup(item.name), item.id]));

        const productDataFor = (row) => {
            const data = row.data;
            const categoryName = readValue(data, ["category", "categoryname", "productcategory"]);
            const unitName = readValue(data, ["unit", "unitname", "uom"]);
            const categoryId = categoryMap.get(normalizeLookup(categoryName));
            const unitId = unitMap.get(normalizeLookup(unitName));

            if (!categoryId || !unitId) {
                throw new Error("The selected category or unit no longer exists. Update the row and revalidate it.");
            }

            return {
                tenantId,
                sku: readValue(data, ["sku", "productsku", "itemsku", "code", "productcode"]).trim(),
                name: readValue(data, ["name", "productname", "itemname", "title"]).trim(),
                barcode: readValue(data, ["barcode", "ean", "upc", "gtin"]) || null,
                brand: readValue(data, ["brand", "brandname"]) || null,
                description: readValue(data, ["description", "productdescription"]) || null,
                categoryId,
                unitId,
                costPrice: readValue(data, ["costprice", "cost", "purchaseprice", "buyingprice"]),
                sellingPrice: readValue(data, ["sellingprice", "saleprice", "retailprice", "price"]),
                quantity: Number(readValue(data, ["quantity", "qty", "stock", "openingstock"])),
            };
        };

        const failureMessage = (error) => {
            if (error?.code === "P2002") return "This SKU already exists in your product catalog.";
            if (error?.code === "P2003") return "The selected category or unit is no longer available.";
            if (error instanceof Error && error.message.startsWith("The selected category")) return error.message;
            return "This row could not be imported. Review its values and try again.";
        };

        let lastRowNumber = 0;
        let importedThisRun = 0;
        let failedThisRun = 0;
        const batchSize = 100;

        while (true) {
            const batch = await prisma.importRow.findMany({
                where: { tenantId, importId, status: "VALID", rowNumber: { gt: lastRowNumber } },
                orderBy: { rowNumber: "asc" },
                take: batchSize,
                select: { id: true, rowNumber: true, data: true },
            });

            if (batch.length === 0) break;
            lastRowNumber = batch[batch.length - 1].rowNumber;

            try {
                await prisma.$transaction(async (tx) => {
                    for (const row of batch) {
                        await tx.product.create({ data: productDataFor(row) });
                        await tx.importRow.update({
                            where: { id: row.id },
                            data: { status: "IMPORTED", importedAt: new Date(), fieldErrors: Prisma.JsonNull },
                        });
                    }
                }, { maxWait: 10000, timeout: 60000 });
                importedThisRun += batch.length;
            }
            catch {
                // A failing row rolls back its batch. Retry individually to isolate failures
                // while preserving successful rows as independent transactions.
                for (const row of batch) {
                    try {
                        await prisma.$transaction(async (tx) => {
                            await tx.product.create({ data: productDataFor(row) });
                            await tx.importRow.update({
                                where: { id: row.id },
                                data: { status: "IMPORTED", importedAt: new Date(), fieldErrors: Prisma.JsonNull },
                            });
                        });
                        importedThisRun += 1;
                    }
                    catch (error) {
                        failedThisRun += 1;
                        await prisma.importRow.update({
                            where: { id: row.id },
                            data: {
                                status: "FAILED",
                                fieldErrors: { commit: [failureMessage(error)] },
                            },
                        });
                    }
                }
            }
        }

        const [importedRows, failedRows, remainingValidRows, remainingRows] = await Promise.all([
            prisma.importRow.count({ where: { tenantId, importId, status: "IMPORTED" } }),
            prisma.importRow.count({ where: { tenantId, importId, status: "FAILED" } }),
            prisma.importRow.count({ where: { tenantId, importId, status: "VALID" } }),
            prisma.importRow.count({ where: { tenantId, importId, status: { not: "IMPORTED" } } }),
        ]);

        // Keep the session open while any rows remain unimported, including rows
        // that were invalid or duplicated during validation and still need correction.
        const finalStatus = remainingRows > 0 ? "PARTIALLY_COMMITTED" : "COMMITTED";

        const updated = await prisma.importSession.update({
            where: { id: importId },
            data: {
                status: finalStatus,
                importedRows,
                failedRows,
                validRows: remainingValidRows,
            },
            select: {
                id: true,
                fileName: true,
                status: true,
                totalRows: true,
                validRows: true,
                invalidRows: true,
                duplicateRows: true,
                importedRows: true,
                failedRows: true,
            },
        });

        res.json({
            success: true,
            message: failedRows > 0
                ? `Imported ${importedThisRun} row(s). ${failedThisRun} row(s) failed and can be corrected before retrying.`
                : `Successfully imported ${importedThisRun} row(s).`,
            import: updated,
            remainingValidRows,
        });
    }
    catch (error) {
        try {
            const [importedRows, failedRows] = await Promise.all([
                prisma.importRow.count({ where: { tenantId, importId, status: "IMPORTED" } }),
                prisma.importRow.count({ where: { tenantId, importId, status: "FAILED" } }),
            ]);
            await prisma.importSession.updateMany({
                where: { id: importId, tenantId, status: "COMMITTING" },
                data: {
                    status: importedRows > 0 ? "PARTIALLY_COMMITTED" : "FAILED",
                    importedRows,
                    failedRows,
                },
            });
        }
        catch {
            await prisma.importSession.updateMany({
                where: { id: importId, tenantId, status: "COMMITTING" },
                data: { status: "FAILED" },
            }).catch(() => undefined);
        }
        next(error);
    }
});


// Restore an existing import session after the user returns to the review screen.
router.get("/:id", async (req, res, next) => {
    try {
        const tenantId = res.locals.auth.tenantId;
        const session = await prisma.importSession.findFirst({
            where: { id: req.params.id, tenantId },
            select: {
                id: true,
                fileName: true,
                status: true,
                totalRows: true,
                validRows: true,
                invalidRows: true,
                duplicateRows: true,
                importedRows: true,
                failedRows: true,
                createdAt: true,
            },
        });

        if (!session) {
            res.status(404).json({ success: false, message: "Import session not found." });
            return;
        }

        res.json({ success: true, import: session });
    }
    catch (error) {
        next(error);
    }
});

// Discard an unfinished import. Imported products remain in the product catalogue.
router.delete("/:id", async (req, res, next) => {
    try {
        const tenantId = res.locals.auth.tenantId;
        const result = await prisma.importSession.deleteMany({
            where: {
                id: req.params.id,
                tenantId,
                status: { notIn: ["COMMITTING", "COMMITTED"] },
            },
        });

        if (result.count === 0) {
            const existing = await prisma.importSession.findFirst({
                where: { id: req.params.id, tenantId },
                select: { id: true, status: true },
            });

            if (!existing) {
                res.status(404).json({ success: false, message: "Import session not found." });
                return;
            }

            res.status(409).json({
                success: false,
                message: "This import cannot be discarded while it is committing or after it has been completed.",
            });
            return;
        }

        // ImportRow records are removed by the session's database cascade.
        res.json({ success: true, message: "The unfinished import was discarded." });
    }
    catch (error) {
        next(error);
    }
});

// This is used by the frontend to display a paginated list of rows for review and correction.
router.get("/:id/rows", async (req, res, next) => {
    try {
        const tenantId = res.locals.auth.tenantId;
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
        const where = {
            tenantId,
            importId,
            ...(status !== "ALL" ? { status: status } : {}),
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
    }
    catch (error) {
        next(error);
    }
});

export default router;
