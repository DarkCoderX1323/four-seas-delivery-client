import pool from "./database";

let schemaPromise: Promise<void> | null = null;

async function safeQuery(sql: string, label: string): Promise<void> {
  try {
    await pool.query(sql);
  } catch (err) {
    console.error(`[ensureSchema] Falló el paso obligatorio (${label}):`, err);
    throw err;
  }
}

async function applySchema(): Promise<void> {
  // 1. Asegurar tabla y columnas de usuario (migraciones 001, 003, 004)
  await safeQuery(
    `
    ALTER TABLE public.usuario
      ADD COLUMN IF NOT EXISTS nombre_usuario VARCHAR(80),
      ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS email VARCHAR(160),
      ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(20) NOT NULL DEFAULT 'LOCAL',
      ADD COLUMN IF NOT EXISTS fecha_registro TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ADD COLUMN IF NOT EXISTS ultimo_acceso TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS ultima_actividad TIMESTAMPTZ;
    `,
    "usuario.columns"
  );

  await safeQuery(
    `
    UPDATE public.usuario
    SET nombre_usuario = LOWER(REGEXP_REPLACE(nombre_completo, '[^a-zA-Z0-9]+', '_', 'g')) || '_' || id_usuario
    WHERE nombre_usuario IS NULL OR LENGTH(TRIM(nombre_usuario)) = 0;
    `,
    "usuario.backfill_username"
  );

  await safeQuery(
    `
    CREATE UNIQUE INDEX IF NOT EXISTS idx_usuario_nombre_usuario_unique
      ON public.usuario(LOWER(nombre_usuario)) WHERE nombre_usuario IS NOT NULL;
    `,
    "usuario.idx_nombre_usuario"
  );

  await safeQuery(
    `
    CREATE UNIQUE INDEX IF NOT EXISTS idx_usuario_email_unique
      ON public.usuario(LOWER(email)) WHERE email IS NOT NULL;
    `,
    "usuario.idx_email"
  );

  await safeQuery(
    `
    CREATE INDEX IF NOT EXISTS idx_usuario_ultima_actividad
      ON public.usuario(ultima_actividad);
    `,
    "usuario.idx_actividad"
  );

  // Eliminar cualquier CHECK constraint previo en usuario.rol o usuario.auth_provider (sin importar su nombre autogenerado)
  await safeQuery(
    `
    DO $$
    DECLARE r RECORD;
    BEGIN
      FOR r IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.usuario'::regclass
          AND contype = 'c'
          AND (
            pg_get_constraintdef(oid) ILIKE '%rol%'
            OR pg_get_constraintdef(oid) ILIKE '%auth_provider%'
          )
      LOOP
        EXECUTE format('ALTER TABLE public.usuario DROP CONSTRAINT IF EXISTS %I', r.conname);
      END LOOP;
    END $$;
    `,
    "usuario.drop_old_checks"
  );

  await safeQuery(
    `
    ALTER TABLE public.usuario ADD CONSTRAINT chk_usuario_provider
      CHECK (auth_provider IN ('LOCAL', 'GMAIL'));
    `,
    "usuario.chk_provider"
  );

  await safeQuery(
    `
    ALTER TABLE public.usuario ADD CONSTRAINT chk_usuario_rol
      CHECK (rol IN ('ADMINISTRADOR', 'RECEPCION', 'COCINA', 'MOTORIZADO', 'CLIENTE'));
    `,
    "usuario.chk_rol"
  );

  // 2. Cliente vinculado a usuario
  await safeQuery(
    `
    ALTER TABLE public.cliente
      ADD COLUMN IF NOT EXISTS id_usuario BIGINT,
      ADD COLUMN IF NOT EXISTS email VARCHAR(160),
      ADD COLUMN IF NOT EXISTS distrito VARCHAR(100) NOT NULL DEFAULT 'San Isidro';
    `,
    "cliente.columns"
  );

  await safeQuery(
    `
    CREATE UNIQUE INDEX IF NOT EXISTS idx_cliente_usuario_unique
      ON public.cliente(id_usuario) WHERE id_usuario IS NOT NULL;
    `,
    "cliente.idx_usuario"
  );

  // 3. Producto
  await safeQuery(
    `
    ALTER TABLE public.producto
      ADD COLUMN IF NOT EXISTS descripcion VARCHAR(300),
      ADD COLUMN IF NOT EXISTS imagen TEXT;
    `,
    "producto.columns"
  );

  // 4. Pedido
  await safeQuery(
    `
    ALTER TABLE public.pedido
      ADD COLUMN IF NOT EXISTS id_usuario_cliente BIGINT,
      ADD COLUMN IF NOT EXISTS referencia_entrega VARCHAR(250),
      ADD COLUMN IF NOT EXISTS distrito_entrega VARCHAR(100) NOT NULL DEFAULT 'San Isidro',
      ADD COLUMN IF NOT EXISTS email_cliente VARCHAR(160),
      ADD COLUMN IF NOT EXISTS subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS costo_envio NUMERIC(10,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS comentarios TEXT,
      ADD COLUMN IF NOT EXISTS pago_confirmado BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS pago_confirmado_por VARCHAR(150),
      ADD COLUMN IF NOT EXISTS fecha_pago_confirmado TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS motivo_no_entrega VARCHAR(200),
      ADD COLUMN IF NOT EXISTS detalle_no_entrega TEXT,
      ADD COLUMN IF NOT EXISTS evidencia_foto TEXT,
      ADD COLUMN IF NOT EXISTS evidencia_nombre VARCHAR(255);
    `,
    "pedido.columns"
  );

  await safeQuery(
    `
    CREATE INDEX IF NOT EXISTS idx_pedido_usuario_cliente
      ON public.pedido(id_usuario_cliente);
    `,
    "pedido.idx_cliente"
  );

  await safeQuery(
    `
    DO $$
    DECLARE r RECORD;
    BEGIN
      FOR r IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.pedido'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%estado%'
      LOOP
        EXECUTE format('ALTER TABLE public.pedido DROP CONSTRAINT IF EXISTS %I', r.conname);
      END LOOP;
    END $$;
    `,
    "pedido.drop_old_checks"
  );

  await safeQuery(
    `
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
    `,
    "pedido.chk_estado"
  );

  // 5. Comprobante
  await safeQuery(
    `
    ALTER TABLE public.comprobante
      ADD COLUMN IF NOT EXISTS serie_numero VARCHAR(30),
      ADD COLUMN IF NOT EXISTS enviado_correo BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS correo_destino VARCHAR(160),
      ADD COLUMN IF NOT EXISTS fecha_envio_correo TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS reenvios_correo INTEGER NOT NULL DEFAULT 0;
    `,
    "comprobante.columns"
  );

  await safeQuery(
    `
    CREATE UNIQUE INDEX IF NOT EXISTS idx_comprobante_serie_numero
      ON public.comprobante(serie_numero) WHERE serie_numero IS NOT NULL;
    `,
    "comprobante.idx_serie"
  );

  // 6. Historial de estados
  await safeQuery(
    `
    ALTER TABLE public.pedido_estado_historial
      ADD COLUMN IF NOT EXISTS nota TEXT,
      ADD COLUMN IF NOT EXISTS evidencia_foto TEXT,
      ADD COLUMN IF NOT EXISTS evidencia_nombre VARCHAR(255);
    `,
    "historial.columns"
  );

  await safeQuery(
    `
    DO $$
    DECLARE r RECORD;
    BEGIN
      FOR r IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.pedido_estado_historial'::regclass
          AND contype = 'c'
          AND (
            pg_get_constraintdef(oid) ILIKE '%estado_nuevo%'
            OR pg_get_constraintdef(oid) ILIKE '%estado_anterior%'
          )
      LOOP
        EXECUTE format('ALTER TABLE public.pedido_estado_historial DROP CONSTRAINT IF EXISTS %I', r.conname);
      END LOOP;
    END $$;
    `,
    "historial.drop_old_checks"
  );

  await safeQuery(
    `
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
    `,
    "historial.chk_nuevo"
  );

  await safeQuery(
    `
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
    `,
    "historial.chk_anterior"
  );

  // 7. Metadatos de zonas administrados desde el panel.
  // Se agregan columnas sin eliminar ni alterar los registros existentes.
  await safeQuery(
    `
    ALTER TABLE public.zona_delivery
      ADD COLUMN IF NOT EXISTS tiempo_estimado VARCHAR(40) NOT NULL DEFAULT '35 - 50 min',
      ADD COLUMN IF NOT EXISTS pedido_minimo NUMERIC(10,2) NOT NULL DEFAULT 0;
    `,
    "zona_delivery.columns"
  );

  // 8. Asignación persistente de motorizado. La FK es nullable para
  // conservar todos los pedidos existentes sin asignación.
  await safeQuery(
    `
    ALTER TABLE public.pedido
      ADD COLUMN IF NOT EXISTS id_motorizado BIGINT;
    `,
    "pedido.id_motorizado"
  );

  await safeQuery(
    `
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_pedido_motorizado'
          AND conrelid = 'public.pedido'::regclass
      ) THEN
        ALTER TABLE public.pedido
          ADD CONSTRAINT fk_pedido_motorizado
          FOREIGN KEY (id_motorizado)
          REFERENCES public.usuario(id_usuario)
          ON DELETE SET NULL;
      END IF;
    END $$;
    `,
    "pedido.fk_motorizado"
  );

  // 9. Configuración global de delivery compartida entre administración y clientes.
  await safeQuery(
    `
    CREATE TABLE IF NOT EXISTS public.configuracion_delivery (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      umbral_envio_gratis NUMERIC(10,2) NOT NULL DEFAULT 80.00,
      actualizado_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO public.configuracion_delivery (id, umbral_envio_gratis)
    VALUES (1, 80.00)
    ON CONFLICT (id) DO NOTHING;
    `,
    "configuracion_delivery.table"
  );

  // 7. No crear ni restablecer cuentas con credenciales predeterminadas.
  // Las cuentas del personal se gestionan desde el panel administrativo.
  // Se conservan intactos todos los usuarios existentes.

}

export const ensureSchemaReady = async (): Promise<void> => {
  if (!schemaPromise) {
    schemaPromise = applySchema().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;
};
