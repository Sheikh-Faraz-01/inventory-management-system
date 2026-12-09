import { Router } from "express";

import { prisma } from "../lib/prisma.js";
import { requireAuth, requireTrustedOrigin } from "../middleware/auth.js";

const router = Router();

// Unit data is private to the authenticated business.
router.use(requireTrustedOrigin, requireAuth);

function tenantIdFrom(res) {
  return res.locals.auth.tenantId;
}

function normalizeName(value) {
  return typeof value === "string" ? value.trim() : "";
}

router.get("/", async (_req, res, next) => {
  try {
    const units = await prisma.unit.findMany({
      where: { tenantId: tenantIdFrom(res) },
      orderBy: { name: "asc" },
    });

    res.json({ success: true, units });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const name = normalizeName(req.body?.name);
    const symbol =
      typeof req.body?.symbol === "string"
        ? req.body.symbol.trim() || null
        : null;

    if (!name) {
      res.status(400).json({
        success: false,
        message: "Unit name is required.",
      });
      return;
    }

    const unit = await prisma.unit.create({
      data: { tenantId: tenantIdFrom(res), name, symbol },
    });

    res.status(201).json({ success: true, unit });
  } catch (error) {
    if (error?.code === "P2002") {
      res.status(409).json({
        success: false,
        message: "A unit with this name already exists.",
      });
      return;
    }

    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const name = normalizeName(req.body?.name);
    const symbol =
      typeof req.body?.symbol === "string"
        ? req.body.symbol.trim() || null
        : null;

    if (!name) {
      res.status(400).json({
        success: false,
        message: "Unit name is required.",
      });
      return;
    }

    // Scope updates to the current tenant even when the caller supplies an ID.
    const result = await prisma.unit.updateMany({
      where: { id: req.params.id, tenantId: tenantIdFrom(res) },
      data: { name, symbol },
    });

    if (result.count === 0) {
      res.status(404).json({
        success: false,
        message: "Unit not found.",
      });
      return;
    }

    const unit = await prisma.unit.findFirst({
      where: { id: req.params.id, tenantId: tenantIdFrom(res) },
    });

    res.json({ success: true, unit });
  } catch (error) {
    if (error?.code === "P2002") {
      res.status(409).json({
        success: false,
        message: "A unit with this name already exists.",
      });
      return;
    }

    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const result = await prisma.unit.deleteMany({
      where: { id: req.params.id, tenantId: tenantIdFrom(res) },
    });

    if (result.count === 0) {
      res.status(404).json({
        success: false,
        message: "Unit not found.",
      });
      return;
    }

    res.json({ success: true, message: "Unit deleted." });
  } catch (error) {
    // A unit referenced by a product cannot be removed from the catalog.
    if (error?.code === "P2003") {
      res.status(409).json({
        success: false,
        message: "This unit is assigned to products and cannot be deleted.",
      });
      return;
    }

    next(error);
  }
});

export default router;
