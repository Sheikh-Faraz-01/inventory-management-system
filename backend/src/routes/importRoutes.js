import express from "express";
import upload from "../middleware/uploadMiddleware.js";

import {
  uploadCSV,
  getImportSession,
  updateImportRecords,
  validateImportSession,
  getImportSummary,
  finalizeImport,
  cancelImportSession,
} from "../controllers/importController.js";

const router = express.Router();

// Here, upload.single("file") tells Multer to expect one uploaded file under the field name file.
router.post("/", upload.single("file"), uploadCSV);

router.get("/:id", getImportSession);
router.delete("/:id", cancelImportSession);

router.put("/:id/records", updateImportRecords);

router.post("/:id/validate", validateImportSession);

router.get("/:id/summary", getImportSummary);

router.post("/:id/finalize", finalizeImport);

export default router;