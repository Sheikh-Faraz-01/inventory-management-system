import { createHash } from "node:crypto";

import { prisma } from "../lib/prisma.js";

const COOKIE_NAME = "inventory_session";

function readCookie(req, name) {
  const header = req.headers.cookie;

  if (!header) {
    return undefined;
  }

  const pair = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));

  return pair
    ? decodeURIComponent(pair.slice(name.length + 1))
    : undefined;
}

export function getSessionToken(req) {
  return readCookie(req, COOKIE_NAME);
}

export function sessionCookie(token, maxAgeSeconds) {
  const production = process.env.NODE_ENV === "production";
  const sameSite = production ? "None" : "Lax";
  const secure = production ? "; Secure" : "";

  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=${sameSite}; Max-Age=${maxAgeSeconds}${secure}`;
}

export function clearSessionCookie() {
  const production = process.env.NODE_ENV === "production";
  const sameSite = production ? "None" : "Lax";
  const secure = production ? "; Secure" : "";

  return `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=${sameSite}; Max-Age=0${secure}`;
}

// Store only a SHA-256 digest in the database so a database read does not
// reveal a reusable browser session token.
export function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

// Browsers send Origin on cross-origin state-changing requests. Reject origins
// other than the configured frontend to reduce cross-site request forgery risk.
export function requireTrustedOrigin(req, res, next) {
  const origin = req.headers.origin;
  const allowedOrigin = process.env.CLIENT_URL;

  if (origin && allowedOrigin && origin !== allowedOrigin) {
    res.status(403).json({
      success: false,
      message: "Request origin is not allowed.",
    });
    return;
  }

  next();
}

export async function requireAuth(req, res, next) {
  try {
    const token = getSessionToken(req);

    if (!token) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const session = await prisma.authSession.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      include: {
        user: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    });

    if (!session || session.expiresAt <= new Date()) {
      // Remove expired records when they are encountered.
      if (session) {
        await prisma.authSession.delete({ where: { id: session.id } });
      }

      res.status(401).json({
        success: false,
        message: "Your session has expired. Please sign in again.",
      });
      return;
    }

    // Downstream route handlers use this trusted identity to scope every
    // database operation to the authenticated user's tenant.
    res.locals.auth = {
      userId: session.userId,
      tenantId: session.tenantId,
      user: session.user,
    };

    next();
  } catch (error) {
    next(error);
  }
}
