import pool from "../config/database";

export type PromoKind = "PLATO_PRECIO" | "DESCUENTO_FIJO" | "PORCENTAJE";

export interface PromoRecord {
  idPromocion: string;
  codigo: string;
  titulo: string;
  tipo: PromoKind;
  nombrePlato: string | null;
  valor: number;
  publicoObjetivo: string;
  activa: boolean;
  usos: number;
  ingresosRecuperados: number;
  fechaCreacion: string;
}

export const findPromos = async (onlyActive = false): Promise<PromoRecord[]> => {
  const result = await pool.query<PromoRecord>(
    `
    SELECT
      id_promocion::text AS "idPromocion",
      codigo,
      titulo,
      tipo,
      nombre_plato AS "nombrePlato",
      valor::float8 AS valor,
      publico_objetivo AS "publicoObjetivo",
      activa,
      usos::int AS usos,
      ingresos_recuperados::float8 AS "ingresosRecuperados",
      fecha_creacion AS "fechaCreacion"
    FROM public.promocion
    WHERE ($1::boolean = FALSE OR activa = TRUE)
    ORDER BY activa DESC, fecha_creacion DESC;
    `,
    [onlyActive]
  );
  return result.rows;
};

export const findPromoByCode = async (codigo: string): Promise<PromoRecord | null> => {
  const result = await pool.query<PromoRecord>(
    `
    SELECT
      id_promocion::text AS "idPromocion",
      codigo,
      titulo,
      tipo,
      nombre_plato AS "nombrePlato",
      valor::float8 AS valor,
      publico_objetivo AS "publicoObjetivo",
      activa,
      usos::int AS usos,
      ingresos_recuperados::float8 AS "ingresosRecuperados",
      fecha_creacion AS "fechaCreacion"
    FROM public.promocion
    WHERE UPPER(codigo) = UPPER($1)
      AND activa = TRUE
    LIMIT 1;
    `,
    [codigo.trim()]
  );
  return result.rows[0] ?? null;
};

export const createPromo = async (input: {
  codigo: string;
  titulo: string;
  tipo: PromoKind;
  nombrePlato?: string;
  valor: number;
  publicoObjetivo?: string;
}): Promise<PromoRecord> => {
  const result = await pool.query<PromoRecord>(
    `
    INSERT INTO public.promocion (
      codigo,
      titulo,
      tipo,
      nombre_plato,
      valor,
      publico_objetivo,
      activa
    )
    VALUES ($1, $2, $3, $4, $5, $6, TRUE)
    RETURNING
      id_promocion::text AS "idPromocion",
      codigo,
      titulo,
      tipo,
      nombre_plato AS "nombrePlato",
      valor::float8 AS valor,
      publico_objetivo AS "publicoObjetivo",
      activa,
      usos::int AS usos,
      ingresos_recuperados::float8 AS "ingresosRecuperados",
      fecha_creacion AS "fechaCreacion";
    `,
    [
      input.codigo.trim().toUpperCase(),
      input.titulo.trim(),
      input.tipo,
      input.nombrePlato?.trim() || null,
      Number(input.valor.toFixed(2)),
      input.publicoObjetivo || "TODOS"
    ]
  );
  return result.rows[0];
};

export const updatePromoActive = async (
  idPromocion: number,
  activa: boolean
): Promise<PromoRecord | null> => {
  const result = await pool.query<PromoRecord>(
    `
    UPDATE public.promocion
    SET activa = $2
    WHERE id_promocion = $1
    RETURNING
      id_promocion::text AS "idPromocion",
      codigo,
      titulo,
      tipo,
      nombre_plato AS "nombrePlato",
      valor::float8 AS valor,
      publico_objetivo AS "publicoObjetivo",
      activa,
      usos::int AS usos,
      ingresos_recuperados::float8 AS "ingresosRecuperados",
      fecha_creacion AS "fechaCreacion";
    `,
    [idPromocion, activa]
  );
  return result.rows[0] ?? null;
};
