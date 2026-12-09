import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireTrustedOrigin } from "../middleware/auth.js";

const router = Router();
router.use(requireTrustedOrigin, requireAuth);

function tenantIdFrom(res) {
    return res.locals.auth.tenantId;
}

function parseMoney(value) {
    if (typeof value !== "string" && typeof value !== "number")
        return null;
    
    const text = String(value).trim();

    if (!/^\d{1,10}(\.\d{1,2})?$/.test(text))
        return null;

    return text;
}

function parseQuantity(value) {
    if (value === null || value === undefined || value === "")
        return null;

    if (typeof value !== "number" && typeof value !== "string")
        return null;

    if (typeof value === "string" && !/^\d+$/.test(value.trim()))
        return null;

    const quantity = Number(value);
    return Number.isSafeInteger(quantity) && quantity >= 0 && quantity <= 2147483647 ? quantity : null;
}

function validText(value) {
    return typeof value === "string" && value.trim().length > 0;
}

router.get("/", async (req, res, next) => {
    try {
        const tenantId = tenantIdFrom(res);
        const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
        const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(req.query.pageSize ?? "20"), 10) || 20));
        const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
        const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;

        const where = {
            tenantId,
            ...(categoryId ? { categoryId } : {}),
            ...(search
                ? {
                    OR: [
                        { name: { contains: search, mode: "insensitive" } },
                        { sku: { contains: search, mode: "insensitive" } },
                        { barcode: { contains: search, mode: "insensitive" } },
                    ],
                }
                : {}),
        };

        const [products, total] = await prisma.$transaction([
            prisma.product.findMany({
                where,
                include: {
                    category: { select: { id: true, name: true } },
                    unit: { select: { id: true, name: true, symbol: true } },
                },
                orderBy: { createdAt: "desc" },
                skip: (page - 1) * pageSize,
                take: pageSize,
            }),
            prisma.product.count({ where }),
        ]);

        res.json({
            success: true,
            products,
            pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
        });
    }
    catch (error) {
        next(error);
    }
});


router.post("/", async (req, res, next) => {
    try {
        const tenantId = tenantIdFrom(res);
        const { sku, barcode, name, description, categoryId, unitId } = req.body ?? {};
        const costPrice = parseMoney(req.body?.costPrice);
        const sellingPrice = parseMoney(req.body?.sellingPrice);
        const quantity = parseQuantity(req.body?.quantity);

        if (!validText(sku) ||
            !validText(name) ||
            !validText(categoryId) ||
            !validText(unitId) ||
            costPrice === null ||
            sellingPrice === null ||
            quantity === null) {
        
                res.status(400).json({
                success: false,
                message: "SKU, name, category, unit, valid non-negative prices, and a non-negative whole-number quantity are required.",
            });

            return;
        }

        const [category, unit] = await Promise.all([
            prisma.category.findFirst({ where: { id: categoryId, tenantId }, select: { id: true } }),
            prisma.unit.findFirst({ where: { id: unitId, tenantId }, select: { id: true } }),
        ]);

        if (!category || !unit) {
            res.status(400).json({ success: false, message: "Select a category and unit belonging to your business." });
            return;
        }

        const product = await prisma.product.create({
            data: {
                tenantId,
                sku: sku.trim(),
                barcode: validText(barcode) ? barcode.trim() : null,
                name: name.trim(),
                description: typeof description === "string" && description.trim() ? description.trim() : null,
                categoryId,
                unitId,
                costPrice,
                sellingPrice,
                quantity,
            },
            include: {
                category: { select: { id: true, name: true } },
                unit: { select: { id: true, name: true, symbol: true } },
            },
        });

        res.status(201).json({ success: true, product });
    }
    catch (error) {
        if (error?.code === "P2002") {
            res.status(409).json({ success: false, message: "A product with this SKU already exists." });
            return;
        }
        next(error);
    }
});

router.patch("/:id", async (req, res, next) => {
    try {
        const tenantId = tenantIdFrom(res);
        const existing = await prisma.product.findFirst({ where: { id: req.params.id, tenantId } });
        
        if (!existing) {
            res.status(404).json({ success: false, message: "Product not found." });
            return;
        }

        const data = {};
        const body = req.body ?? {};
        
        if (body.sku !== undefined) {
            if (!validText(body.sku)) {
                res.status(400).json({ success: false, message: "SKU cannot be empty." });
                return;
            }
            data.sku = body.sku.trim();
        }
        if (body.name !== undefined) {
            if (!validText(body.name)) {
                res.status(400).json({ success: false, message: "Product name cannot be empty." });
                return;
            }
            data.name = body.name.trim();
        }
        if (body.barcode !== undefined)
            data.barcode = validText(body.barcode) ? body.barcode.trim() : null;
        if (body.description !== undefined)
            data.description = validText(body.description) ? body.description.trim() : null;
        if (body.costPrice !== undefined) {
            const value = parseMoney(body.costPrice);
            if (value === null) {
                res.status(400).json({ success: false, message: "Cost price must be a non-negative amount with up to two decimal places." });
                return;
            }
            data.costPrice = value;
        }
        if (body.sellingPrice !== undefined) {
            const value = parseMoney(body.sellingPrice);
            if (value === null) {
                res.status(400).json({ success: false, message: "Selling price must be a non-negative amount with up to two decimal places." });
                return;
            }
            data.sellingPrice = value;
        }
        if (body.quantity !== undefined) {
            const value = parseQuantity(body.quantity);
            if (value === null) {
                res.status(400).json({ success: false, message: "Quantity must be a non-negative whole number." });
                return;
            }
            data.quantity = value;
        }
        if (body.categoryId !== undefined) {
            if (!validText(body.categoryId) || !(await prisma.category.findFirst({ where: { id: body.categoryId, tenantId } }))) {
                res.status(400).json({ success: false, message: "Select a valid category belonging to your business." });
                return;
            }
            data.categoryId = body.categoryId;
        }
        if (body.unitId !== undefined) {
            if (!validText(body.unitId) || !(await prisma.unit.findFirst({ where: { id: body.unitId, tenantId } }))) {
                res.status(400).json({ success: false, message: "Select a valid unit belonging to your business." });
                return;
            }
            data.unitId = body.unitId;
        }
        
        await prisma.product.updateMany({ where: { id: req.params.id, tenantId }, data });
        const product = await prisma.product.findFirst({
            where: { id: req.params.id, tenantId },
            include: {
                category: { select: { id: true, name: true } },
                unit: { select: { id: true, name: true, symbol: true } },
            },
        });
        
        res.json({ success: true, product });
    }
    catch (error) {
        if (error?.code === "P2002") {
            res.status(409).json({ success: false, message: "A product with this SKU already exists." });
            return;
        }
        next(error);
    }
});


router.delete("/:id", async (req, res, next) => {
    try {
            const result = await prisma.product.deleteMany({
            where: { id: req.params.id, tenantId: tenantIdFrom(res) },
        });
        if (result.count === 0) {
            res.status(404).json({ success: false, message: "Product not found." });
            return;
        }
        res.json({ success: true, message: "Product deleted." });
    }
    catch (error) {
        next(error);
    }
});
export default router;
