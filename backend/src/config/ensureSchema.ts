import bcrypt from "bcryptjs";
import pool from "./database";

let schemaPromise: Promise<void> | null = null;

async function safeQuery(sql: string, label: string): Promise<void> {
  try {
    await pool.query(sql);
  } catch (err) {
    console.warn(`[ensureSchema] Paso omitido (${label}):`, err instanceof Error ? err.message : err);
  }
}

async function applySchemaAndSeed(): Promise<void> {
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

  // 3B. Zonas de delivery y configuración de tienda (migración 005)
  await safeQuery(
    `
    ALTER TABLE public.zona_delivery
      ADD COLUMN IF NOT EXISTS tiempo_estimado VARCHAR(60) NOT NULL DEFAULT '30 - 45 min',
      ADD COLUMN IF NOT EXISTS pedido_minimo NUMERIC(10,2) NOT NULL DEFAULT 20.00;
    `,
    "zona_delivery.columns"
  );

  await safeQuery(
    `
    CREATE TABLE IF NOT EXISTS public.configuracion_tienda (
      clave VARCHAR(60) PRIMARY KEY,
      valor TEXT NOT NULL,
      actualizado_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    `,
    "configuracion_tienda.table"
  );

  await safeQuery(
    `
    INSERT INTO public.configuracion_tienda (clave, valor)
    VALUES
      ('free_delivery_threshold', '80'),
      ('is_store_open', 'true'),
      ('closed_reason', 'Cocina en pausa operativa por alta demanda de pedidos. Reanudamos la atención en breve.')
    ON CONFLICT (clave) DO NOTHING;
    `,
    "configuracion_tienda.seed"
  );

  await safeQuery(
    `
    INSERT INTO public.zona_delivery (nombre, tarifa, tiempo_estimado, pedido_minimo, activa)
    SELECT v.nombre, v.tarifa, v.tiempo_estimado, v.pedido_minimo, TRUE
    FROM (
      VALUES
        ('San Borja (Sede Principal)', 4.00::NUMERIC(10,2), '25 - 35 min', 20.00::NUMERIC(10,2)),
        ('Surquillo', 5.00::NUMERIC(10,2), '25 - 35 min', 25.00::NUMERIC(10,2)),
        ('San Isidro', 5.50::NUMERIC(10,2), '30 - 40 min', 25.00::NUMERIC(10,2)),
        ('Miraflores', 5.50::NUMERIC(10,2), '30 - 45 min', 30.00::NUMERIC(10,2)),
        ('Santiago de Surco', 6.00::NUMERIC(10,2), '35 - 45 min', 30.00::NUMERIC(10,2)),
        ('La Victoria', 5.50::NUMERIC(10,2), '30 - 45 min', 25.00::NUMERIC(10,2)),
        ('Lince', 6.00::NUMERIC(10,2), '35 - 50 min', 30.00::NUMERIC(10,2)),
        ('Jesús María', 6.50::NUMERIC(10,2), '40 - 50 min', 35.00::NUMERIC(10,2)),
        ('Magdalena del Mar', 7.00::NUMERIC(10,2), '40 - 55 min', 35.00::NUMERIC(10,2)),
        ('San Miguel', 7.50::NUMERIC(10,2), '45 - 60 min', 40.00::NUMERIC(10,2))
    ) AS v(nombre, tarifa, tiempo_estimado, pedido_minimo)
    WHERE NOT EXISTS (SELECT 1 FROM public.zona_delivery);
    `,
    "zona_delivery.seed"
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

  // 7. Embudo en vivo, sesiones de visitantes, promociones y fidelización (migración 005)
  await safeQuery(
    `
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
    `,
    "sesion_visita.table"
  );

  await safeQuery(
    `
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
    `,
    "evento_embudo.table"
  );

  await safeQuery(
    `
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
    `,
    "promocion.table"
  );

  await safeQuery(
    `
    ALTER TABLE public.usuario
      ADD COLUMN IF NOT EXISTS puntos_acumulados INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS codigo_referido VARCHAR(30),
      ADD COLUMN IF NOT EXISTS referido_por_id BIGINT;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_usuario_codigo_referido
      ON public.usuario(UPPER(codigo_referido)) WHERE codigo_referido IS NOT NULL;
    UPDATE public.usuario
      SET codigo_referido = 'FS-' || id_usuario || '-' || UPPER(SUBSTRING(REGEXP_REPLACE(nombre_usuario, '[^a-zA-Z0-9]', '', 'g'), 1, 3))
      WHERE codigo_referido IS NULL;
    `,
    "usuario.loyalty_columns"
  );

  await safeQuery(
    `
    ALTER TABLE public.pedido
      ADD COLUMN IF NOT EXISTS codigo_promocion VARCHAR(40),
      ADD COLUMN IF NOT EXISTS descuento NUMERIC(10,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS puntos_canjeados INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS descuento_puntos NUMERIC(10,2) NOT NULL DEFAULT 0;
    `,
    "pedido.promo_columns"
  );

  // Promociones iniciales listas para campañas WhatsApp
  await safeQuery(
    `
    INSERT INTO public.promocion (codigo, titulo, tipo, nombre_plato, valor, publico_objetivo, activa)
    VALUES
      ('TAYPA18', 'Oferta Reactivación: Taypa de S/ 22 a S/ 18', 'PLATO_PRECIO', 'Taypa', 18.00, 'INACTIVOS', TRUE),
      ('VUELVE5', 'Bono S/ 5.00 para tu próximo pedido', 'DESCUENTO_FIJO', NULL, 5.00, 'NUNCA_PIDIERON', TRUE)
    ON CONFLICT (codigo) DO NOTHING;
    `,
    "promocion.seed"
  );

  // 8. Monitoreo de Eventos TI, Incidentes y Backups (migración 007)
  await safeQuery(
    `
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
      fecha_hora TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_evento_sistema_fecha ON public.evento_sistema(fecha_hora DESC);
    CREATE INDEX IF NOT EXISTS idx_evento_sistema_nivel ON public.evento_sistema(nivel);
    `,
    "evento_sistema.table"
  );

  await safeQuery(
    `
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
      fecha_resolucion TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_incidente_estado ON public.incidente_operativo(estado);
    `,
    "incidente_operativo.table"
  );

  await safeQuery(
    `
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
      fecha_ejecucion TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_registro_backup_fecha ON public.registro_backup(fecha_ejecucion DESC);
    `,
    "registro_backup.table"
  );

  // Sembrar línea base de incidentes históricos reales del proyecto si la tabla está vacía
  await safeQuery(
    `
    INSERT INTO public.incidente_operativo (
      codigo, titulo, descripcion, categoria, prioridad, estado, responsable,
      nivel_escalamiento, sla_minutos, reportado_por, resolucion, evidencia_texto,
      fecha_resolucion
    )
    SELECT * FROM (
      VALUES
        (
          'INC-0001',
          'Error 404 al recargar subrutas SPA en Vercel',
          'Al recargar directamente /admin o /cliente/pedidos en producción Vercel devolvía 404 por falta de regla rewrite.',
          'INFRAESTRUCTURA',
          'P2_ALTA',
          'CERRADO',
          'Ingeniería Frontend (N2)',
          'N2_BACKEND',
          60,
          'Administrador General',
          'Se configuró frontend/vercel.json con rewrite SPA excluyendo /api/*.',
          'Commit 44e2031 verificado con HTTP 200 en producción.',
          CURRENT_TIMESTAMP - INTERVAL '4 days'
        ),
        (
          'INC-0002',
          'Rechazo SSL y bloqueo de arranque al conectar PostgreSQL cloud',
          'El backend en Render requería soporte de DATABASE_URL con SSL y ejecución idempotente de migraciones al iniciar.',
          'BASE_DE_DATOS',
          'P1_CRITICA',
          'CERRADO',
          'Administrador de BD (N3)',
          'N3_INFRA_DB',
          15,
          'Operador Técnico',
          'Se actualizó database.ts para DATABASE_URL + SSL y ensureSchema.ts con sincronización automática por petición.',
          'Commits cc2d8ce y 2b58f97; /api/health retorna 200 healthy.',
          CURRENT_TIMESTAMP - INTERVAL '3 days'
        ),
        (
          'INC-0003',
          'Acceso administrador unificado y consistencia RBAC',
          'Validación estricta de endpoints de zonas, usuarios y asignación de motorizados según rol autenticado.',
          'SEGURIDAD',
          'P2_ALTA',
          'RESUELTO',
          'Equipo Backend (N2)',
          'N2_BACKEND',
          60,
          'Administrador General',
          'Protección con requireAuth/requireRole verificada en 5 pruebas unitarias automatizadas.',
          'Commit 824a148 y suite backend/tests/business-rules.test.ts (5/5 pass).',
          CURRENT_TIMESTAMP - INTERVAL '1 day'
        )
    ) AS seed(
      codigo, titulo, descripcion, categoria, prioridad, estado, responsable,
      nivel_escalamiento, sla_minutos, reportado_por, resolucion, evidencia_texto,
      fecha_resolucion
    )
    WHERE NOT EXISTS (SELECT 1 FROM public.incidente_operativo);
    `,
    "incidente_operativo.seed"
  );

  // 7. Sembrar cuentas iniciales por rol sin depender de ON CONFLICT
  const defaultHash = await bcrypt.hash("12345678", 10);
  const seedAccounts = [
    {
      nombreUsuario: "admin",
      nombreCompleto: "Administrador General",
      email: "admin@fourseas.pe",
      rol: "ADMINISTRADOR",
      telefono: "987654321",
      direccion: "Local Principal Four Seas",
      distrito: "San Isidro"
    },
    {
      nombreUsuario: "recepcion",
      nombreCompleto: "Mariana Wong",
      email: "recepcion@fourseas.pe",
      rol: "RECEPCION",
      telefono: "987111222",
      direccion: "Local Four Seas",
      distrito: "San Isidro"
    },
    {
      nombreUsuario: "cocina",
      nombreCompleto: "Chef Kenji Lau",
      email: "cocina@fourseas.pe",
      rol: "COCINA",
      telefono: "987333444",
      direccion: "Estación Central de Wok",
      distrito: "San Isidro"
    },
    {
      nombreUsuario: "motorizado",
      nombreCompleto: "Pedro Quispe",
      email: "motorizado@fourseas.pe",
      rol: "MOTORIZADO",
      telefono: "987555666",
      direccion: "Flota de Reparto",
      distrito: "San Isidro"
    },
    {
      nombreUsuario: "cliente_frecuente",
      nombreCompleto: "Cliente_frecuente",
      email: "cliente_frecuente@gmail.com",
      rol: "CLIENTE",
      telefono: "999888777",
      direccion: "Av. Conquistadores 450, San Isidro",
      distrito: "San Isidro"
    }
  ];

  for (const acc of seedAccounts) {
    try {
      const existing = await pool.query<{ id_usuario: number }>(
        `
        SELECT id_usuario
        FROM public.usuario
        WHERE LOWER(nombre_usuario) = LOWER($1)
           OR (email IS NOT NULL AND LOWER(email) = LOWER($2))
        LIMIT 1;
        `,
        [acc.nombreUsuario, acc.email]
      );

      let userId: number | null = existing.rows[0]?.id_usuario ?? null;

      if (!userId) {
        const inserted = await pool.query<{ id_usuario: number }>(
          `
          INSERT INTO public.usuario (
            nombre_usuario,
            nombre_completo,
            email,
            auth_provider,
            rol,
            password_hash
          )
          VALUES ($1, $2, $3, 'LOCAL', $4, $5)
          RETURNING id_usuario;
          `,
          [acc.nombreUsuario, acc.nombreCompleto, acc.email, acc.rol, defaultHash]
        );
        userId = inserted.rows[0]?.id_usuario ?? null;
      } else if (acc.nombreUsuario === "admin") {
        // Garantizar que el acceso rápido de Administrador ('admin') funcione con 12345678
        await pool.query(
          `
          UPDATE public.usuario
          SET
            password_hash = $2,
            rol = 'ADMINISTRADOR',
            activo = TRUE,
            email = COALESCE(email, $3)
          WHERE id_usuario = $1;
          `,
          [userId, defaultHash, acc.email]
        );
      }

      if (acc.rol === "CLIENTE" && userId) {
        const existingCli = await pool.query<{ id_cliente: number }>(
          `SELECT id_cliente FROM public.cliente WHERE id_usuario = $1 LIMIT 1;`,
          [userId]
        );
        if (existingCli.rows.length === 0) {
          await pool.query(
            `
            INSERT INTO public.cliente (id_usuario, nombre, email, telefono, direccion, distrito)
            VALUES ($1, $2, $3, $4, $5, $6);
            `,
            [userId, acc.nombreCompleto, acc.email, acc.telefono, acc.direccion, acc.distrito]
          );
        }
      }
    } catch (err) {
      console.warn(
        `[ensureSchema] Seed omitido (${acc.nombreUsuario}):`,
        err instanceof Error ? err.message : err
      );
    }
  }
}

export const ensureSchemaReady = async (): Promise<void> => {
  if (!schemaPromise) {
    schemaPromise = applySchemaAndSeed().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;
};
