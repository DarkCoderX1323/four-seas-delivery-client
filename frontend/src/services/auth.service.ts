import api from "./api";
import type { AuthProviderKind, AuthUser, UserRole } from "../context/AuthContext";

export interface BackendAuthProfile {
  idUsuario: string;
  nombreUsuario: string;
  nombreCompleto: string;
  email: string | null;
  authProvider?: string;
  rol: string;
  activo?: boolean;
  telefono: string | null;
  direccion: string | null;
  distrito: string | null;
  puntosAcumulados?: number;
  codigoReferido?: string | null;
}

export interface BackendAuthResponse {
  token: string;
  user: BackendAuthProfile;
  message: string;
}

export interface BackendClientTraceRecord {
  idUsuario: string;
  nombreUsuario: string;
  nombreCompleto: string;
  email: string | null;
  telefono: string | null;
  distrito: string | null;
  puntosAcumulados?: number;
  codigoReferido?: string | null;
  fechaRegistro: string;
  ultimoAcceso: string | null;
  ultimaActividad: string | null;
  isOnline: boolean;
  totalOrders: number;
  paidOrders: number;
  totalSpent: number;
}

const VALID_ROLES: UserRole[] = [
  "CLIENTE",
  "ADMINISTRADOR",
  "RECEPCION",
  "COCINA",
  "MOTORIZADO"
];

export function mapBackendProfileToAuthUser(profile: BackendAuthProfile): AuthUser {
  const upperRole = String(profile.rol || "CLIENTE").toUpperCase() as UserRole;
  const rol: UserRole = VALID_ROLES.includes(upperRole) ? upperRole : "CLIENTE";
  const authProvider: AuthProviderKind =
    profile.authProvider === "GMAIL" ? "GMAIL" : "LOCAL";

  return {
    id: String(profile.idUsuario),
    nombreUsuario: profile.nombreUsuario,
    nombreCompleto: profile.nombreCompleto,
    email: profile.email || undefined,
    authProvider,
    telefono: profile.telefono || undefined,
    direccion: profile.direccion || undefined,
    distrito: profile.distrito || undefined,
    puntosAcumulados: profile.puntosAcumulados ?? 0,
    codigoReferido: profile.codigoReferido || undefined,
    rol
  };
}

export const registerClientApi = async (payload: {
  nombreUsuario?: string;
  nombreCompleto: string;
  email: string;
  authProvider?: AuthProviderKind;
  password: string;
  telefono?: string;
  direccion?: string;
  distrito?: string;
  codigoReferido?: string;
}): Promise<BackendAuthResponse> => {
  const response = await api.post<{ data: BackendAuthResponse }>("/api/auth/register", payload);
  return response.data.data;
};

export const loginAccountApi = async (payload: {
  nombreUsuario: string;
  password: string;
}): Promise<BackendAuthResponse> => {
  const response = await api.post<{ data: BackendAuthResponse }>("/api/auth/login", payload);
  return response.data.data;
};

export const getMyProfileApi = async (): Promise<AuthUser> => {
  const response = await api.get<{ data: BackendAuthProfile }>("/api/auth/me");
  return mapBackendProfileToAuthUser(response.data.data);
};

export const updateMyProfileApi = async (payload: {
  nombreCompleto: string;
  email?: string;
  telefono?: string;
  direccion?: string;
  distrito?: string;
}): Promise<AuthUser> => {
  const response = await api.patch<{ data: BackendAuthProfile }>("/api/auth/profile", payload);
  return mapBackendProfileToAuthUser(response.data.data);
};

export const pingSessionApi = async (): Promise<void> => {
  await api.post("/api/auth/ping");
};

export const getClientsAnalyticsApi = async (): Promise<BackendClientTraceRecord[]> => {
  const response = await api.get<{ data: BackendClientTraceRecord[] }>("/api/auth/clients-analytics");
  return response.data.data;
};
