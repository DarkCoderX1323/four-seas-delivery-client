import pool from "../config/database";

export interface AuthUserProfile {
  idUsuario: string;
  nombreUsuario: string;
  nombreCompleto: string;
  email: string | null;
  authProvider: string;
  rol: string;
  activo: boolean;
  telefono: string | null;
  direccion: string | null;
  distrito: string | null;
  puntosAcumulados?: number;
  codigoReferido?: string | null;
}

interface AuthUserWithPassword extends AuthUserProfile {
  passwordHash: string;
}

export const findAuthUserByUsernameOrEmail = async (
  identifier: string
): Promise<AuthUserWithPassword | null> => {
  const query = `
    SELECT
      u.id_usuario AS "idUsuario",
      u.nombre_usuario AS "nombreUsuario",
      u.nombre_completo AS "nombreCompleto",
      u.email,
      u.auth_provider AS "authProvider",
      u.rol,
      u.activo,
      u.password_hash AS "passwordHash",
      COALESCE(u.puntos_acumulados, 0)::int AS "puntosAcumulados",
      u.codigo_referido AS "codigoReferido",
      c.telefono,
      c.direccion,
      c.distrito
    FROM public.usuario u
    LEFT JOIN public.cliente c ON c.id_usuario = u.id_usuario
    WHERE LOWER(u.nombre_usuario) = LOWER($1)
       OR LOWER(u.email) = LOWER($1)
    LIMIT 1;
  `;

  const result = await pool.query<AuthUserWithPassword>(query, [identifier]);
  return result.rows[0] ?? null;
};

export const findAuthProfileById = async (
  idUsuario: number
): Promise<AuthUserProfile | null> => {
  const query = `
    SELECT
      u.id_usuario AS "idUsuario",
      u.nombre_usuario AS "nombreUsuario",
      u.nombre_completo AS "nombreCompleto",
      u.email,
      u.auth_provider AS "authProvider",
      u.rol,
      u.activo,
      COALESCE(u.puntos_acumulados, 0)::int AS "puntosAcumulados",
      u.codigo_referido AS "codigoReferido",
      c.telefono,
      c.direccion,
      c.distrito
    FROM public.usuario u
    LEFT JOIN public.cliente c ON c.id_usuario = u.id_usuario
    WHERE u.id_usuario = $1
    LIMIT 1;
  `;

  const result = await pool.query<AuthUserProfile>(query, [idUsuario]);
  return result.rows[0] ?? null;
};

export const findUserByReferralCode = async (
  codigoReferido: string
): Promise<number | null> => {
  const res = await pool.query<{ id_usuario: number }>(
    `SELECT id_usuario FROM public.usuario WHERE UPPER(codigo_referido) = UPPER($1) LIMIT 1;`,
    [codigoReferido.trim()]
  );
  return res.rows[0]?.id_usuario ?? null;
};

