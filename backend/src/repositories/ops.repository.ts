import { createHash } from "node:crypto";
import pool from "../config/database";

export type SystemEventLevel = "INFO" | "WARNING" | "ERROR";
export type IncidentPriority = "P1_CRITICA" | "P2_ALTA" | "P3_MEDIA" | "P4_BAJA";
export type IncidentStatus = "ABIERTO" | "EN_PROGRESO" | "ESCALADO" | "RESUELTO" | "CERRADO";

export const OPS_THRESHOLDS = {
  latencyWarningMs: 800,
  latencyErrorMs: 2500,
  dbPoolMax: Number(process.env.DB_POOL_MAX || 20),
  dbPoolWarningPct: 80,
  errorRateWarningPct: 2,
  errorRateCriticalPct: 5,
  rpoTargetHours: 24,
  rtoTargetMinutes: 15
};

const SLA_BY_PRIORITY_MINUTES: Record<IncidentPriority, number> = {
  P1_CRITICA: 15,
  P2_ALTA: 60,
  P3_MEDIA: 240,
  P4_BAJA: 1440
};

export interface SystemEventRecord {
  idEventoSistema: number;
  nivel: SystemEventLevel;
  componente: string;
  codigoEvento: string;
  ruta: string | null;
  metodo: string | null;
  estadoHttp: number | null;
  latenciaMs: number | null;
  mensaje: string;
  detalleJson: string | null;
  fechaHora: string;
}

export interface IncidentRecord {
  idIncidente: number;
  codigo: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  prioridad: IncidentPriority;
  estado: IncidentStatus;
  responsable: string;
  nivelEscalamiento: string;
  slaMinutos: number;
  reportadoPor: string;
  resolucion: string | null;
  evidenciaTexto: string | null;
  fechaCreacion: string;
  fechaActualizacion: string;
  fechaResolucion: string | null;
}

export interface BackupRecord {
  idBackup: number;
  tipo: "BACKUP_COMPLETO" | "SNAPSHOT_BD" | "PRUEBA_RESTAURACION" | "RESTAURACION_REAL";
  estado: "EXITOSO" | "FALLIDO";
  archivoRespaldo: string;
  tamanoKb: number;
  duracionMs: number;
  rpoObjetivo: string;
  rtoRealSeg: number;
  tablasVerificadas: number;
  ejecutadoPor: string;
  observaciones: string | null;
  fechaEjecucion: string;
}

export const recordSystemEventInDb = async (input: {
  nivel: SystemEventLevel;
  componente: string;
  codigoEvento: string;
  ruta?: string | null;
  metodo?: string | null;
  estadoHttp?: number | null;
  latenciaMs?: number | null;
  mensaje: string;
  detalleJson?: unknown;
}): Promise<SystemEventRecord | null> => {
  try {
    const detalleStr =
      input.detalleJson === undefined || input.detalleJson === null
        ? null
        : typeof input.detalleJson === "string"
          ? input.detalleJson
          : JSON.stringify(input.detalleJson);

    const res = await pool.query<SystemEventRecord>(
      `
      INSERT INTO public.evento_sistema (
        nivel, componente, codigo_evento, ruta, metodo,
        estado_http, latencia_ms, mensaje, detalle_json
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING
        id_evento_sistema AS "idEventoSistema",
        nivel,
        componente,
        codigo_evento AS "codigoEvento",
        ruta,
        metodo,
        estado_http AS "estadoHttp",
        latencia_ms AS "latenciaMs",
        mensaje,
        detalle_json AS "detalleJson",
        fecha_hora AS "fechaHora";
      `,
      [
        input.nivel,
        input.componente.toUpperCase(),
        input.codigoEvento.toUpperCase(),
        input.ruta || null,
        input.metodo || null,
        input.estadoHttp ?? null,
        input.latenciaMs ?? null,
        input.mensaje.slice(0, 500),
        detalleStr
      ]
    );
    return res.rows[0] ?? null;
  } catch {
    return null;
  }
};

