import type { NextFunction, Request, Response } from "express";
import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";

const COOKIE_NAME = "inventory_session";

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;

  const pair = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));

  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : undefined;
}

export function getSessionToken(req: Request): string | undefined {
  return readCookie(req, COOKIE_NAME);
}

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  const production = process.env.NODE_ENV === "production";
  const sameSite = production ? "None" : "Lax";
  const secure = production ? "; Secure" : "";

  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=${sameSite}; Max-Age=${maxAgeSeconds}${secure}`;
}

export function clearSessionCookie(): string {
  const production = process.env.NODE_ENV === "production";
  const sameSite = production ? "None" : "Lax";
  const secure = production ? "; Secure" : "";

  return `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=${sameSite}; Max-Age=0${secure}`;
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// Browsers send Origin on cross-origin state-changing requests. Reject origins
// other than the configured frontend to reduce cross-site request forgery risk.
export function requireTrustedOrigin(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  const allowedOrigin = process.env.CLIENT_URL;

  if (origin && allowedOrigin && origin !== allowedOrigin) {
    res.status(403).json({ success: false, message: "Request origin is not allowed." });
    return;
  }

  next();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = getSessionToken(req);
    if (!token) {
      res.status(401).json({ success: false, message: "Authentication required." });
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
      if (session) {
        await prisma.authSession.delete({ where: { id: session.id } });
      }
      res.status(401).json({
        success: false,
        message: "Your session has expired. Please sign in again.",
      });
      return;
    }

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
