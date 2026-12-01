import mongoose from "mongoose";

import ImportSession from "../models/ImportSession.js";
import Inventory from "../models/Inventory.js";

import { parseCSV } from "../services/csvImportService.js";
import { validateImportRecords } from "../services/validationService.js";

import asyncHandler from "../utils/asyncHandler.js";


// POST /api/imports
export const uploadCSV = asyncHandler(async (req, res) => {
  if (!req.file) {
    const error = new Error("Please upload a CSV file");
    error.statusCode = 400;
    throw error;
  }

  const { records, totalRecords, headers } = parseCSV(
    req.file.buffer
  );

  // Find existing inventory records using their SKUs
  const skus = records
    .map((record) => String(record.sku || "").trim())
    .filter(Boolean);

  const existingInventory = await Inventory.find({
    sku: { $in: skus },
  }).collation({ locale: "en", strength: 2 });

  const inventoryBySku = new Map(
    existingInventory.map((item) => [
      item.sku.toLowerCase(),
      item,
    ])
  );

  // Match imported records with existing inventory
  const matchedRecords = records.map((record) => {
    const existingItem = inventoryBySku.get(
      String(record.sku || "").trim().toLowerCase()
    );

    if (!existingItem) {
      return record;
    }

    const fields = [
      "sku",
      "productName",
      "category",
      "brand",
      "costPrice",
      "sellingPrice",
      "quantity",
      "warehouse",
      "supplier",
      "status",
    ];

    const isUnchanged = fields.every((field) => {
      const importedValue = String(record[field] ?? "").trim();
      const existingValue = String(existingItem[field] ?? "").trim();

      if (["costPrice", "sellingPrice", "quantity"].includes(field)) {
        return Number(importedValue) === Number(existingValue);
      }

      return importedValue.toLowerCase() === existingValue.toLowerCase();
    });

    return {
      ...record,
      originalInventoryId: existingItem._id,
      action: isUnchanged ? "unchanged" : "modified",
    };
  });

  // Create staging session
  const session = await ImportSession.create({
    fileName: req.file.originalname,
    status: "editing",
    totalRecords: matchedRecords.length,
    records: matchedRecords,
  });

  res.status(201).json({
    success: true,
    message: "CSV imported successfully",
    data: {
      importId: session._id,
      fileName: session.fileName,
      headers,
      totalRecords,
      records: session.records,
    },
  });
});


// Get one import session with all its staged records
export const getImportSession = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    const error = new Error("Invalid import session ID");
    error.statusCode = 400;
    throw error;
  }

  const session = await ImportSession.findById(id);

  if (!session) {
    const error = new Error("Import session not found");
    error.statusCode = 404;
    throw error;
  }

  res.status(200).json({
    success: true,
    data: session,
  });
});


// Update multiple staged records in one request
export const updateImportRecords = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { records } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    const error = new Error("Invalid import session ID");
    error.statusCode = 400;
    throw error;
  }

  if (!Array.isArray(records) || records.length === 0) {
    const error = new Error("Please provide records to update");
    error.statusCode = 400;
    throw error;
  }

  const session = await ImportSession.findById(id);

  if (!session) {
    const error = new Error("Import session not found");
    error.statusCode = 404;
    throw error;
  }


  if (!["editing", "validated"].includes(session.status)) {
    const error = new Error("This import session can no longer be edited");
    error.statusCode = 400;
    throw error;
  }

  const editableFields = [
    "sku",
    "productName",
    "category",
    "brand",
    "costPrice",
    "sellingPrice",
    "quantity",
    "warehouse",
    "supplier",
    "status",
  ];

  const updatedRowIds = new Set();

  for (const update of records) {
    if (!update.rowId) {
      const error = new Error("Every update must contain a rowId");
      error.statusCode = 400;
      throw error;
    }

    if (updatedRowIds.has(update.rowId)) {
      const error = new Error(`Duplicate rowId: ${update.rowId}`);
      error.statusCode = 400;
      throw error;
    }

    updatedRowIds.add(update.rowId);

    const { rowId, fields, action } = update;

    if (action && !["new", "deleted"].includes(action)) {
      const error = new Error("Invalid row action");
      error.statusCode = 400;
      throw error;
    }

    if (fields !== undefined) {
      if (
        typeof fields !== "object" ||
        fields === null ||
        Array.isArray(fields)
      ) {
        const error = new Error("Fields must be an object");
        error.statusCode = 400;
        throw error;
      }

      const hasInvalidField = Object.keys(fields).some(
        (field) => !editableFields.includes(field)
      );

      if (hasInvalidField) {
        const error = new Error("One or more fields cannot be edited");
        error.statusCode = 400;
        throw error;
      }
    }

    let stagedRecord = session.records.find(
      (record) => record.rowId === rowId
    );

    // Add a new row to the staging session
    if (!stagedRecord && action === "new") {
      stagedRecord = {
        rowId,
        ...Object.fromEntries(
          Object.entries(fields || {}).map(([field, value]) => [
            field,
            String(value ?? "").trim(),
          ])
        ),
        action: "new",
        validationErrors: [],
      };

      session.records.push(stagedRecord);
      continue;
    }

    if (!stagedRecord && action === "deleted") {
      // A row created and removed before its first save never reached the staging session.
      continue;
    }

    if (!stagedRecord) {
      const error = new Error(`Record not found: ${rowId}`);
      error.statusCode = 404;
      throw error;
    }

    // Mark a row as deleted without removing it permanently
    if (action === "deleted") {
      stagedRecord.action = "deleted";
      continue;
    }

    // Update existing staged row fields
    for (const [field, value] of Object.entries(fields || {})) {
      stagedRecord[field] = String(value ?? "").trim();
    }

    // After applying the field updates, add:
    if (
      stagedRecord.originalInventoryId &&
      stagedRecord.action !== "deleted" &&
      Object.keys(fields || {}).length > 0
    ) {
      stagedRecord.action = "modified";
    }

    // Clear validation errors for fields that were corrected.
    stagedRecord.validationErrors = stagedRecord.validationErrors.filter(
      (issue) => !Object.keys(fields || {}).includes(issue.field)
    );

  }

  
  // Any change requires the session to be validated again.
  session.status = "editing";

  await session.save();

  res.status(200).json({
    success: true,
    message: "Import records updated successfully",
    data: session.records,
  });
});