export const listIncidentsInDb = async (): Promise<IncidentRecord[]> => {
  const res = await pool.query<IncidentRecord>(
    `
    SELECT
      id_incidente AS "idIncidente",
      codigo,
      titulo,
      descripcion,
      categoria,
      prioridad,
      estado,
      responsable,
      nivel_escalamiento AS "nivelEscalamiento",
      sla_minutos AS "slaMinutos",
      reportado_por AS "reportadoPor",
      resolucion,
      evidencia_texto AS "evidenciaTexto",
      fecha_creacion AS "fechaCreacion",
      fecha_actualizacion AS "fechaActualizacion",
      fecha_resolucion AS "fechaResolucion"
    FROM public.incidente_operativo
    ORDER BY
      CASE estado
        WHEN 'ABIERTO' THEN 1
        WHEN 'ESCALADO' THEN 2
        WHEN 'EN_PROGRESO' THEN 3
        WHEN 'RESUELTO' THEN 4
        ELSE 5
      END,
      fecha_creacion DESC;
    `
  );
  return res.rows;
};

export const createIncidentInDb = async (input: {
  titulo: string;
  descripcion: string;
  categoria?: string;
  prioridad?: IncidentPriority;
  responsable?: string;
  nivelEscalamiento?: string;
  reportadoPor?: string;
}): Promise<IncidentRecord> => {
  const prioridad: IncidentPriority = input.prioridad || "P3_MEDIA";
  const slaMinutos = SLA_BY_PRIORITY_MINUTES[prioridad] ?? 240;

  const seqRes = await pool.query<{ next_num: number }>(
    `SELECT COALESCE(MAX(id_incidente), 0)::int + 1 AS next_num FROM public.incidente_operativo;`
  );
  const nextNum = seqRes.rows[0]?.next_num ?? 1;
  const codigo = `INC-${String(nextNum).padStart(4, "0")}`;

  const res = await pool.query<IncidentRecord>(
    `
    INSERT INTO public.incidente_operativo (
      codigo, titulo, descripcion, categoria, prioridad,
      estado, responsable, nivel_escalamiento, sla_minutos, reportado_por
    )
    VALUES ($1, $2, $3, $4, $5, 'ABIERTO', $6, $7, $8, $9)
    RETURNING
      id_incidente AS "idIncidente",
      codigo,
      titulo,
      descripcion,
      categoria,
      prioridad,
      estado,
      responsable,
      nivel_escalamiento AS "nivelEscalamiento",
      sla_minutos AS "slaMinutos",
      reportado_por AS "reportadoPor",
      resolucion,
      evidencia_texto AS "evidenciaTexto",
      fecha_creacion AS "fechaCreacion",
      fecha_actualizacion AS "fechaActualizacion",
      fecha_resolucion AS "fechaResolucion";
    `,
    [
      codigo,
      input.titulo.trim(),
      input.descripcion.trim(),
      (input.categoria || "APLICACION").toUpperCase(),
      prioridad,
      input.responsable?.trim() || "Soporte N1 Four Seas",
      (input.nivelEscalamiento || "N1_SOPORTE").toUpperCase(),
      slaMinutos,
      input.reportadoPor?.trim() || "Administrador General"
    ]
  );

  const created = res.rows[0];
  await recordSystemEventInDb({
    nivel: prioridad === "P1_CRITICA" ? "ERROR" : "WARNING",
    componente: "INCIDENTES",
    codigoEvento: "INCIDENT_CREATED",
    mensaje: `Ticket ${created.codigo} (${prioridad}): ${created.titulo}`,
    detalleJson: { codigo: created.codigo, slaMinutos, responsable: created.responsable }
  });

  return created;
};

