import api from "./api";

export interface User {
  idUsuario: string;
  nombreUsuario: string;
  nombreCompleto: string;
  rol: "ADMINISTRADOR" | "RECEPCION" | "COCINA" | "MOTORIZADO" | string;
  activo: boolean;
}

export interface CreateUserData {
  nombreUsuario: string;
  nombreCompleto: string;
  rol: string;
  password: string;
}

export interface UpdateUserData {
  nombreCompleto?: string;
  rol?: string;
  activo?: boolean;
  password?: string;
}

export const getUsers = async (): Promise<User[]> => {
  const response = await api.get("/api/users");
  return response.data.data;
};

export const getActiveRiders = async (): Promise<User[]> => {
  const response = await api.get("/api/users/riders");
  return response.data.data;
};

export const getUserById = async (id: number | string): Promise<User> => {
  const response = await api.get(`/api/users/${id}`);
  return response.data.data;
};

export const registerUser = async (data: CreateUserData): Promise<User> => {
  const response = await api.post("/api/users", data);
  return response.data.data;
};

export const updateUserApi = async (
  id: number | string,
  data: UpdateUserData
): Promise<User> => {
  const response = await api.patch(`/api/users/${id}`, data);
  return response.data.data;
};

