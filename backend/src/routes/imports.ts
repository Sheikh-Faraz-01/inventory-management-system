import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { Router } from "express";
import multer from "multer";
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

export default router;
