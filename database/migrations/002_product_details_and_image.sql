-- ==========================================================
-- MIGRACIÓN 002: Soporte para descripción e imagen de platos
-- ==========================================================

ALTER TABLE public.producto
  ADD COLUMN IF NOT EXISTS descripcion VARCHAR(300),
  ADD COLUMN IF NOT EXISTS imagen TEXT;
