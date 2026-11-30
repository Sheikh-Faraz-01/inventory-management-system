import express from "express";

import {
  getInventory,
  createInventory,
  updateInventory,
} from "../controllers/inventoryController.js";

const router = express.Router();

router.get("/", getInventory);
router.post("/", createInventory);
router.put("/:id", updateInventory);

export default router;