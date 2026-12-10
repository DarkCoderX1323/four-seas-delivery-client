import api from "./api";

export interface DeliveryZone {
  id: string;
  nombre: string;
  tarifa: number;
  tiempoEstimado: string;
  pedidoMinimo: number;
  activa: boolean;
}

export const getDeliveryZonesApi = async (): Promise<DeliveryZone[]> => {
  const response = await api.get<{ data: DeliveryZone[] }>("/api/delivery-zones");
  return response.data.data || [];
};

export const createDeliveryZoneApi = async (zone: Omit<DeliveryZone, "id">): Promise<DeliveryZone> => {
  const response = await api.post<{ data: DeliveryZone }>("/api/delivery-zones", zone);
  return response.data.data;
};

export const updateDeliveryZoneApi = async (id: string, changes: Partial<Omit<DeliveryZone, "id">>): Promise<DeliveryZone> => {
  const response = await api.patch<{ data: DeliveryZone }>(`/api/delivery-zones/${id}`, changes);
  return response.data.data;
};

export const deleteDeliveryZoneApi = async (id: string): Promise<void> => {
  await api.delete(`/api/delivery-zones/${id}`);
};

export interface DeliveryConfig {
  umbralEnvioGratis: number;
}

export const getDeliveryConfigApi = async (): Promise<DeliveryConfig> => {
  const response = await api.get<{ data: DeliveryConfig }>("/api/delivery-zones/config");
  return response.data.data;
};

export const updateDeliveryConfigApi = async (umbralEnvioGratis: number): Promise<DeliveryConfig> => {
  const response = await api.patch<{ data: DeliveryConfig }>("/api/delivery-zones/config", {
    umbralEnvioGratis
  });
  return response.data.data;
};
