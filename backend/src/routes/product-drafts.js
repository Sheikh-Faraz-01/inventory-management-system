import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireTrustedOrigin } from "../middleware/auth.js";

const router = Router();
router.use(requireTrustedOrigin, requireAuth);

const tenantIdFrom = (res) => res.locals.auth.tenantId;
const userIdFrom = (res) => res.locals.auth.userId;
const validText = (value) => typeof value === "string" && value.trim().length > 0;
const parseMoney = (value) => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return /^\d{1,10}(\.\d{1,2})?$/.test(text) ? text : null;
};
const parseQuantity = (value) => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\d+$/.test(value.trim())) return null;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) && quantity >= 0 && quantity <= 2147483647 ? quantity : null;
};
const includeCatalog = {
  category: { select: { id: true, name: true } },
  unit: { select: { id: true, name: true, symbol: true } },
};

router.get("/", async (_req, res, next) => {
  try {
    const drafts = await prisma.productDraft.findMany({
      where: { tenantId: tenantIdFrom(res), userId: userIdFrom(res) },
      orderBy: { updatedAt: "desc" },
    });
    res.json({ success: true, drafts });
  } catch (error) { next(error); }
});

router.post("/", async (_req, res, next) => {
  try {
    const draft = await prisma.productDraft.create({
      data: { tenantId: tenantIdFrom(res), userId: userIdFrom(res), data: {} },
    });
    res.status(201).json({ success: true, draft });
  } catch (error) { next(error); }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const tenantId = tenantIdFrom(res);
    const existing = await prisma.productDraft.findFirst({
      where: { id: req.params.id, tenantId, userId: userIdFrom(res) },
    });
    if (!existing) return res.status(404).json({ success: false, message: "Product draft not found." });
    const patch = req.body?.data;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      return res.status(400).json({ success: false, message: "Draft data must be an object." });
    }
    const allowed = ["sku", "barcode", "name", "description", "categoryId", "unitId", "costPrice", "sellingPrice", "quantity"];
    const cleanPatch = Object.fromEntries(Object.entries(patch).filter(([key]) => allowed.includes(key)));
    const draft = await prisma.productDraft.update({
      where: { id: existing.id },
      data: { data: { ...existing.data, ...cleanPatch } },
    });
    res.json({ success: true, draft });
  } catch (error) { next(error); }
});

router.post("/:id/finalize", async (req, res, next) => {
  try {
    const tenantId = tenantIdFrom(res);
    const existing = await prisma.productDraft.findFirst({
      where: { id: req.params.id, tenantId, userId: userIdFrom(res) },
    });
    if (!existing) return res.status(404).json({ success: false, message: "Product draft not found." });

    const data = existing.data ?? {};
    const sku = typeof data.sku === "string" ? data.sku.trim() : "";
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const categoryId = typeof data.categoryId === "string" ? data.categoryId : "";
    const unitId = typeof data.unitId === "string" ? data.unitId : "";
    const costPrice = parseMoney(data.costPrice);
    const sellingPrice = parseMoney(data.sellingPrice);
    const quantity = parseQuantity(data.quantity);

    if (!sku || !name || !categoryId || !unitId || costPrice === null || sellingPrice === null || quantity === null) {
      return res.status(400).json({
        success: false,
        message: "SKU, product name, category, unit, valid non-negative prices, and a non-negative whole-number quantity are required.",
      });
    }
    const [category, unit] = await Promise.all([
      prisma.category.findFirst({ where: { id: categoryId, tenantId }, select: { id: true } }),
      prisma.unit.findFirst({ where: { id: unitId, tenantId }, select: { id: true } }),
    ]);
    if (!category || !unit) {
      return res.status(400).json({ success: false, message: "Select a valid category and unit belonging to your business." });
    }

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          tenantId, sku, name, categoryId, unitId, costPrice, sellingPrice, quantity,
          barcode: validText(data.barcode) ? data.barcode.trim() : null,
          description: validText(data.description) ? data.description.trim() : null,
        },
        include: includeCatalog,
      });
      await tx.productDraft.delete({ where: { id: existing.id } });
      return created;
    });
    res.status(201).json({ success: true, product });
  } catch (error) {
    if (error?.code === "P2002") {
      return res.status(409).json({ success: false, message: "A product with this SKU already exists." });
    }
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const result = await prisma.productDraft.deleteMany({
      where: { id: req.params.id, tenantId: tenantIdFrom(res), userId: userIdFrom(res) },
    });
    if (!result.count) return res.status(404).json({ success: false, message: "Product draft not found." });
    res.json({ success: true, message: "Product draft deleted." });
  } catch (error) { next(error); }
});

export default router;
