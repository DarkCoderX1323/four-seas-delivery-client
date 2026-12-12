import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import dotenv from "dotenv";
import pool from "../config/database";
import { ensureSchemaReady } from "../config/ensureSchema";
import { runLogicalBackupInDb, runRestoreVerificationInDb } from "../repositories/ops.repository";

dotenv.config();

async function main() {
  const mode = process.argv[2] || "all";
  const backupsDir = path.resolve(process.cwd(), "backups");
  fs.mkdirSync(backupsDir, { recursive: true });

  await ensureSchemaReady();

  if (mode === "backup" || mode === "all") {
    const dbUrl = process.env.DATABASE_URL?.trim();
    const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const jsonFilePath = path.join(backupsDir, `backup_fourseas_${ts}.json`);

    // 1. Generar respaldo lógico verificable desde PostgreSQL
    const { record, snapshot } = await runLogicalBackupInDb("CLI Automatizado (ops:backup)");
    fs.writeFileSync(jsonFilePath, JSON.stringify(snapshot, null, 2), "utf8");
    console.log(`[BACKUP OK] ${record.archivoRespaldo} (${record.tamanoKb} KB) -> ${jsonFilePath}`);
    console.log(`[CHECKSUM] SHA-256: ${snapshot.checksumSha256}`);

    // 2. Si pg_dump está disponible y existe DATABASE_URL, generar también dump SQL nativo
    if (dbUrl) {
      try {
        const sqlFilePath = path.join(backupsDir, `dump_fourseas_${ts}.sql`);
        execSync(`pg_dump "${dbUrl}" --no-owner --no-privileges -f "${sqlFilePath}"`, {
          stdio: "ignore"
        });
        console.log(`[PG_DUMP OK] Archivo SQL nativo generado en ${sqlFilePath}`);
      } catch {
        console.log("[PG_DUMP INFO] pg_dump no disponible en PATH; respaldo lógico JSON completado.");
      }
    }
  }

  if (mode === "restore-test" || mode === "all") {
    const restoreRecord = await runRestoreVerificationInDb("CLI Automatizado (ops:restore-test)");
    const logPath = path.join(backupsDir, restoreRecord.archivoRespaldo);
    const logContent = [
      `=== PRUEBA DE RESTAURACIÓN E INTEGRIDAD FOUR SEAS ===`,
      `Fecha: ${new Date().toISOString()}`,
      `Estado: ${restoreRecord.estado}`,
      `Tablas verificadas: ${restoreRecord.tablasVerificadas}`,
      `RTO medido: ${restoreRecord.rtoRealSeg} segundos`,
      `Detalle: ${restoreRecord.observaciones}`
    ].join("\n");
    fs.writeFileSync(logPath, logContent, "utf8");
    console.log(`[RESTORE TEST ${restoreRecord.estado}] RTO=${restoreRecord.rtoRealSeg}s -> ${logPath}`);
  }
}

main()
  .catch((err) => {
    console.error("Error ejecutando script de continuidad:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
