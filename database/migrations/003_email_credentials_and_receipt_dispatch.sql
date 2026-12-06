-- ==========================================================
-- MIGRACIÓN 003: Credenciales con correo/Gmail y envío de
-- Boleta Electrónica por correo al confirmar pago
-- ==========================================================

-- 1. Usuario: correo electrónico y proveedor de autenticación
ALTER TABLE public.usuario
  ADD COLUMN IF NOT EXISTS email VARCHAR(160),
  ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(20) NOT NULL DEFAULT 'LOCAL';

CREATE UNIQUE INDEX IF NOT EXISTS idx_usuario_email_unique
  ON public.usuario(LOWER(email)) WHERE email IS NOT NULL;

ALTER TABLE public.usuario DROP CONSTRAINT IF EXISTS chk_usuario_provider;
ALTER TABLE public.usuario ADD CONSTRAINT chk_usuario_provider
  CHECK (auth_provider IN ('LOCAL', 'GMAIL'));

-- 2. Cliente: correo electrónico
ALTER TABLE public.cliente
  ADD COLUMN IF NOT EXISTS email VARCHAR(160);

-- 3. Pedido: correo destino para envío de boleta
ALTER TABLE public.pedido
  ADD COLUMN IF NOT EXISTS email_cliente VARCHAR(160);

-- 4. Comprobante: trazabilidad de envío y reenvío por correo
ALTER TABLE public.comprobante
  ADD COLUMN IF NOT EXISTS enviado_correo BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS correo_destino VARCHAR(160),
  ADD COLUMN IF NOT EXISTS fecha_envio_correo TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reenvios_correo INTEGER NOT NULL DEFAULT 0;
