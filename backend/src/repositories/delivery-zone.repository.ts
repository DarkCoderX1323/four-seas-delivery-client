import pool from "../config/database";

export interface DeliveryZoneRecord {
  id: string;
  nombre: string;
  tarifa: number;
  tiempoEstimado: string;
  pedidoMinimo: number;
  activa: boolean;
}

export const findDeliveryZones = async (): Promise<DeliveryZoneRecord[]> => {
  const result = await pool.query(
    `SELECT id_zona AS id, nombre, tarifa::float8 AS tarifa,
            tiempo_estimado AS "tiempoEstimado",
            pedido_minimo::float8 AS "pedidoMinimo", activa
     FROM public.zona_delivery ORDER BY nombre;`
  );
  return result.rows;
};

export const createDeliveryZoneInDb = async (data: Omit<DeliveryZoneRecord, "id">) => {
  const result = await pool.query(
    `INSERT INTO public.zona_delivery
       (nombre, tarifa, activa, tiempo_estimado, pedido_minimo)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id_zona AS id, nombre, tarifa::float8 AS tarifa,
       tiempo_estimado AS "tiempoEstimado",
       pedido_minimo::float8 AS "pedidoMinimo", activa;`,
    [data.nombre.trim(), data.tarifa, data.activa, data.tiempoEstimado, data.pedidoMinimo]
  );
  return result.rows[0];
};

export const updateDeliveryZoneInDb = async (id: number, data: Partial<Omit<DeliveryZoneRecord, "id">>) => {
  const result = await pool.query(
    `UPDATE public.zona_delivery SET
       nombre = COALESCE($2, nombre),
       tarifa = COALESCE($3, tarifa),
       activa = COALESCE($4, activa),
       tiempo_estimado = COALESCE($5, tiempo_estimado),
       pedido_minimo = COALESCE($6, pedido_minimo)
     WHERE id_zona = $1
     RETURNING id_zona AS id, nombre, tarifa::float8 AS tarifa,
       tiempo_estimado AS "tiempoEstimado",
       pedido_minimo::float8 AS "pedidoMinimo", activa;`,
    [id, data.nombre ?? null, data.tarifa ?? null, data.activa ?? null, data.tiempoEstimado ?? null, data.pedidoMinimo ?? null]
  );
  return result.rows[0] ?? null;
};

export const deleteDeliveryZoneInDb = async (id: number): Promise<boolean> => {
  const result = await pool.query(
    `DELETE FROM public.zona_delivery WHERE id_zona = $1
     AND NOT EXISTS (SELECT 1 FROM public.pedido WHERE id_zona = $1)
     RETURNING id_zona;`,
    [id]
  );
  return result.rowCount === 1;
};
