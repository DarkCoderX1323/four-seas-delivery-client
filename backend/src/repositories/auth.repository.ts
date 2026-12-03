import pool from "../config/database";

export interface AuthUserProfile {
  idUsuario: string;
  nombreUsuario: string;
  nombreCompleto: string;
  rol: string;
  activo: boolean;
  telefono: string | null;
  direccion: string | null;
  distrito: string | null;
}

interface AuthUserWithPassword extends AuthUserProfile {
  passwordHash: string;
}

export const findAuthUserByUsername = async (
  username: string
): Promise<AuthUserWithPassword | null> => {
  const query = `
    SELECT
      u.id_usuario AS "idUsuario",
      u.nombre_usuario AS "nombreUsuario",
      u.nombre_completo AS "nombreCompleto",
      u.rol,
      u.activo,
      u.password_hash AS "passwordHash",
      c.telefono,
      c.direccion,
      c.distrito
    FROM public.usuario u
    LEFT JOIN public.cliente c ON c.id_usuario = u.id_usuario
    WHERE LOWER(u.nombre_usuario) = LOWER($1)
    LIMIT 1;
  `;

  const result = await pool.query<AuthUserWithPassword>(query, [username]);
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
      u.rol,
      u.activo,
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

export const createClientAccount = async (data: {
  nombreUsuario: string;
  nombreCompleto: string;
  passwordHash: string;
  telefono: string;
  direccion: string;
  distrito: string;
}): Promise<AuthUserProfile> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const userRes = await client.query<{
      idUsuario: string;
      nombreUsuario: string;
      nombreCompleto: string;
      rol: string;
      activo: boolean;
    }>(
      `
      INSERT INTO public.usuario (
        nombre_usuario,
        nombre_completo,
        rol,
        password_hash
      )
      VALUES ($1, $2, 'CLIENTE', $3)
      RETURNING
        id_usuario AS "idUsuario",
        nombre_usuario AS "nombreUsuario",
        nombre_completo AS "nombreCompleto",
        rol,
        activo;
      `,
      [data.nombreUsuario, data.nombreCompleto, data.passwordHash]
    );

    const userRow = userRes.rows[0];

    await client.query(
      `
      INSERT INTO public.cliente (
        id_usuario,
        nombre,
        telefono,
        direccion,
        distrito
      )
      VALUES ($1, $2, $3, $4, $5);
      `,
      [
        userRow.idUsuario,
        data.nombreCompleto,
        data.telefono,
        data.direccion,
        data.distrito
      ]
    );

    await client.query("COMMIT");

    return {
      ...userRow,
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
      rol: string;
      activo: boolean;
    }>(
      `
      UPDATE public.usuario
      SET nombre_completo = $2
      WHERE id_usuario = $1
      RETURNING
        id_usuario AS "idUsuario",
        nombre_usuario AS "nombreUsuario",
        nombre_completo AS "nombreCompleto",
        rol,
        activo;
      `,
      [idUsuario, data.nombreCompleto]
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
        SET nombre = $2, telefono = $3, direccion = $4, distrito = $5
        WHERE id_usuario = $1;
        `,
        [
          idUsuario,
          data.nombreCompleto,
          data.telefono,
          data.direccion,
          data.distrito
        ]
      );
    } else {
      await client.query(
        `
        INSERT INTO public.cliente (id_usuario, nombre, telefono, direccion, distrito)
        VALUES ($1, $2, $3, $4, $5);
        `,
        [
          idUsuario,
          data.nombreCompleto,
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
