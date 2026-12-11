import api from "./api";

export interface BackendDeliveryZone {
  id: string;
  nombre: string;
  tarifa: number;
  tiempoEstimado: string;
  pedidoMinimo: number;
  activa: boolean;
}

export interface BackendZonesPayload {
  zones: BackendDeliveryZone[];
  freeDeliveryThreshold: number;
  isStoreOpen: boolean;
  closedReason: string;
}

export const getZonesAndSettingsApi = async (): Promise<BackendZonesPayload> => {
  const response = await api.get<{ data: BackendZonesPayload }>("/api/zones");
  return response.data.data;
};

export const createZoneApi = async (
  payload: Omit<BackendDeliveryZone, "id">
): Promise<BackendDeliveryZone> => {
  const response = await api.post<{ data: BackendDeliveryZone }>("/api/zones", payload);
  return response.data.data;
};

export const updateZoneApi = async (
  id: string,
  payload: Partial<Omit<BackendDeliveryZone, "id">>
): Promise<BackendDeliveryZone> => {
  const response = await api.patch<{ data: BackendDeliveryZone }>(`/api/zones/${id}`, payload);
  return response.data.data;
};

export const deleteZoneApi = async (id: string): Promise<void> => {
  await api.delete(`/api/zones/${id}`);
};

export const resetZonesApi = async (): Promise<BackendDeliveryZone[]> => {
  const response = await api.post<{ data: BackendDeliveryZone[] }>("/api/zones/reset");
  return response.data.data;
};

export const updateStoreSettingsApi = async (payload: {
  freeDeliveryThreshold?: number;
  isStoreOpen?: boolean;
  closedReason?: string;
}): Promise<{
  freeDeliveryThreshold: number;
  isStoreOpen: boolean;
  closedReason: string;
}> => {
  const response = await api.patch<{
    data: {
      freeDeliveryThreshold: number;
      isStoreOpen: boolean;
      closedReason: string;
    };
  }>("/api/zones/settings", payload);
  return response.data.data;
};
