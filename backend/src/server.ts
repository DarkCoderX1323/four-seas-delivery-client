import userRoutes from "./routes/user.routes";
import express from "express";
import { gzipSync } from "node:zlib";
import pool from "./config/database";
import { ensureSchemaReady } from "./config/ensureSchema";

import productRoutes from "./routes/product.routes";
import categoryRoutes from "./routes/category.routes";
import authRoutes from "./routes/auth.routes";
import orderRoutes from "./routes/order.routes";
import deliveryZoneRoutes from "./routes/delivery-zone.routes";

const app = express();
const PORT = Number(process.env.PORT || 3000);
app.set("trust proxy", 1);

// ======================================================
// MIDDLEWARES
// ======================================================

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }

  // Compresión gzip ligera para respuestas JSON grandes (catálogo/pedidos)
  const acceptEncoding = String(req.headers["accept-encoding"] || "");
  if (acceptEncoding.includes("gzip")) {
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const payload = JSON.stringify(body);
      if (payload.length >= 1024 && !res.headersSent) {
        const compressed = gzipSync(Buffer.from(payload, "utf8"));
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        return res.send(compressed);
      }
      return originalJson(body);
    }) as typeof res.json;
  }

  next();
});

app.use(express.json({ limit: "5mb" }));

// Garantizar migraciones de esquema en la base de datos conectada
app.use(async (_req, res, next) => {
  try {
    await ensureSchemaReady();
    next();
  } catch (err) {
    console.error("Schema initialization failed:", err);
    res.status(503).json({
      status: "unavailable",
      message: "La base de datos no está preparada para atender solicitudes. Intenta nuevamente más tarde."
    });
  }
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
      features: ["auth", "orders", "clients-analytics", "ensureSchema"],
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
app.use("/api/delivery-zones", deliveryZoneRoutes);

// ======================================================
// SERVER
// ======================================================

app.listen(PORT, () => {
  console.log(`Four Seas API running on port ${PORT}`);
});
