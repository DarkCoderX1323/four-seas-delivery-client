import {
  createZoneInDb,
  deleteZoneInDb,
  findAllZones,
  getStoreSettingsFromDb,
  resetDefaultZonesInDb,
  StoreSettingsRecord,
  updateStoreSettingsInDb,
  updateZoneInDb
} from "../repositories/zone.repository";

export const getZonesAndSettings = async () => {
  const [zones, settings] = await Promise.all([
    findAllZones(),
    getStoreSettingsFromDb()
  ]);
  return {
    zones,
    ...settings
  };
};

export const createDeliveryZone = async (input: {
  nombre: string;
  tarifa: number;
  tiempoEstimado?: string;
  pedidoMinimo?: number;
  activa?: boolean;
}) => {
  const nombre = input.nombre.trim();
  if (!nombre) {
    throw new Error("El nombre del distrito o zona es obligatorio");
  }
  if (!Number.isFinite(input.tarifa) || input.tarifa < 0) {
    throw new Error("La tarifa debe ser un monto válido mayor o igual a 0");
  }
  const pedidoMinimo = input.pedidoMinimo ?? 20;
  if (!Number.isFinite(pedidoMinimo) || pedidoMinimo < 0) {
    throw new Error("El pedido mínimo debe ser mayor o igual a 0");
  }

  return await createZoneInDb({
    nombre,
    tarifa: Number(input.tarifa.toFixed(2)),
    tiempoEstimado: input.tiempoEstimado?.trim() || "35 - 50 min",
    pedidoMinimo: Number(pedidoMinimo.toFixed(2)),
    activa: input.activa !== false
  });
};

export const updateDeliveryZone = async (
  idZona: number,
  updates: {
    nombre?: string;
    tarifa?: number;
    tiempoEstimado?: string;
    pedidoMinimo?: number;
    activa?: boolean;
  }
) => {
  if (updates.tarifa !== undefined && (!Number.isFinite(updates.tarifa) || updates.tarifa < 0)) {
    throw new Error("La tarifa debe ser mayor o igual a 0");
  }
  if (
    updates.pedidoMinimo !== undefined &&
    (!Number.isFinite(updates.pedidoMinimo) || updates.pedidoMinimo < 0)
  ) {
    throw new Error("El pedido mínimo debe ser mayor o igual a 0");
  }
  if (updates.nombre !== undefined && !updates.nombre.trim()) {
    throw new Error("El nombre de la zona no puede estar vacío");
  }

  return await updateZoneInDb(idZona, {
    nombre: updates.nombre?.trim(),
    tarifa: updates.tarifa !== undefined ? Number(updates.tarifa.toFixed(2)) : undefined,
    tiempoEstimado: updates.tiempoEstimado?.trim(),
    pedidoMinimo:
      updates.pedidoMinimo !== undefined
        ? Number(updates.pedidoMinimo.toFixed(2))
        : undefined,
    activa: updates.activa
  });
};

export const removeDeliveryZone = async (idZona: number) => {
  return await deleteZoneInDb(idZona);
};

export const resetZonesToDefaults = async () => {
  return await resetDefaultZonesInDb();
};

export const updateStoreSettings = async (updates: Partial<StoreSettingsRecord>) => {
  if (
    updates.freeDeliveryThreshold !== undefined &&
    (!Number.isFinite(updates.freeDeliveryThreshold) || updates.freeDeliveryThreshold < 0)
  ) {
    throw new Error("El umbral de envío gratis debe ser mayor o igual a 0");
  }
  return await updateStoreSettingsInDb(updates);
};
