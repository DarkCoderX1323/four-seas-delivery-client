import userRoutes from "./routes/user.routes";
import express from "express";
import { gzipSync } from "node:zlib";
import pool from "./config/database";
import { ensureSchemaReady } from "./config/ensureSchema";

import productRoutes from "./routes/product.routes";
import categoryRoutes from "./routes/category.routes";
import authRoutes from "./routes/auth.routes";
import orderRoutes from "./routes/order.routes";
import zoneRoutes from "./routes/zone.routes";
import analyticsRoutes from "./routes/analytics.routes";
import promoRoutes from "./routes/promo.routes";
import opsRoutes from "./routes/ops.routes";
import { OPS_THRESHOLDS, recordSystemEventInDb } from "./repositories/ops.repository";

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

app.use(express.json({ limit: "15mb" }));

// Garantizar migraciones de esquema en la base de datos conectada
app.use(async (_req, _res, next) => {
  try {
    await ensureSchemaReady();
  } catch (err) {
    console.error("Schema sync warning:", err);
  }
  next();
});

// Telemetría HTTP automática según umbrales (INFO / WARNING / ERROR)
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const pathUrl = req.originalUrl || req.url;
    if (pathUrl.startsWith("/api/analytics/heartbeat")) return;
    if (pathUrl.startsWith("/api/ops/overview") && res.statusCode < 400) return;

    const latencyMs = Date.now() - start;
    const status = res.statusCode;

    if (status >= 500 || latencyMs >= OPS_THRESHOLDS.latencyErrorMs) {
      void recordSystemEventInDb({
        nivel: "ERROR",
        componente: "API",
        codigoEvento: status >= 500 ? `HTTP_${status}` : "CRITICAL_LATENCY",
        ruta: pathUrl,
        metodo: req.method,
        estadoHttp: status,
        latenciaMs: latencyMs,
        mensaje: `Fallo/latencia crítica en ${req.method} ${pathUrl} (${status}, ${latencyMs}ms)`
      });
    } else if (
      status === 429 ||
      status === 401 ||
      status === 403 ||
      latencyMs >= OPS_THRESHOLDS.latencyWarningMs
    ) {
      void recordSystemEventInDb({
        nivel: "WARNING",
        componente: status === 401 || status === 403 ? "AUTH" : "API",
        codigoEvento:
          status === 429
            ? "RATE_LIMIT_429"
            : status === 401 || status === 403
              ? `AUTH_${status}`
              : "HIGH_LATENCY",
        ruta: pathUrl,
        metodo: req.method,
        estadoHttp: status,
        latenciaMs: latencyMs,
        mensaje: `Alerta operativa en ${req.method} ${pathUrl} (HTTP ${status}, ${latencyMs}ms)`
      });
    } else if (req.method !== "GET" && status < 400 && !pathUrl.startsWith("/api/ops/events")) {
      void recordSystemEventInDb({
        nivel: "INFO",
        componente: pathUrl.startsWith("/api/orders")
          ? "ORDERS"
          : pathUrl.startsWith("/api/auth")
            ? "AUTH"
            : "API",
        codigoEvento: `${req.method}_OK`,
        ruta: pathUrl,
        metodo: req.method,
        estadoHttp: status,
        latenciaMs: latencyMs,
        mensaje: `Operación ${req.method} ${pathUrl} completada en ${latencyMs}ms`
      });
    }
  });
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
      features: [
        "auth",
        "orders",
        "zones",
        "clients-analytics",
        "funnel-analytics",
        "promos",
        "ops-monitoring",
        "ensureSchema"
      ],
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
app.use("/api/analytics", analyticsRoutes);
app.use("/api/promos", promoRoutes);
app.use("/api/ops", opsRoutes);

// ======================================================
// SERVER
// ======================================================

app.listen(PORT, () => {
  console.log(`Four Seas API running on port ${PORT}`);
  void ensureSchemaReady()
    .then(() =>
      recordSystemEventInDb({
        nivel: "INFO",
        componente: "API",
        codigoEvento: "SERVER_STARTED",
        mensaje: `Servidor Four Seas API iniciado en puerto ${PORT}`
      })
    )
    .catch(() => undefined);
});
