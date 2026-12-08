-- ==========================================================
-- MIGRACIÓN 005: Embudo de conversión en vivo, sesiones de
-- visitantes, promociones/cupones, puntos y referidos
-- ==========================================================

-- 1. Sesiones en tiempo real (visitantes y usuarios logueados)
CREATE TABLE IF NOT EXISTS public.sesion_visita (
    session_id VARCHAR(100) PRIMARY KEY,
    id_usuario BIGINT REFERENCES public.usuario(id_usuario) ON DELETE SET NULL,
    nombre_visitante VARCHAR(120) NOT NULL DEFAULT 'Visitante Anónimo',
    rol VARCHAR(30) NOT NULL DEFAULT 'VISITANTE',
    etapa_actual VARCHAR(40) NOT NULL DEFAULT 'CARTA',
    items_carrito INTEGER NOT NULL DEFAULT 0,
    monto_carrito NUMERIC(10,2) NOT NULL DEFAULT 0,
    distrito VARCHAR(100),
    ultima_actividad TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_inicio TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sesion_visita_actividad
    ON public.sesion_visita(ultima_actividad);

-- 2. Eventos de embudo y fricciones de compra
CREATE TABLE IF NOT EXISTS public.evento_embudo (
    id_evento BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id VARCHAR(100) NOT NULL,
    id_usuario BIGINT,
    tipo_evento VARCHAR(50) NOT NULL,
    detalle TEXT,
    distrito VARCHAR(100),
    monto NUMERIC(10,2),
    fecha_hora TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_evento_embudo_fecha
    ON public.evento_embudo(fecha_hora);

CREATE INDEX IF NOT EXISTS idx_evento_embudo_tipo
    ON public.evento_embudo(tipo_evento);

-- 3. Promociones y cupones de recuperación
CREATE TABLE IF NOT EXISTS public.promocion (
    id_promocion BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(40) NOT NULL UNIQUE,
    titulo VARCHAR(150) NOT NULL,
    tipo VARCHAR(30) NOT NULL DEFAULT 'DESCUENTO_FIJO',
    nombre_plato VARCHAR(150),
    valor NUMERIC(10,2) NOT NULL,
    publico_objetivo VARCHAR(40) NOT NULL DEFAULT 'TODOS',
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    usos INTEGER NOT NULL DEFAULT 0,
    ingresos_recuperados NUMERIC(10,2) NOT NULL DEFAULT 0,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. Fidelización (puntos) y referidos en usuario y pedido
ALTER TABLE public.usuario
    ADD COLUMN IF NOT EXISTS puntos_acumulados INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS codigo_referido VARCHAR(30),
    ADD COLUMN IF NOT EXISTS referido_por_id BIGINT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_usuario_codigo_referido
    ON public.usuario(UPPER(codigo_referido)) WHERE codigo_referido IS NOT NULL;

ALTER TABLE public.pedido
    ADD COLUMN IF NOT EXISTS codigo_promocion VARCHAR(40),
    ADD COLUMN IF NOT EXISTS descuento NUMERIC(10,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS puntos_canjeados INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS descuento_puntos NUMERIC(10,2) NOT NULL DEFAULT 0;
