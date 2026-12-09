import { PrismaClient } from "@prisma/client";

// Reuse one Prisma client during development hot reloads to avoid opening
// multiple database connection pools in the same Node.js process.
const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
