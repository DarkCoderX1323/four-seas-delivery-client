-- ==========================================================
-- MIGRACIÓN 007: Monitoreo de Eventos TI, Gestión de Incidentes
-- y Evidencias de Backups / Restauración (Capítulo 5)
-- ==========================================================

-- 1. Log estructurado de eventos y alertas del sistema (INFO / WARNING / ERROR)
CREATE TABLE IF NOT EXISTS public.evento_sistema (
    id_evento_sistema BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nivel VARCHAR(15) NOT NULL DEFAULT 'INFO',
    componente VARCHAR(40) NOT NULL DEFAULT 'API',
    codigo_evento VARCHAR(60) NOT NULL,
    ruta VARCHAR(200),
    metodo VARCHAR(12),
    estado_http INTEGER,
    latencia_ms INTEGER,
    mensaje TEXT NOT NULL,
    detalle_json TEXT,
    fecha_hora TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_evento_sistema_nivel
        CHECK (nivel IN ('INFO', 'WARNING', 'ERROR'))
);

CREATE INDEX IF NOT EXISTS idx_evento_sistema_fecha
    ON public.evento_sistema(fecha_hora DESC);

CREATE INDEX IF NOT EXISTS idx_evento_sistema_nivel
    ON public.evento_sistema(nivel);

-- 2. Registro formal de incidentes operativos y TI (Tickets & Escalamiento)
CREATE TABLE IF NOT EXISTS public.incidente_operativo (
    id_incidente BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(24) NOT NULL UNIQUE,
    titulo VARCHAR(180) NOT NULL,
    descripcion TEXT NOT NULL,
    categoria VARCHAR(40) NOT NULL DEFAULT 'APLICACION',
    prioridad VARCHAR(24) NOT NULL DEFAULT 'P3_MEDIA',
    estado VARCHAR(24) NOT NULL DEFAULT 'ABIERTO',
    responsable VARCHAR(120) NOT NULL DEFAULT 'Soporte N1 Four Seas',
    nivel_escalamiento VARCHAR(30) NOT NULL DEFAULT 'N1_SOPORTE',
    sla_minutos INTEGER NOT NULL DEFAULT 240,
    reportado_por VARCHAR(120) NOT NULL DEFAULT 'Administrador General',
    resolucion TEXT,
    evidencia_texto TEXT,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_resolucion TIMESTAMPTZ,

    CONSTRAINT chk_incidente_prioridad
        CHECK (prioridad IN ('P1_CRITICA', 'P2_ALTA', 'P3_MEDIA', 'P4_BAJA')),

    CONSTRAINT chk_incidente_estado
        CHECK (estado IN ('ABIERTO', 'EN_PROGRESO', 'ESCALADO', 'RESUELTO', 'CERRADO'))
);

CREATE INDEX IF NOT EXISTS idx_incidente_estado
    ON public.incidente_operativo(estado);

-- 3. Registro de backups ejecutados y pruebas de restauración (BCP / DRP)
CREATE TABLE IF NOT EXISTS public.registro_backup (
    id_backup BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo VARCHAR(32) NOT NULL DEFAULT 'BACKUP_COMPLETO',
    estado VARCHAR(20) NOT NULL DEFAULT 'EXITOSO',
    archivo_respaldo VARCHAR(200) NOT NULL,
    tamano_kb NUMERIC(10,2) NOT NULL DEFAULT 0,
    duracion_ms INTEGER NOT NULL DEFAULT 0,
    rpo_objetivo VARCHAR(40) NOT NULL DEFAULT '24 horas (diario)',
    rto_real_seg NUMERIC(10,2) NOT NULL DEFAULT 0,
    tablas_verificadas INTEGER NOT NULL DEFAULT 0,
    ejecutado_por VARCHAR(120) NOT NULL DEFAULT 'Sistema',
    observaciones TEXT,
    fecha_ejecucion TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_registro_backup_tipo
        CHECK (tipo IN ('BACKUP_COMPLETO', 'SNAPSHOT_BD', 'PRUEBA_RESTAURACION', 'RESTAURACION_REAL')),

    CONSTRAINT chk_registro_backup_estado
        CHECK (estado IN ('EXITOSO', 'FALLIDO'))
);

CREATE INDEX IF NOT EXISTS idx_registro_backup_fecha
    ON public.registro_backup(fecha_ejecucion DESC);
