import api from "./api";

export type SystemEventLevel = "INFO" | "WARNING" | "ERROR";
export type IncidentPriority = "P1_CRITICA" | "P2_ALTA" | "P3_MEDIA" | "P4_BAJA";
export type IncidentStatus = "ABIERTO" | "EN_PROGRESO" | "ESCALADO" | "RESUELTO" | "CERRADO";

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

export interface OpsOverviewPayload {
  thresholds: {
    latencyWarningMs: number;
    latencyErrorMs: number;
    dbPoolMax: number;
    dbPoolWarningPct: number;
    errorRateWarningPct: number;
    errorRateCriticalPct: number;
    rpoTargetHours: number;
    rtoTargetMinutes: number;
  };
  health: {
    apiStatus: string;
    databaseStatus: string;
    databaseName: string;
    dbLatencyMs: number;
    dbSizeMb: number;
    activeDbConnections: number;
    dbPoolMax: number;
    dbPoolUsagePct: number;
    uptimeSeconds: number;
    memoryRssMb: number;
    memoryHeapMb: number;
  };
  metrics24h: {
    totalEvents: number;
    infoCount: number;
    warningCount: number;
    errorCount: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    errorRatePct: number;
    availabilityPct: number;
  };
  incidentSummary: {
    total: number;
    openCount: number;
    inProgressCount: number;
    escalatedCount: number;
    resolvedCount: number;
    mttrMinutes: number;
  };
  events: SystemEventRecord[];
  incidents: IncidentRecord[];
  backups: BackupRecord[];
}

export const getOpsOverviewApi = async (level?: string): Promise<OpsOverviewPayload> => {
  const params = level && level !== "TODOS" ? { level } : undefined;
  const res = await api.get<{ data: OpsOverviewPayload }>("/api/ops/overview", { params });
  return res.data.data;
};

export const runHealthCheckApi = async (): Promise<OpsOverviewPayload> => {
  const res = await api.post<{ data: OpsOverviewPayload }>("/api/ops/health-check");
  return res.data.data;
};

export const createOpsEventApi = async (payload: {
  nivel: SystemEventLevel;
  componente: string;
  codigoEvento: string;
  mensaje: string;
  latenciaMs?: number;
}): Promise<SystemEventRecord> => {
  const res = await api.post<{ data: SystemEventRecord }>("/api/ops/events", payload);
  return res.data.data;
};

export const createIncidentApi = async (payload: {
  titulo: string;
  descripcion: string;
  categoria: string;
  prioridad: IncidentPriority;
  responsable: string;
  nivelEscalamiento: string;
}): Promise<IncidentRecord> => {
  const res = await api.post<{ data: IncidentRecord }>("/api/ops/incidents", payload);
  return res.data.data;
};

export const updateIncidentApi = async (
  idIncidente: number,
  updates: {
    estado?: IncidentStatus;
    prioridad?: IncidentPriority;
    nivelEscalamiento?: string;
    responsable?: string;
    resolucion?: string;
    evidenciaTexto?: string;
  }
): Promise<IncidentRecord> => {
  const res = await api.patch<{ data: IncidentRecord }>(`/api/ops/incidents/${idIncidente}`, updates);
  return res.data.data;
};

export const runBackupSnapshotApi = async (): Promise<{
  record: BackupRecord;
  snapshot: {
    generatedAt: string;
    checksumSha256: string;
    tableCounts: Record<string, number>;
    tables: Record<string, unknown[]>;
  };
}> => {
  const res = await api.post("/api/ops/backups/snapshot");
  return res.data.data;
};

export const runRestoreTestApi = async (): Promise<BackupRecord> => {
  const res = await api.post<{ data: BackupRecord }>("/api/ops/backups/restore-test");
  return res.data.data;
};

export interface BackupRestoreResult {
  record: BackupRecord;
  restoredTables: number;
  totalRowsRestored: number;
}

export const restoreBackupSnapshotApi = async (payload: {
  fileName: string;
  snapshot: unknown;
}): Promise<BackupRestoreResult> => {
  const res = await api.post<{ data: BackupRestoreResult }>("/api/ops/backups/restore", payload);
  return res.data.data;
};
