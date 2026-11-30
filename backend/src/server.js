import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import connectDB from "./config/db.js";

import inventoryRoutes from "./routes/inventoryRoutes.js";
import errorMiddleware from "./middleware/errorMiddleware.js";
import importRoutes from "./routes/importRoutes.js";

dotenv.config();

const app = express();

// Middlewares
app.use(cors({
  origin: process.env.CLIENT_URL,
}));

app.use(express.json());

// Health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Inventory API is running",
  });
});

// API Routes
app.use("/api/inventory", inventoryRoutes);
app.use("/api/imports", importRoutes);

// Error handling middleware (must come after routes)
app.use(errorMiddleware);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

startServer();