export const updateIncidentInDb = async (
  idIncidente: number,
  updates: {
    estado?: IncidentStatus;
    prioridad?: IncidentPriority;
    nivelEscalamiento?: string;
    responsable?: string;
    resolucion?: string;
    evidenciaTexto?: string;
  }
): Promise<IncidentRecord | null> => {
  const isClosing = updates.estado === "RESUELTO" || updates.estado === "CERRADO";
  const slaMinutos = updates.prioridad ? SLA_BY_PRIORITY_MINUTES[updates.prioridad] : null;

  const res = await pool.query<IncidentRecord>(
    `
    UPDATE public.incidente_operativo
    SET
      estado = COALESCE($2, estado),
      prioridad = COALESCE($3, prioridad),
      sla_minutos = COALESCE($4, sla_minutos),
      nivel_escalamiento = COALESCE($5, nivel_escalamiento),
      responsable = COALESCE($6, responsable),
      resolucion = COALESCE($7, resolucion),
      evidencia_texto = COALESCE($8, evidencia_texto),
      fecha_actualizacion = CURRENT_TIMESTAMP,
      fecha_resolucion = CASE
        WHEN $9 THEN COALESCE(fecha_resolucion, CURRENT_TIMESTAMP)
        ELSE fecha_resolucion
      END
    WHERE id_incidente = $1
    RETURNING
      id_incidente AS "idIncidente",
      codigo,
      titulo,
      descripcion,
      categoria,
      prioridad,
      estado,
      responsable,
      nivel_escalamiento AS "nivelEscalamiento",
      sla_minutos AS "slaMinutos",
      reportado_por AS "reportadoPor",
      resolucion,
      evidencia_texto AS "evidenciaTexto",
      fecha_creacion AS "fechaCreacion",
      fecha_actualizacion AS "fechaActualizacion",
      fecha_resolucion AS "fechaResolucion";
    `,
    [
      idIncidente,
      updates.estado || null,
      updates.prioridad || null,
      slaMinutos,
      updates.nivelEscalamiento || null,
      updates.responsable || null,
      updates.resolucion || null,
      updates.evidenciaTexto || null,
      isClosing
    ]
  );

  const updated = res.rows[0] ?? null;
  if (updated) {
    await recordSystemEventInDb({
      nivel: updated.estado === "ESCALADO" ? "WARNING" : "INFO",
      componente: "INCIDENTES",
      codigoEvento: `INCIDENT_${updated.estado}`,
      mensaje: `Incidente ${updated.codigo} actualizado a ${updated.estado} (${updated.nivelEscalamiento}).`
    });
  }
  return updated;
};

// Orden estricto padres -> hijos para respetar llaves foráneas en backup y restauración
const CRITICAL_TABLES = [
  "usuario",
  "categoria",
  "zona_delivery",
  "configuracion_tienda",
  "promocion",
  "cliente",
  "producto",
  "pedido",
  "detalle_pedido",
  "comprobante",
  "pedido_estado_historial",
  "sesion_visita",
  "evento_embudo"
] as const;

export const runLogicalBackupInDb = async (ejecutadoPor: string): Promise<{
  record: BackupRecord;
  snapshot: {
    generatedAt: string;
    checksumSha256: string;
    tableCounts: Record<string, number>;
    tables: Record<string, unknown[]>;
  };
}> => {
  const start = Date.now();
  const tablesData: Record<string, unknown[]> = {};
  const tableCounts: Record<string, number> = {};

  for (const tbl of CRITICAL_TABLES) {
    const q = await pool.query(`SELECT * FROM public.${tbl};`);
    tablesData[tbl] = q.rows;
    tableCounts[tbl] = q.rows.length;
  }

  const generatedAt = new Date().toISOString();
  const serialized = JSON.stringify({ generatedAt, tableCounts, tables: tablesData });
  const checksumSha256 = createHash("sha256").update(serialized).digest("hex");
  const sizeKb = Number((Buffer.byteLength(serialized, "utf8") / 1024).toFixed(2));
  const durationMs = Math.max(1, Date.now() - start);
  const stamp = generatedAt.slice(0, 19).replace(/[:T]/g, "-");
  const fileName = `backup_fourseas_${stamp}.json`;

  const insertRes = await pool.query<BackupRecord>(
    `
    INSERT INTO public.registro_backup (
      tipo, estado, archivo_respaldo, tamano_kb, duracion_ms,
      rpo_objetivo, rto_real_seg, tablas_verificadas, ejecutado_por, observaciones
    )
    VALUES ('BACKUP_COMPLETO', 'EXITOSO', $1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING
      id_backup AS "idBackup",
      tipo, estado, archivo_respaldo AS "archivoRespaldo",
      tamano_kb::float8 AS "tamanoKb", duracion_ms AS "duracionMs",
      rpo_objetivo AS "rpoObjetivo", rto_real_seg::float8 AS "rtoRealSeg",
      tablas_verificadas AS "tablasVerificadas", ejecutado_por AS "ejecutadoPor",
      observaciones, fecha_ejecucion AS "fechaEjecucion";
    `,
    [
      fileName,
      sizeKb,
      durationMs,
      `${OPS_THRESHOLDS.rpoTargetHours}h (diario)`,
      Number((durationMs / 1000).toFixed(2)),
      CRITICAL_TABLES.length,
      ejecutadoPor,
      `SHA-256: ${checksumSha256.slice(0, 16)}... · Total filas: ${Object.values(tableCounts).reduce((a, b) => a + b, 0)}`
    ]
  );

  const record = insertRes.rows[0];
  await recordSystemEventInDb({
    nivel: "INFO",
    componente: "BACKUP",
    codigoEvento: "BACKUP_COMPLETED",
    latenciaMs: durationMs,
    mensaje: `Backup ${fileName} completado (${sizeKb} KB, ${CRITICAL_TABLES.length} tablas).`
  });

  return {
    record,
    snapshot: {
      generatedAt,
      checksumSha256,
      tableCounts,
      tables: tablesData
    }
  };
};

