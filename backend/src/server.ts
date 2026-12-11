import userRoutes from "./routes/user.routes";
import express from "express";
import pool from "./config/database";
import { ensureSchemaReady } from "./config/ensureSchema";

import productRoutes from "./routes/product.routes";
import categoryRoutes from "./routes/category.routes";
import authRoutes from "./routes/auth.routes";
import orderRoutes from "./routes/order.routes";
import zoneRoutes from "./routes/zone.routes";

const app = express();
const PORT = Number(process.env.PORT || 3000);

// ======================================================
// MIDDLEWARES
// ======================================================

app.use((_req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  if (_req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use(express.json({ limit: "5mb" }));

// Garantizar migraciones de esquema en la base de datos conectada
app.use(async (_req, _res, next) => {
  try {
    await ensureSchemaReady();
  } catch (err) {
    console.error("Schema sync warning:", err);
  }
  next();
});

// ======================================================
// ROUTES
// ======================================================

// Main route
app.get("/", (_req, res) => {
  res.status(200).json({
    message: "Four Seas API",
    status: "running"
  });
});

// Database health check
app.get("/api/health", async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        NOW() AS server_time,
        current_database() AS database,
        current_schema() AS schema,
        current_user AS database_user,
        to_regclass('public.producto') AS product_table,
        to_regclass('public.categoria') AS category_table
    `);

    res.status(200).json({
      status: "healthy",
      features: ["auth", "orders", "zones", "clients-analytics", "ensureSchema"],
      connection: result.rows[0]
    });

  } catch (error) {
    console.error("Database health check failed:", error);

    res.status(503).json({
      status: "unavailable",
      message: "Database connection failed"
    });
  }
});

// Product routes
app.use("/api/products", productRoutes);

// Category routes
app.use("/api/categories", categoryRoutes);

app.use("/api/users", userRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/zones", zoneRoutes);

// ======================================================
// SERVER
// ======================================================

app.listen(PORT, () => {
  console.log(`Four Seas API running on port ${PORT}`);
});
