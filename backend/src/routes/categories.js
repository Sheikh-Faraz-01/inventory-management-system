import { Router } from "express";

import { prisma } from "../lib/prisma.js";
import { requireAuth, requireTrustedOrigin } from "../middleware/auth.js";

const router = Router();

// Apply authentication before category handlers so every query has a tenant.
router.use(requireTrustedOrigin, requireAuth);

function tenantIdFrom(res) {
  return res.locals.auth.tenantId;
}

function normalizeName(value) {
  return typeof value === "string" ? value.trim() : "";
}

// Get all categories for the authenticated user's tenant, ordered by name.
router.get("/", async (_req, res, next) => {
  try {
    const categories = await prisma.category.findMany({
      where: { tenantId: tenantIdFrom(res) },
      orderBy: { name: "asc" },
    });

    res.json({ success: true, categories });
  } catch (error) {
    next(error);
  }
});

// Create a new category for the authenticated user's tenant. The name must be unique within the tenant.
router.post("/", async (req, res, next) => {
  try {
    const name = normalizeName(req.body?.name);

    if (!name) {
      res.status(400).json({
        success: false,
        message: "Category name is required.",
      });
      return;
    }

    const category = await prisma.category.create({
      data: { tenantId: tenantIdFrom(res), name },
    });

    res.status(201).json({ success: true, category });
  } catch (error) {
    if (error?.code === "P2002") {
      res.status(409).json({
        success: false,
        message: "A category with this name already exists.",
      });
      return;
    }

    next(error);
  }
});

// Update a category's name for the authenticated user's tenant. The name must be unique within the tenant.
router.patch("/:id", async (req, res, next) => {
  try {
    const name = normalizeName(req.body?.name);

    if (!name) {
      res.status(400).json({
        success: false,
        message: "Category name is required.",
      });
      return;
    }

    // Include tenantId in the update filter so an ID from another business
    // cannot be used to modify that business's category.
    const result = await prisma.category.updateMany({
      where: { id: req.params.id, tenantId: tenantIdFrom(res) },
      data: { name },
    });

    if (result.count === 0) {
      res.status(404).json({
        success: false,
        message: "Category not found.",
      });
      return;
    }

    const category = await prisma.category.findFirst({
      where: { id: req.params.id, tenantId: tenantIdFrom(res) },
    });

    res.json({ success: true, category });
  } catch (error) {
    if (error?.code === "P2002") {
      res.status(409).json({
        success: false,
        message: "A category with this name already exists.",
      });
      return;
    }

    next(error);
  }
});


// Delete a category for the authenticated user's tenant. If any products are assigned to this category. 
router.delete("/:id", async (req, res, next) => {
  try {
    const result = await prisma.category.deleteMany({
      where: { id: req.params.id, tenantId: tenantIdFrom(res) },
    });

    if (result.count === 0) {
      res.status(404).json({
        success: false,
        message: "Category not found.",
      });
      return;
    }

    res.json({ success: true, message: "Category deleted." });
  } catch (error) {
    // Prisma reports P2003 when a product still references this category.
    if (error?.code === "P2003") {
      res.status(409).json({
        success: false,
        message: "This category is assigned to products and cannot be deleted.",
      });
      return;
    }

    next(error);
  }
});

export default router;