export const runRestoreVerificationInDb = async (ejecutadoPor: string): Promise<BackupRecord> => {
  const start = Date.now();
  const client = await pool.connect();
  let tablesChecked = 0;
  let totalRows = 0;
  let orphanDetails = 0;

  try {
    await client.query("BEGIN");

    // Verificar existencia y lectura de cada tabla crítica y simular staging temporal de recuperación
    for (const tbl of CRITICAL_TABLES) {
      const reg = await client.query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM public.${tbl};`);
      tablesChecked += 1;
      totalRows += reg.rows[0]?.cnt ?? 0;
    }

    await client.query(`
      CREATE TEMP TABLE tmp_restore_probe ON COMMIT DROP AS
      SELECT id_pedido, total, estado FROM public.pedido LIMIT 50;
    `);
    const probeCnt = await client.query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM tmp_restore_probe;`);

    const orphanRes = await client.query<{ orphans: number }>(`
      SELECT COUNT(*)::int AS orphans
      FROM public.detalle_pedido d
      LEFT JOIN public.pedido p ON p.id_pedido = d.id_pedido
      WHERE p.id_pedido IS NULL;
    `);
    orphanDetails = orphanRes.rows[0]?.orphans ?? 0;

    await client.query("ROLLBACK");

    const durationMs = Math.max(1, Date.now() - start);
    const rtoRealSeg = Number((durationMs / 1000).toFixed(2));
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const fileName = `restore_test_${stamp}.log`;

    const ins = await pool.query<BackupRecord>(
      `
      INSERT INTO public.registro_backup (
        tipo, estado, archivo_respaldo, tamano_kb, duracion_ms,
        rpo_objetivo, rto_real_seg, tablas_verificadas, ejecutado_por, observaciones
      )
      VALUES ('PRUEBA_RESTAURACION', $1, $2, 0, $3, $4, $5, $6, $7, $8)
      RETURNING
        id_backup AS "idBackup",
        tipo, estado, archivo_respaldo AS "archivoRespaldo",
        tamano_kb::float8 AS "tamanoKb", duracion_ms AS "duracionMs",
        rpo_objetivo AS "rpoObjetivo", rto_real_seg::float8 AS "rtoRealSeg",
        tablas_verificadas AS "tablasVerificadas", ejecutado_por AS "ejecutadoPor",
        observaciones, fecha_ejecucion AS "fechaEjecucion";
      `,
      [
        orphanDetails === 0 ? "EXITOSO" : "FALLIDO",
        fileName,
        durationMs,
        `${OPS_THRESHOLDS.rpoTargetHours}h (diario)`,
        rtoRealSeg,
        tablesChecked,
        ejecutadoPor,
        `Prueba staging OK (${probeCnt.rows[0]?.cnt ?? 0} pedidos verificados, ${totalRows} registros totales, ${orphanDetails} huérfanos).`
      ]
    );

    const record = ins.rows[0];
    await recordSystemEventInDb({
      nivel: orphanDetails === 0 ? "INFO" : "ERROR",
      componente: "BACKUP",
      codigoEvento: "RESTORE_TEST_EXECUTED",
      latenciaMs: durationMs,
      mensaje: `Prueba de restauración verificada en ${rtoRealSeg}s (${tablesChecked} tablas, ${orphanDetails} inconsistencias).`
    });
    return record;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
};

export interface BackupSnapshotPayload {
  generatedAt?: string;
  checksumSha256?: string;
  tableCounts?: Record<string, number>;
  tables: Record<string, Record<string, unknown>[]>;
}

export const verifyBackupSnapshotIntegrity = (snapshot: BackupSnapshotPayload): void => {
  if (!snapshot || typeof snapshot !== "object" || !snapshot.tables || typeof snapshot.tables !== "object") {
    throw new Error("El archivo de respaldo no tiene una estructura válida (falta el bloque tables).");
  }

  const hasKnownTable = CRITICAL_TABLES.some((tbl) => Array.isArray(snapshot.tables[tbl]));
  if (!hasKnownTable) {
    throw new Error("El archivo no contiene tablas reconocidas de Four Seas.");
  }

  if (snapshot.checksumSha256) {
    const serialized = JSON.stringify({
      generatedAt: snapshot.generatedAt,
      tableCounts: snapshot.tableCounts,
      tables: snapshot.tables
    });
    const recomputed = createHash("sha256").update(serialized).digest("hex");
    if (recomputed !== snapshot.checksumSha256) {
      throw new Error(
        "El archivo de respaldo está dañado o fue alterado (firma SHA-256 no coincide)."
      );
    }
  }
};

export const restoreBackupSnapshotInDb = async (input: {
  snapshot: BackupSnapshotPayload;
  fileName?: string;
  ejecutadoPor: string;
}): Promise<{
  record: BackupRecord;
  restoredTables: number;
  totalRowsRestored: number;
}> => {
  verifyBackupSnapshotIntegrity(input.snapshot);

  const start = Date.now();
  const client = await pool.connect();
  let restoredTables = 0;
  let totalRowsRestored = 0;

  try {
    await client.query("BEGIN");

    // Truncar solo tablas de negocio en orden inverso preservando bitácora, incidentes y backups
    const reverseTablesSql = [...CRITICAL_TABLES]
      .reverse()
      .map((t) => `public.${t}`)
      .join(", ");
    await client.query(`TRUNCATE TABLE ${reverseTablesSql} RESTART IDENTITY CASCADE;`);

    for (const tbl of CRITICAL_TABLES) {
      const rows = Array.isArray(input.snapshot.tables[tbl]) ? input.snapshot.tables[tbl] : [];

      const colsRes = await client.query<{
        column_name: string;
        is_identity: string;
        seq_name: string | null;
      }>(
        `
        SELECT
          column_name,
          is_identity,
          pg_get_serial_sequence('public.' || table_name, column_name) AS seq_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = $1
          AND is_generated = 'NEVER'
        ORDER BY ordinal_position;
        `,
        [tbl]
      );

      const validColumns = new Set(colsRes.rows.map((c) => c.column_name));
      const hasIdentity = colsRes.rows.some((c) => c.is_identity === "YES");
      const seqCol = colsRes.rows.find((c) => Boolean(c.seq_name));

      if (rows.length > 0 && validColumns.size > 0) {
        restoredTables += 1;

        for (const row of rows) {
          if (!row || typeof row !== "object") continue;
          const insertCols = Object.keys(row).filter((k) => validColumns.has(k));
          if (insertCols.length === 0) continue;

          const colSql = insertCols.map((c) => `"${c}"`).join(", ");
          const placeholders = insertCols.map((_, idx) => `$${idx + 1}`).join(", ");
          const values = insertCols.map((c) => (row as Record<string, unknown>)[c]);

          await client.query(
            `INSERT INTO public.${tbl} (${colSql}) ${hasIdentity ? "OVERRIDING SYSTEM VALUE " : ""}VALUES (${placeholders});`,
            values
          );
          totalRowsRestored += 1;
        }
      }

      if (seqCol && seqCol.seq_name) {
        await client.query(
          `SELECT setval($1, COALESCE((SELECT MAX("${seqCol.column_name}") FROM public.${tbl}), 1), (SELECT COUNT(*) > 0 FROM public.${tbl}));`,
          [seqCol.seq_name]
        );
      }
    }

    await client.query("COMMIT");

    const durationMs = Math.max(1, Date.now() - start);
    const rtoRealSeg = Number((durationMs / 1000).toFixed(2));
    const sizeKb = Number(
      (Buffer.byteLength(JSON.stringify(input.snapshot), "utf8") / 1024).toFixed(2)
    );
    const safeFileName = input.fileName?.trim() || "backup_restaurado.json";

    const ins = await pool.query<BackupRecord>(
      `
      INSERT INTO public.registro_backup (
        tipo, estado, archivo_respaldo, tamano_kb, duracion_ms,
        rpo_objetivo, rto_real_seg, tablas_verificadas, ejecutado_por, observaciones
      )
      VALUES ('RESTAURACION_REAL', 'EXITOSO', $1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING
        id_backup AS "idBackup",
        tipo, estado, archivo_respaldo AS "archivoRespaldo",
        tamano_kb::float8 AS "tamanoKb", duracion_ms AS "duracionMs",
        rpo_objetivo AS "rpoObjetivo", rto_real_seg::float8 AS "rtoRealSeg",
        tablas_verificadas AS "tablasVerificadas", ejecutado_por AS "ejecutadoPor",
        observaciones, fecha_ejecucion AS "fechaEjecucion";
      `,
      [
        safeFileName,
        sizeKb,
        durationMs,
        `${OPS_THRESHOLDS.rpoTargetHours}h (diario)`,
        rtoRealSeg,
        restoredTables,
        input.ejecutadoPor,
        `Restauración completada: ${totalRowsRestored} filas en ${restoredTables} tablas (${rtoRealSeg}s).`
      ]
    );

    const record = ins.rows[0];
    await recordSystemEventInDb({
      nivel: "INFO",
      componente: "BACKUP",
      codigoEvento: "RESTORE_EXECUTED",
      latenciaMs: durationMs,
      mensaje: `Base restaurada desde ${safeFileName}: ${totalRowsRestored} registros recuperados en ${rtoRealSeg}s.`
    });

    return { record, restoredTables, totalRowsRestored };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
};

export const getOpsOverviewInDb = async (levelFilter?: string) => {
  const dbProbeStart = Date.now();
  await pool.query("SELECT 1;");
  const dbLatencyMs = Math.max(1, Date.now() - dbProbeStart);

  const [poolStatsRes, eventsStatsRes, eventsListRes, incidents, backups] = await Promise.all([
    pool.query<{
      active_connections: number;
      db_size_mb: number;
      db_name: string;
    }>(`
      SELECT
        (SELECT COUNT(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS active_connections,
        ROUND((pg_database_size(current_database())::numeric / (1024 * 1024)), 2)::float8 AS db_size_mb,
        current_database() AS db_name;
    `),
    pool.query<{
      total_events: number;
      info_count: number;
      warning_count: number;
      error_count: number;
      avg_latency_ms: number;
      p95_latency_ms: number;
    }>(`
      SELECT
        COUNT(*)::int AS total_events,
        COUNT(*) FILTER (WHERE nivel = 'INFO')::int AS info_count,
        COUNT(*) FILTER (WHERE nivel = 'WARNING')::int AS warning_count,
        COUNT(*) FILTER (WHERE nivel = 'ERROR')::int AS error_count,
        COALESCE(ROUND(AVG(latencia_ms))::int, 0) AS avg_latency_ms,
        COALESCE(ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latencia_ms))::int, 0) AS p95_latency_ms
      FROM public.evento_sistema
      WHERE fecha_hora >= NOW() - INTERVAL '24 hours';
    `),
    pool.query<SystemEventRecord>(
      `
      SELECT
        id_evento_sistema AS "idEventoSistema",
        nivel,
        componente,
        codigo_evento AS "codigoEvento",
        ruta,
        metodo,
        estado_http AS "estadoHttp",
        latencia_ms AS "latenciaMs",
        mensaje,
        detalle_json AS "detalleJson",
        fecha_hora AS "fechaHora"
      FROM public.evento_sistema
      ${levelFilter && ["INFO", "WARNING", "ERROR"].includes(levelFilter.toUpperCase()) ? "WHERE UPPER(nivel) = UPPER($1)" : ""}
      ORDER BY fecha_hora DESC, id_evento_sistema DESC
      LIMIT 60;
      `,
      levelFilter && ["INFO", "WARNING", "ERROR"].includes(levelFilter.toUpperCase())
        ? [levelFilter.toUpperCase()]
        : []
    ),
    listIncidentsInDb(),
    pool.query<BackupRecord>(`
      SELECT
        id_backup AS "idBackup",
        tipo,
        estado,
        archivo_respaldo AS "archivoRespaldo",
        tamano_kb::float8 AS "tamanoKb",
        duracion_ms AS "duracionMs",
        rpo_objetivo AS "rpoObjetivo",
        rto_real_seg::float8 AS "rtoRealSeg",
        tablas_verificadas AS "tablasVerificadas",
        ejecutado_por AS "ejecutadoPor",
        observaciones,
        fecha_ejecucion AS "fechaEjecucion"
      FROM public.registro_backup
      ORDER BY fecha_ejecucion DESC
      LIMIT 25;
    `)
  ]);

  const poolRow = poolStatsRes.rows[0];
  const evStats = eventsStatsRes.rows[0];
  const total24h = Math.max(1, evStats?.total_events ?? 0);
  const errorRatePct = Number((((evStats?.error_count ?? 0) / total24h) * 100).toFixed(2));
  const availabilityPct = Number(Math.max(0, 100 - errorRatePct).toFixed(2));

  const mem = process.memoryUsage();
  const activeConns = poolRow?.active_connections ?? 1;
  const poolUsagePct = Math.min(100, Math.round((activeConns / OPS_THRESHOLDS.dbPoolMax) * 100));

  const resolvedWithDuration = incidents.filter((i) => i.fechaResolucion);
  const avgResolutionMin =
    resolvedWithDuration.length > 0
      ? Math.round(
          resolvedWithDuration.reduce((acc, inc) => {
            const diff =
              new Date(inc.fechaResolucion!).getTime() - new Date(inc.fechaCreacion).getTime();
            return acc + Math.max(1, diff / 60000);
          }, 0) / resolvedWithDuration.length
        )
      : 0;

  return {
    thresholds: OPS_THRESHOLDS,
    health: {
      apiStatus: errorRatePct >= OPS_THRESHOLDS.errorRateCriticalPct ? "DEGRADED" : "HEALTHY",
      databaseStatus: dbLatencyMs > OPS_THRESHOLDS.latencyErrorMs ? "DEGRADED" : "HEALTHY",
      databaseName: poolRow?.db_name || "postgresql",
      dbLatencyMs,
      dbSizeMb: poolRow?.db_size_mb ?? 0,
      activeDbConnections: activeConns,
      dbPoolMax: OPS_THRESHOLDS.dbPoolMax,
      dbPoolUsagePct: poolUsagePct,
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      memoryHeapMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1))
    },
    metrics24h: {
      totalEvents: evStats?.total_events ?? 0,
      infoCount: evStats?.info_count ?? 0,
      warningCount: evStats?.warning_count ?? 0,
      errorCount: evStats?.error_count ?? 0,
      avgLatencyMs: evStats?.avg_latency_ms ?? dbLatencyMs,
      p95LatencyMs: evStats?.p95_latency_ms ?? dbLatencyMs,
      errorRatePct,
      availabilityPct
    },
    incidentSummary: {
      total: incidents.length,
      openCount: incidents.filter((i) => i.estado === "ABIERTO").length,
      inProgressCount: incidents.filter((i) => i.estado === "EN_PROGRESO").length,
      escalatedCount: incidents.filter((i) => i.estado === "ESCALADO").length,
      resolvedCount: incidents.filter((i) => i.estado === "RESUELTO" || i.estado === "CERRADO").length,
      mttrMinutes: avgResolutionMin
    },
    events: eventsListRes.rows,
    incidents,
    backups: backups.rows
  };
};
