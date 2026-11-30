import mongoose from "mongoose";
import Inventory from "../models/Inventory.js";
import asyncHandler from "../utils/asyncHandler.js";

// GET /api/inventory
export const getInventory = asyncHandler(async (req, res) => {
  const inventory = await Inventory.find().sort({
    createdAt: -1,  // returns the newest records first.
  });

  res.status(200).json({
    success: true,
    count: inventory.length,
    data: inventory,
  });
});


// POST /api/inventory
export const createInventory = asyncHandler(async (req, res) => {
  const inventory = await Inventory.create(req.body);

  res.status(201).json({
    success: true,
    message: "Inventory record created successfully",
    data: inventory,
  });
});


export const updateInventory = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400);
    throw new Error("Invalid inventory ID.");
  }

  const allowedFields = [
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

  const updates = {};

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  const updatedItem = await Inventory.findByIdAndUpdate(
    id,
    { $set: updates },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!updatedItem) {
    res.status(404);
    throw new Error("Inventory item not found.");
  }

  res.status(200).json({
    success: true,
    message: "Inventory item updated successfully.",
    data: updatedItem,
  });
});