export const validateImportSession = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    const error = new Error("Invalid import session ID");
    error.statusCode = 400;
    throw error;
  }

  const session = await ImportSession.findById(id);

  if (!session) {
    const error = new Error("Import session not found");
    error.statusCode = 404;
    throw error;
  }

  if (session.status !== "editing") {
    const error = new Error("This import session cannot be validated");
    error.statusCode = 400;
    throw error;
  }

  const errorsByRow = await validateImportRecords(session.records);

  let invalidRecords = 0;

  session.records.forEach((record) => {
    record.validationErrors = errorsByRow.get(record.rowId) || [];

    if (record.validationErrors.length > 0) {
      invalidRecords++;
    }
  });

  const validRecords = session.records.length - invalidRecords;

  session.status = invalidRecords === 0 ? "validated" : "editing";

  await session.save();

  res.status(200).json({
    success: true,
    message:
      invalidRecords === 0
        ? "All records passed validation"
        : "Validation completed. Some records contain errors.",
    data: {
      importId: session._id,
      status: session.status,
      totalRecords: session.records.length,
      validRecords,
      invalidRecords,
      records: session.records,
    },
  });
});


export const getImportSummary = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400);
    throw new Error("Invalid import session ID.");
  }

  const session = await ImportSession.findById(id);

  if (!session) {
    res.status(404);
    throw new Error("Import session not found.");
  }

  const records = session.records;

  const summary = {
    totalRecords: records.length,
    newRecords: records.filter((r) => r.action === "new").length,
    modifiedRecords: records.filter((r) => r.action === "modified").length,
    deletedRecords: records.filter((r) => r.action === "deleted").length,
    unchangedRecords: records.filter((r) => r.action === "unchanged").length,
    invalidRecords: records.filter(
      (r) => r.action !== "deleted" && r.validationErrors.length > 0
    ).length,
  };

  res.status(200).json({
    success: true,
    status: session.status,
    canFinalize: session.status === "validated" && summary.invalidRecords === 0,
    summary,
  });
});


export const finalizeImport = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { confirm } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400);
    throw new Error("Invalid import session ID.");
  }

  if (confirm !== true) {
    res.status(400);
    throw new Error("Explicit confirmation is required.");
  }

  const session = await ImportSession.findById(id);

  if (!session) {
    res.status(404);
    throw new Error("Import session not found.");
  }

  if (session.status !== "validated") {
    res.status(400);
    throw new Error("Please validate the import before finalizing.");
  }

  const invalidRecords = session.records.filter(
    (record) =>
      record.action !== "deleted" && record.validationErrors.length > 0
  );

  if (invalidRecords.length > 0) {
    res.status(400);
    throw new Error("Cannot finalize an import containing invalid records.");
  }

  const operations = [];

  for (const record of session.records) {
    const inventoryData = {
      sku: record.sku.trim(),
      productName: record.productName.trim(),
      category: record.category.trim(),
      brand: record.brand.trim(),
      costPrice: Number(record.costPrice),
      sellingPrice: Number(record.sellingPrice),
      quantity: Number(record.quantity),
      warehouse: record.warehouse.trim(),
      supplier: record.supplier.trim(),
      status: record.status,
    };

    if (record.action === "new") {
      operations.push({
        insertOne: {
          document: inventoryData,
        },
      });
    }

    if (record.action === "modified") {
      if (!record.originalInventoryId) {
        res.status(400);
        throw new Error("Modified record is missing its original inventory ID.");
      }

      operations.push({
        updateOne: {
          filter: { _id: record.originalInventoryId },
          update: { $set: inventoryData },
        },
      });
    }

    if (record.action === "deleted" && record.originalInventoryId) {
      operations.push({
        deleteOne: {
          filter: { _id: record.originalInventoryId },
        },
      });
    }
  }

  if (operations.length > 0) {
    await Inventory.bulkWrite(operations);
  }

  session.status = "finalized";
  await session.save();

  res.status(200).json({
    success: true,
    message: "Import finalized successfully.",
    summary: {
      totalRecords: session.records.length,
      newRecords: session.records.filter((r) => r.action === "new").length,
      modifiedRecords: session.records.filter((r) => r.action === "modified").length,
      deletedRecords: session.records.filter((r) => r.action === "deleted").length,
      unchangedRecords: session.records.filter((r) => r.action === "unchanged").length,
    },
  });
});

// DELETE /api/imports/:id — discard an unfinalized staging session.
export const cancelImportSession = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400);
    throw new Error("Invalid import session ID.");
  }

  const session = await ImportSession.findById(id);

  if (!session) {
    res.status(404);
    throw new Error("Import session not found.");
  }

  if (session.status === "finalized") {
    res.status(400);
    throw new Error("A finalized import cannot be cancelled.");
  }

  await session.deleteOne();

  res.status(200).json({
    success: true,
    message: "Import session cancelled and staged data discarded.",
  });
});
