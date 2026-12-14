import "dotenv/config";
import express from "express";
import cors from "cors";

import { prisma } from "./lib/prisma.js";
import authRoutes from "./routes/auth.js";
import categoryRoutes from "./routes/categories.js";
import unitRoutes from "./routes/units.js";
import productRoutes from "./routes/products.js";
import productDraftRoutes from "./routes/product-drafts.js";
import importRoutes from "./routes/imports.js";
import chatRoutes from "./routes/chat.js";

const app = express();

// Only the configured frontend origin may make credentialed browser requests.
app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
  })
);

// Keep JSON request bodies small; uploaded spreadsheets use multipart handling.
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Tenant-aware inventory API is running",
  });
});

// This endpoint checks the database connection without reading or changing data.
app.get("/api/health/database", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ success: true, database: "connected" });
  } catch {
    res.status(503).json({
      success: false,
      database: "unavailable",
      message: "Could not connect to PostgreSQL. Check DATABASE_URL.",
    });
  }
});

// Keep each resource's routes grouped under its API prefix.
app.use("/api/auth", authRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/units", unitRoutes);
app.use("/api/products", productRoutes);
app.use("/api/product-drafts", productDraftRoutes);
app.use("/api/imports", importRoutes);
app.use("/api/chat", chatRoutes);

const port = Number(process.env.PORT ?? 5001);
const server = app.listen(port, () => {
  console.log(`Tenant-aware API listening on port ${port}`);
});

// Close the HTTP listener and release Prisma's database connections on shutdown.
const shutdown = async () => {
  server.close();
  await prisma.$disconnect();
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
