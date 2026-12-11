import pool from "../config/database";

export interface DeliveryZoneRecord {
  id: string;
  nombre: string;
  tarifa: number;
  tiempoEstimado: string;
  pedidoMinimo: number;
  activa: boolean;
}

export interface StoreSettingsRecord {
  freeDeliveryThreshold: number;
  isStoreOpen: boolean;
  closedReason: string;
}

export const DEFAULT_ZONES_SEED: Array<Omit<DeliveryZoneRecord, "id">> = [
  { nombre: "San Borja (Sede Principal)", tarifa: 4.0, tiempoEstimado: "25 - 35 min", pedidoMinimo: 20.0, activa: true },
  { nombre: "Surquillo", tarifa: 5.0, tiempoEstimado: "25 - 35 min", pedidoMinimo: 25.0, activa: true },
  { nombre: "San Isidro", tarifa: 5.5, tiempoEstimado: "30 - 40 min", pedidoMinimo: 25.0, activa: true },
  { nombre: "Miraflores", tarifa: 5.5, tiempoEstimado: "30 - 45 min", pedidoMinimo: 30.0, activa: true },
  { nombre: "Santiago de Surco", tarifa: 6.0, tiempoEstimado: "35 - 45 min", pedidoMinimo: 30.0, activa: true },
  { nombre: "La Victoria", tarifa: 5.5, tiempoEstimado: "30 - 45 min", pedidoMinimo: 25.0, activa: true },
  { nombre: "Lince", tarifa: 6.0, tiempoEstimado: "35 - 50 min", pedidoMinimo: 30.0, activa: true },
  { nombre: "Jesús María", tarifa: 6.5, tiempoEstimado: "40 - 50 min", pedidoMinimo: 35.0, activa: true },
  { nombre: "Magdalena del Mar", tarifa: 7.0, tiempoEstimado: "40 - 55 min", pedidoMinimo: 35.0, activa: true },
  { nombre: "San Miguel", tarifa: 7.5, tiempoEstimado: "45 - 60 min", pedidoMinimo: 40.0, activa: true }
];

export const findAllZones = async (): Promise<DeliveryZoneRecord[]> => {
  const result = await pool.query<{
    id: string;
    nombre: string;
    tarifa: number;
    tiempoEstimado: string;
    pedidoMinimo: number;
    activa: boolean;
  }>(`
    SELECT
      id_zona::text AS id,
      nombre,
      tarifa::float8 AS tarifa,
      tiempo_estimado AS "tiempoEstimado",
      pedido_minimo::float8 AS "pedidoMinimo",
      activa
    FROM public.zona_delivery
    ORDER BY id_zona ASC;
  `);
  return result.rows;
};

export const getStoreSettingsFromDb = async (): Promise<StoreSettingsRecord> => {
  const result = await pool.query<{ clave: string; valor: string }>(`
    SELECT clave, valor
    FROM public.configuracion_tienda
    WHERE clave IN ('free_delivery_threshold', 'is_store_open', 'closed_reason');
  `);

  const map = new Map(result.rows.map((r) => [r.clave, r.valor]));
  const parsedThreshold = Number(map.get("free_delivery_threshold") ?? 80);

  return {
    freeDeliveryThreshold: Number.isFinite(parsedThreshold) && parsedThreshold >= 0 ? parsedThreshold : 80,
    isStoreOpen: (map.get("is_store_open") ?? "true") !== "false",
    closedReason:
      map.get("closed_reason") ||
      "Cocina en pausa operativa por alta demanda de pedidos. Reanudamos la atención en breve."
  };
};

export const updateStoreSettingsInDb = async (
  updates: Partial<StoreSettingsRecord>
): Promise<StoreSettingsRecord> => {
  const entries: Array<[string, string]> = [];
  if (updates.freeDeliveryThreshold !== undefined) {
    entries.push(["free_delivery_threshold", String(updates.freeDeliveryThreshold)]);
  }
  if (updates.isStoreOpen !== undefined) {
    entries.push(["is_store_open", String(updates.isStoreOpen)]);
  }
  if (updates.closedReason !== undefined) {
    entries.push(["closed_reason", updates.closedReason]);
  }

  for (const [clave, valor] of entries) {
    await pool.query(
      `
      INSERT INTO public.configuracion_tienda (clave, valor, actualizado_en)
      VALUES ($1, $2, CURRENT_TIMESTAMP)
      ON CONFLICT (clave) DO UPDATE
        SET valor = EXCLUDED.valor,
            actualizado_en = CURRENT_TIMESTAMP;
      `,
      [clave, valor]
    );
  }

  return await getStoreSettingsFromDb();
};

export const createZoneInDb = async (data: {
  nombre: string;
  tarifa: number;
  tiempoEstimado: string;
  pedidoMinimo: number;
  activa: boolean;
}): Promise<DeliveryZoneRecord> => {
  const result = await pool.query<DeliveryZoneRecord>(
    `
    INSERT INTO public.zona_delivery (nombre, tarifa, tiempo_estimado, pedido_minimo, activa)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING
      id_zona::text AS id,
      nombre,
      tarifa::float8 AS tarifa,
      tiempo_estimado AS "tiempoEstimado",
      pedido_minimo::float8 AS "pedidoMinimo",
      activa;
    `,
    [data.nombre, data.tarifa, data.tiempoEstimado, data.pedidoMinimo, data.activa]
  );
  return result.rows[0];
};

export const updateZoneInDb = async (
  idZona: number,
  data: Partial<Omit<DeliveryZoneRecord, "id">>
): Promise<DeliveryZoneRecord | null> => {
  const result = await pool.query<DeliveryZoneRecord>(
    `
    UPDATE public.zona_delivery
    SET
      nombre = COALESCE($2, nombre),
      tarifa = COALESCE($3, tarifa),
      tiempo_estimado = COALESCE($4, tiempo_estimado),
      pedido_minimo = COALESCE($5, pedido_minimo),
      activa = COALESCE($6, activa)
    WHERE id_zona = $1
    RETURNING
      id_zona::text AS id,
      nombre,
      tarifa::float8 AS tarifa,
      tiempo_estimado AS "tiempoEstimado",
      pedido_minimo::float8 AS "pedidoMinimo",
      activa;
    `,
    [
      idZona,
      data.nombre ?? null,
      data.tarifa ?? null,
      data.tiempoEstimado ?? null,
      data.pedidoMinimo ?? null,
      data.activa ?? null
    ]
  );
  return result.rows[0] ?? null;
};

export const deleteZoneInDb = async (idZona: number): Promise<boolean> => {
  const result = await pool.query(
    `DELETE FROM public.zona_delivery WHERE id_zona = $1 RETURNING id_zona;`,
    [idZona]
  );
  return result.rows.length > 0;
};

export const resetDefaultZonesInDb = async (): Promise<DeliveryZoneRecord[]> => {
  for (const zone of DEFAULT_ZONES_SEED) {
    await pool.query(
      `
      INSERT INTO public.zona_delivery (nombre, tarifa, tiempo_estimado, pedido_minimo, activa)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (nombre) DO UPDATE
        SET tarifa = EXCLUDED.tarifa,
            tiempo_estimado = EXCLUDED.tiempo_estimado,
            pedido_minimo = EXCLUDED.pedido_minimo,
            activa = EXCLUDED.activa;
      `,
      [zone.nombre, zone.tarifa, zone.tiempoEstimado, zone.pedidoMinimo, zone.activa]
    );
  }
  return await findAllZones();
};