export const createClientAccount = async (data: {
  nombreUsuario: string;
  nombreCompleto: string;
  email: string;
  authProvider: "LOCAL" | "GMAIL";
  passwordHash: string;
  telefono: string;
  direccion: string;
  distrito: string;
  referidoPorId?: number | null;
}): Promise<AuthUserProfile> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const initialPoints = data.referidoPorId ? 5 : 0;
    const userRes = await client.query<{
      idUsuario: string;
      nombreUsuario: string;
      nombreCompleto: string;
      email: string | null;
      authProvider: string;
      rol: string;
      activo: boolean;
      puntosAcumulados: number;
    }>(
      `
      INSERT INTO public.usuario (
        nombre_usuario,
        nombre_completo,
        email,
        auth_provider,
        rol,
        password_hash,
        puntos_acumulados,
        referido_por_id
      )
      VALUES ($1, $2, $3, $4, 'CLIENTE', $5, $6, $7)
      RETURNING
        id_usuario AS "idUsuario",
        nombre_usuario AS "nombreUsuario",
        nombre_completo AS "nombreCompleto",
        email,
        auth_provider AS "authProvider",
        rol,
        activo,
        COALESCE(puntos_acumulados, 0)::int AS "puntosAcumulados";
      `,
      [
        data.nombreUsuario,
        data.nombreCompleto,
        data.email,
        data.authProvider,
        data.passwordHash,
        initialPoints,
        data.referidoPorId ?? null
      ]
    );

    const userRow = userRes.rows[0];
    const cleanPrefix =
      data.nombreUsuario.replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase() || "CLI";
    const codigoReferido = `FS-${userRow.idUsuario}-${cleanPrefix}`;

    await client.query(
      `UPDATE public.usuario SET codigo_referido = $2 WHERE id_usuario = $1;`,
      [userRow.idUsuario, codigoReferido]
    );

    const existingCli = await client.query<{ id_cliente: number }>(
      `SELECT id_cliente FROM public.cliente WHERE id_usuario = $1 LIMIT 1;`,
      [userRow.idUsuario]
    );

    if (existingCli.rows[0]) {
      await client.query(
        `
        UPDATE public.cliente
        SET nombre = $2, email = $3, telefono = $4, direccion = $5, distrito = $6
        WHERE id_cliente = $1;
        `,
        [
          existingCli.rows[0].id_cliente,
          data.nombreCompleto,
          data.email,
          data.telefono,
          data.direccion,
          data.distrito
        ]
      );
    } else {
      await client.query(
        `
        INSERT INTO public.cliente (
          id_usuario,
          nombre,
          email,
          telefono,
          direccion,
          distrito
        )
        VALUES ($1, $2, $3, $4, $5, $6);
        `,
        [
          userRow.idUsuario,
          data.nombreCompleto,
          data.email,
          data.telefono,
          data.direccion,
          data.distrito
        ]
      );
    }

    await client.query("COMMIT");

    return {
      ...userRow,
      codigoReferido,
      telefono: data.telefono,
      direccion: data.direccion,
      distrito: data.distrito
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const updateUserProfile = async (
  idUsuario: number,
  data: {
    nombreCompleto: string;
    email?: string | null;
    telefono: string;
    direccion: string;
    distrito: string;
  }
): Promise<AuthUserProfile | null> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const userRes = await client.query<{
      idUsuario: string;
      nombreUsuario: string;
      nombreCompleto: string;
      email: string | null;
      authProvider: string;
      rol: string;
      activo: boolean;
    }>(
      `
      UPDATE public.usuario
      SET
        nombre_completo = $2,
        email = COALESCE($3, email)
      WHERE id_usuario = $1
      RETURNING
        id_usuario AS "idUsuario",
        nombre_usuario AS "nombreUsuario",
        nombre_completo AS "nombreCompleto",
        email,
        auth_provider AS "authProvider",
        rol,
        activo;
      `,
      [idUsuario, data.nombreCompleto, data.email ?? null]
    );

    if (userRes.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }

    const existingClient = await client.query(
      `SELECT id_cliente FROM public.cliente WHERE id_usuario = $1 LIMIT 1;`,
      [idUsuario]
    );

    if (existingClient.rowCount && existingClient.rowCount > 0) {
      await client.query(
        `
        UPDATE public.cliente
        SET nombre = $2, email = COALESCE($3, email), telefono = $4, direccion = $5, distrito = $6
        WHERE id_usuario = $1;
        `,
        [
          idUsuario,
          data.nombreCompleto,
          data.email ?? null,
          data.telefono,
          data.direccion,
          data.distrito
        ]
      );
    } else {
      await client.query(
        `
        INSERT INTO public.cliente (id_usuario, nombre, email, telefono, direccion, distrito)
        VALUES ($1, $2, $3, $4, $5, $6);
        `,
        [
          idUsuario,
          data.nombreCompleto,
          data.email ?? null,
          data.telefono,
          data.direccion,
          data.distrito
        ]
      );
    }

    await client.query("COMMIT");

    return {
      ...userRes.rows[0],
      telefono: data.telefono,
      direccion: data.direccion,
      distrito: data.distrito
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const touchUserActivity = async (
  idUsuario: number,
  markLogin = false
): Promise<void> => {
  await pool.query(
    `
    UPDATE public.usuario
    SET
      ultima_actividad = CURRENT_TIMESTAMP,
      ultimo_acceso = CASE WHEN $2 THEN CURRENT_TIMESTAMP ELSE ultimo_acceso END
    WHERE id_usuario = $1;
    `,
    [idUsuario, markLogin]
  );
};

export interface ClientTraceabilityRecord {
  idUsuario: string;
  nombreUsuario: string;
  nombreCompleto: string;
  email: string | null;
  telefono: string | null;
  distrito: string | null;
  puntosAcumulados: number;
  codigoReferido: string | null;
  fechaRegistro: string;
  ultimoAcceso: string | null;
  ultimaActividad: string | null;
  isOnline: boolean;
  totalOrders: number;
  paidOrders: number;
  totalSpent: number;
}

export const findClientsTraceability = async (): Promise<ClientTraceabilityRecord[]> => {
  const result = await pool.query<ClientTraceabilityRecord>(
    `
    SELECT
      u.id_usuario AS "idUsuario",
      u.nombre_usuario AS "nombreUsuario",
      u.nombre_completo AS "nombreCompleto",
      u.email,
      c.telefono,
      c.distrito,
      COALESCE(u.puntos_acumulados, 0)::int AS "puntosAcumulados",
      u.codigo_referido AS "codigoReferido",
      u.fecha_registro AS "fechaRegistro",
      u.ultimo_acceso AS "ultimoAcceso",
      u.ultima_actividad AS "ultimaActividad",
      (u.ultima_actividad IS NOT NULL AND u.ultima_actividad >= NOW() - INTERVAL '2 minutes') AS "isOnline",
      COUNT(p.id_pedido)::int AS "totalOrders",
      COUNT(p.id_pedido) FILTER (WHERE p.estado = 'ENTREGADO' AND p.pago_confirmado = TRUE)::int AS "paidOrders",
      COALESCE(SUM(p.total) FILTER (WHERE p.estado = 'ENTREGADO' AND p.pago_confirmado = TRUE), 0)::float8 AS "totalSpent"
    FROM public.usuario u
    LEFT JOIN public.cliente c ON c.id_usuario = u.id_usuario
    LEFT JOIN public.pedido p ON p.id_usuario_cliente = u.id_usuario
    WHERE u.rol = 'CLIENTE'
    GROUP BY u.id_usuario, c.telefono, c.distrito
    ORDER BY "totalOrders" DESC, "totalSpent" DESC, u.fecha_registro DESC;
    `
  );
  return result.rows;
};
