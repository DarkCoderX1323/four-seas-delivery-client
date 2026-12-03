-- ==========================================================
-- MIGRACIÓN 001: Aislamiento de pedidos por cliente,
-- confirmación de pago, no entrega con evidencia y boletas
-- ==========================================================

-- 1. Usuario: soporte para rol CLIENTE, nombre_usuario y activo
ALTER TABLE public.usuario
  ADD COLUMN IF NOT EXISTS nombre_usuario VARCHAR(80),
  ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.usuario
SET nombre_usuario = LOWER(REGEXP_REPLACE(nombre_completo, '[^a-zA-Z0-9]+', '_', 'g')) || '_' || id_usuario
WHERE nombre_usuario IS NULL;

ALTER TABLE public.usuario
  ALTER COLUMN nombre_usuario SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_usuario_nombre_usuario'
  ) THEN
    ALTER TABLE public.usuario ADD CONSTRAINT uq_usuario_nombre_usuario UNIQUE (nombre_usuario);
  END IF;
END $$;

ALTER TABLE public.usuario DROP CONSTRAINT IF EXISTS chk_usuario_rol;
ALTER TABLE public.usuario ADD CONSTRAINT chk_usuario_rol
  CHECK (rol IN ('ADMINISTRADOR', 'RECEPCION', 'COCINA', 'MOTORIZADO', 'CLIENTE'));

-- 2. Cliente: vínculo con usuario y distrito
ALTER TABLE public.cliente
  ADD COLUMN IF NOT EXISTS id_usuario BIGINT,
  ADD COLUMN IF NOT EXISTS distrito VARCHAR(100) NOT NULL DEFAULT 'San Isidro';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_cliente_usuario'
  ) THEN
    ALTER TABLE public.cliente
      ADD CONSTRAINT fk_cliente_usuario
      FOREIGN KEY (id_usuario) REFERENCES public.usuario(id_usuario) ON DELETE SET NULL;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_cliente_usuario_unique
  ON public.cliente(id_usuario) WHERE id_usuario IS NOT NULL;

-- 3. Pedido: propietario cliente, confirmación real de pago y no entrega
ALTER TABLE public.pedido
  ADD COLUMN IF NOT EXISTS id_usuario_cliente BIGINT,
  ADD COLUMN IF NOT EXISTS referencia_entrega VARCHAR(250),
  ADD COLUMN IF NOT EXISTS distrito_entrega VARCHAR(100) NOT NULL DEFAULT 'San Isidro',
  ADD COLUMN IF NOT EXISTS subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS comentarios TEXT,
  ADD COLUMN IF NOT EXISTS pago_confirmado BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS pago_confirmado_por VARCHAR(150),
  ADD COLUMN IF NOT EXISTS fecha_pago_confirmado TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS motivo_no_entrega VARCHAR(200),
  ADD COLUMN IF NOT EXISTS detalle_no_entrega TEXT,
  ADD COLUMN IF NOT EXISTS evidencia_foto TEXT,
  ADD COLUMN IF NOT EXISTS evidencia_nombre VARCHAR(255);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_pedido_usuario_cliente'
  ) THEN
    ALTER TABLE public.pedido
      ADD CONSTRAINT fk_pedido_usuario_cliente
      FOREIGN KEY (id_usuario_cliente) REFERENCES public.usuario(id_usuario) ON DELETE RESTRICT;
  END IF;
END $$;

ALTER TABLE public.pedido DROP CONSTRAINT IF EXISTS chk_pedido_estado;
ALTER TABLE public.pedido ADD CONSTRAINT chk_pedido_estado
  CHECK (estado IN (
    'PENDIENTE',
    'EN_PREPARACION',
    'LISTO_PARA_ENTREGA',
    'EN_CAMINO',
    'ENTREGADO',
    'NO_ENTREGADO',
    'CANCELADO'
  ));

CREATE INDEX IF NOT EXISTS idx_pedido_usuario_cliente
  ON public.pedido(id_usuario_cliente);

-- 4. Comprobante: serie/número oficial
ALTER TABLE public.comprobante
  ADD COLUMN IF NOT EXISTS serie_numero VARCHAR(30);

CREATE UNIQUE INDEX IF NOT EXISTS idx_comprobante_serie_numero
  ON public.comprobante(serie_numero) WHERE serie_numero IS NOT NULL;

-- 5. Historial de estados: soporte para NO_ENTREGADO, nota y evidencia
ALTER TABLE public.pedido_estado_historial
  ADD COLUMN IF NOT EXISTS nota TEXT,
  ADD COLUMN IF NOT EXISTS evidencia_foto TEXT,
  ADD COLUMN IF NOT EXISTS evidencia_nombre VARCHAR(255);

ALTER TABLE public.pedido_estado_historial DROP CONSTRAINT IF EXISTS chk_historial_estado_nuevo;
ALTER TABLE public.pedido_estado_historial ADD CONSTRAINT chk_historial_estado_nuevo
  CHECK (estado_nuevo IN (
    'PENDIENTE',
    'EN_PREPARACION',
    'LISTO_PARA_ENTREGA',
    'EN_CAMINO',
    'ENTREGADO',
    'NO_ENTREGADO',
    'CANCELADO'
  ));

ALTER TABLE public.pedido_estado_historial DROP CONSTRAINT IF EXISTS chk_historial_estado_anterior;
ALTER TABLE public.pedido_estado_historial ADD CONSTRAINT chk_historial_estado_anterior
  CHECK (
    estado_anterior IS NULL OR estado_anterior IN (
      'PENDIENTE',
      'EN_PREPARACION',
      'LISTO_PARA_ENTREGA',
      'EN_CAMINO',
      'ENTREGADO',
      'NO_ENTREGADO',
      'CANCELADO'
    )
  );
