
import { Pool } from "pg";
import dotenv from "dotenv";

dotenv.config();

const isCloudDatabase = Boolean(process.env.DATABASE_URL);

const pool = new Pool({
  ...(isCloudDatabase
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: {
          rejectUnauthorized: false
        }
      }
    : {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 5432),
        database: process.env.DB_NAME,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD
      }),
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on("error", (error) => {
  console.error("Error inesperado en el pool:", error.message);
});

export default pool;
