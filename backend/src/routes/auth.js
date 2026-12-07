import { Router } from "express";
import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { clearSessionCookie, getSessionToken, hashSessionToken, requireAuth, requireTrustedOrigin, sessionCookie, } from "../middleware/auth.js";
const router = Router();
router.use(requireTrustedOrigin);
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7;
function createSessionToken() {
    return randomBytes(32).toString("hex");
}
function normalizeEmail(value) {
    if (typeof value !== "string")
        return null;
    const email = value.trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
function publicUser(user) {
    return { id: user.id, name: user.name, email: user.email, role: user.role };
}
// Create a business (tenant) and its first owner account.
router.post("/register", async (req, res, next) => {
    try {
        const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
        const businessName = typeof req.body?.businessName === "string" ? req.body.businessName.trim() : "";
        const email = normalizeEmail(req.body?.email);
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        if (!name || !businessName || !email || password.length < 8) {
            res.status(400).json({
                success: false,
                message: "Name, business name, a valid email, and a password of at least 8 characters are required.",
            });
            return;
        }
        const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
        if (existingUser) {
            res.status(409).json({ success: false, message: "An account with this email already exists." });
            return;
        }
        const passwordHash = await bcrypt.hash(password, 12);
        const token = createSessionToken();
        const expiresAt = new Date(Date.now() + SESSION_DURATION_SECONDS * 1000);
        const result = await prisma.$transaction(async (tx) => {
            const tenant = await tx.tenant.create({ data: { name: businessName } });
            const user = await tx.user.create({
                data: { tenantId: tenant.id, name, email, passwordHash, role: "OWNER" },
            });
            await tx.authSession.create({
                data: {
                    tenantId: tenant.id,
                    userId: user.id,
                    tokenHash: hashSessionToken(token),
                    expiresAt,
                },
            });
            return { tenant, user };
        });
        res.setHeader("Set-Cookie", sessionCookie(token, SESSION_DURATION_SECONDS));
        res.status(201).json({
            success: true,
            message: "Business account created.",
            user: publicUser(result.user),
            tenant: { id: result.tenant.id, name: result.tenant.name },
        });
    }
    catch (error) {
        next(error);
    }
});
router.post("/login", async (req, res, next) => {
    try {
        const email = normalizeEmail(req.body?.email);
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        if (!email || !password) {
            res.status(400).json({ success: false, message: "A valid email and password are required." });
            return;
        }
        const user = await prisma.user.findUnique({
            where: { email },
            include: { tenant: { select: { id: true, name: true } } },
        });
        if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
            res.status(401).json({ success: false, message: "Invalid email or password." });
            return;
        }
        const token = createSessionToken();
        await prisma.authSession.create({
            data: {
                tenantId: user.tenantId,
                userId: user.id,
                tokenHash: hashSessionToken(token),
                expiresAt: new Date(Date.now() + SESSION_DURATION_SECONDS * 1000),
            },
        });
        res.setHeader("Set-Cookie", sessionCookie(token, SESSION_DURATION_SECONDS));
        res.status(200).json({
            success: true,
            user: publicUser(user),
            tenant: user.tenant,
        });
    }
    catch (error) {
        next(error);
    }
});
router.post("/logout", async (req, res, next) => {
    try {
        const token = getSessionToken(req);
        if (token) {
            await prisma.authSession.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
        }
        res.setHeader("Set-Cookie", clearSessionCookie());
        res.status(200).json({ success: true, message: "Signed out." });
    }
    catch (error) {
        next(error);
    }
});
router.get("/me", requireAuth, (_req, res) => {
    const auth = res.locals.auth;
    res.status(200).json({
        success: true,
        user: auth.user,
        tenant: { id: auth.tenantId },
    });
});
export default router;
