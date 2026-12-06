-- ==========================================================
-- MIGRACIÓN 004: Trazabilidad de clientes, sesiones activas
-- y analítica para campañas por WhatsApp
-- ==========================================================

ALTER TABLE public.usuario
  ADD COLUMN IF NOT EXISTS fecha_registro TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS ultimo_acceso TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ultima_actividad TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_usuario_ultima_actividad
  ON public.usuario(ultima_actividad);
