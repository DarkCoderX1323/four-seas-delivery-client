import {
  createDeliveryZoneInDb,
  deleteDeliveryZoneInDb,
  findDeliveryZones,
  updateDeliveryZoneInDb
} from "../repositories/delivery-zone.repository";

export const listDeliveryZones = () => findDeliveryZones();

export const createDeliveryZone = (input: {
  nombre: string; tarifa: number; tiempoEstimado: string; pedidoMinimo: number; activa: boolean;
}) => {
  if (!input.nombre.trim()) throw new Error("El nombre de la zona es obligatorio");
  if (!Number.isFinite(input.tarifa) || input.tarifa < 0) throw new Error("La tarifa no es válida");
  if (!Number.isFinite(input.pedidoMinimo) || input.pedidoMinimo < 0) throw new Error("El pedido mínimo no es válido");
  return createDeliveryZoneInDb(input);
};

export const updateDeliveryZone = (id: number, input: {
  nombre?: string; tarifa?: number; tiempoEstimado?: string; pedidoMinimo?: number; activa?: boolean;
}) => {
  if (input.nombre !== undefined && !input.nombre.trim()) throw new Error("El nombre de la zona es obligatorio");
  if (input.tarifa !== undefined && (!Number.isFinite(input.tarifa) || input.tarifa < 0)) throw new Error("La tarifa no es válida");
  if (input.pedidoMinimo !== undefined && (!Number.isFinite(input.pedidoMinimo) || input.pedidoMinimo < 0)) throw new Error("El pedido mínimo no es válido");
  return updateDeliveryZoneInDb(id, input);
};

export const deleteDeliveryZone = (id: number) => deleteDeliveryZoneInDb(id);
