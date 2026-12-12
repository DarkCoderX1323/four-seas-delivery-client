import { Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import {
  createIncidentInDb,
  getOpsOverviewInDb,
  OPS_THRESHOLDS,
  recordSystemEventInDb,
  restoreBackupSnapshotInDb,
  runLogicalBackupInDb,
  runRestoreVerificationInDb,
  updateIncidentInDb,
  type BackupSnapshotPayload,
  type IncidentPriority,
  type IncidentStatus,
  type SystemEventLevel
} from "../repositories/ops.repository";

export const getOpsOverviewController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const level = typeof req.query.level === "string" ? req.query.level : undefined;
    const overview = await getOpsOverviewInDb(level);
    return res.status(200).json({ status: "success", data: overview });
  } catch (error) {
    console.error("Error loading ops overview:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo consultar el estado operativo del sistema"
    });
  }
};

export const postOpsHealthCheckController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const overview = await getOpsOverviewInDb();
    const { dbLatencyMs, dbPoolUsagePct } = overview.health;
    const level: SystemEventLevel =
      dbLatencyMs > OPS_THRESHOLDS.latencyErrorMs
        ? "ERROR"
        : dbLatencyMs > OPS_THRESHOLDS.latencyWarningMs || dbPoolUsagePct >= OPS_THRESHOLDS.dbPoolWarningPct
          ? "WARNING"
          : "INFO";

    await recordSystemEventInDb({
      nivel: level,
      componente: "HEALTHCHECK",
      codigoEvento: "MANUAL_HEALTH_PROBE",
      ruta: "/api/ops/health-check",
      metodo: "POST",
      estadoHttp: 200,
      latenciaMs: dbLatencyMs,
      mensaje: `Sondeo manual ejecutado por ${req.authUser?.nombreCompleto || "Admin"}: BD ${dbLatencyMs}ms · Pool ${dbPoolUsagePct}%`
    });

    const refreshed = await getOpsOverviewInDb();
    return res.status(200).json({ status: "success", data: refreshed });
  } catch (error) {
    console.error("Error executing health check:", error);
    await recordSystemEventInDb({
      nivel: "ERROR",
      componente: "HEALTHCHECK",
      codigoEvento: "HEALTH_PROBE_FAILED",
      mensaje: "Fallo al ejecutar sondeo de salud contra PostgreSQL"
    });
    return res.status(503).json({
      status: "error",
      message: "Fallo en la verificación de salud de base de datos"
    });
  }
};

export const createOpsEventController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const nivelRaw = String(req.body?.nivel || "INFO").toUpperCase();
    const nivel: SystemEventLevel =
      nivelRaw === "ERROR" || nivelRaw === "WARNING" ? nivelRaw : "INFO";
    const componente = String(req.body?.componente || "OPERACION");
    const codigoEvento = String(req.body?.codigoEvento || "MANUAL_EVENT");
    const mensaje = String(req.body?.mensaje || "").trim();

    if (!mensaje) {
      return res.status(400).json({
        status: "error",
        message: "El mensaje del evento es obligatorio"
      });
    }

    const created = await recordSystemEventInDb({
      nivel,
      componente,
      codigoEvento,
      mensaje,
      latenciaMs: typeof req.body?.latenciaMs === "number" ? req.body.latenciaMs : null,
      detalleJson: req.body?.detalleJson ?? { actor: req.authUser?.nombreUsuario || "admin" }
    });

    return res.status(201).json({ status: "success", data: created });
  } catch (error) {
    console.error("Error recording system event:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo registrar el evento del sistema"
    });
  }
};

export const createIncidentController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const titulo = String(req.body?.titulo || "").trim();
    const descripcion = String(req.body?.descripcion || "").trim();
    if (!titulo || !descripcion) {
      return res.status(400).json({
        status: "error",
        message: "Título y descripción del incidente son obligatorios"
      });
    }

    const validPriorities: IncidentPriority[] = ["P1_CRITICA", "P2_ALTA", "P3_MEDIA", "P4_BAJA"];
    const prioridadRaw = String(req.body?.prioridad || "P3_MEDIA").toUpperCase() as IncidentPriority;
    const prioridad = validPriorities.includes(prioridadRaw) ? prioridadRaw : "P3_MEDIA";

    const created = await createIncidentInDb({
      titulo,
      descripcion,
      categoria: req.body?.categoria,
      prioridad,
      responsable: req.body?.responsable,
      nivelEscalamiento: req.body?.nivelEscalamiento,
      reportadoPor: req.authUser?.nombreCompleto || req.authUser?.nombreUsuario
    });

    return res.status(201).json({ status: "success", data: created });
  } catch (error) {
    console.error("Error creating incident:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo crear el ticket de incidente"
    });
  }
};

