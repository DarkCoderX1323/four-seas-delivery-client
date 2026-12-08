import { Pool } from "pg";
import dotenv from "dotenv";

dotenv.config();

const databaseUrl = process.env.DATABASE_URL?.trim();
const isLocalDatabaseUrl = Boolean(
  databaseUrl &&
    (databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1"))
);
const useSsl =
  process.env.DB_SSL === "true" ||
  (Boolean(databaseUrl) && !isLocalDatabaseUrl && process.env.DB_SSL !== "false");

const pool = new Pool({
  ...(databaseUrl
    ? {
        connectionString: databaseUrl,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {})
      }
    : {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 5432),
        database: process.env.DB_NAME,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {})
      }),
  max: Number(process.env.DB_POOL_MAX || 20),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on("error", (error) => {
  console.error("Error inesperado en el pool:", error.message);
});

export default pool;