export const updateIncidentController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const idIncidente = Number(req.params.id);
    if (!Number.isInteger(idIncidente) || idIncidente <= 0) {
      return res.status(400).json({ status: "error", message: "ID de incidente inválido" });
    }

    const validStatuses: IncidentStatus[] = ["ABIERTO", "EN_PROGRESO", "ESCALADO", "RESUELTO", "CERRADO"];
    const estadoRaw = req.body?.estado ? String(req.body.estado).toUpperCase() : undefined;
    const estado = estadoRaw && validStatuses.includes(estadoRaw as IncidentStatus)
      ? (estadoRaw as IncidentStatus)
      : undefined;

    const validPriorities: IncidentPriority[] = ["P1_CRITICA", "P2_ALTA", "P3_MEDIA", "P4_BAJA"];
    const prioRaw = req.body?.prioridad ? String(req.body.prioridad).toUpperCase() : undefined;
    const prioridad = prioRaw && validPriorities.includes(prioRaw as IncidentPriority)
      ? (prioRaw as IncidentPriority)
      : undefined;

    const updated = await updateIncidentInDb(idIncidente, {
      estado,
      prioridad,
      nivelEscalamiento: req.body?.nivelEscalamiento,
      responsable: req.body?.responsable,
      resolucion: req.body?.resolucion,
      evidenciaTexto: req.body?.evidenciaTexto
    });

    if (!updated) {
      return res.status(404).json({ status: "error", message: "Incidente no encontrado" });
    }

    return res.status(200).json({ status: "success", data: updated });
  } catch (error) {
    console.error("Error updating incident:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo actualizar el incidente"
    });
  }
};

export const runBackupController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.authUser?.nombreCompleto || req.authUser?.nombreUsuario || "Administrador";
    const result = await runLogicalBackupInDb(actor);
    return res.status(201).json({ status: "success", data: result });
  } catch (error) {
    console.error("Error running logical backup:", error);
    await recordSystemEventInDb({
      nivel: "ERROR",
      componente: "BACKUP",
      codigoEvento: "BACKUP_FAILED",
      mensaje: "Error al generar copia de respaldo de base de datos"
    });
    return res.status(500).json({
      status: "error",
      message: "No se pudo generar el respaldo de base de datos"
    });
  }
};

export const runRestoreTestController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.authUser?.nombreCompleto || req.authUser?.nombreUsuario || "Administrador";
    const record = await runRestoreVerificationInDb(actor);
    return res.status(201).json({ status: "success", data: record });
  } catch (error) {
    console.error("Error running restore test:", error);
    await recordSystemEventInDb({
      nivel: "ERROR",
      componente: "BACKUP",
      codigoEvento: "RESTORE_TEST_FAILED",
      mensaje: "Fallo en prueba de verificación/restauración"
    });
    return res.status(500).json({
      status: "error",
      message: "No se pudo completar la prueba de restauración"
    });
  }
};

export const restoreBackupController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.authUser?.nombreCompleto || req.authUser?.nombreUsuario || "Administrador";
    const snapshot = (req.body?.snapshot || req.body) as BackupSnapshotPayload;
    const fileName = typeof req.body?.fileName === "string" ? req.body.fileName : undefined;

    const result = await restoreBackupSnapshotInDb({
      snapshot,
      fileName,
      ejecutadoPor: actor
    });

    return res.status(200).json({ status: "success", data: result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo restaurar la copia de seguridad";
    console.error("Error restoring backup snapshot:", error);
    await recordSystemEventInDb({
      nivel: "ERROR",
      componente: "BACKUP",
      codigoEvento: "RESTORE_FAILED",
      mensaje: `Error al restaurar copia de seguridad: ${message}`
    });
    const isValidationError =
      message.includes("estructura") ||
      message.includes("reconocidas") ||
      message.includes("SHA-256");
    return res.status(isValidationError ? 400 : 500).json({
      status: "error",
      message
    });
  }
};
