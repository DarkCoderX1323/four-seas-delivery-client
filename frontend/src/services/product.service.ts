import api from "./api";

export interface Product {
  idProducto: string;
  idCategoria: string;
  categoria: string;
  nombre: string;
  precio: string;
  disponible: boolean;
  imagen?: string;
  descripcion?: string;
}

export interface CreateProductInput {
  nombre: string;
  precio: string;
  idCategoria?: string;
  nuevaCategoria?: string;
  descripcion?: string;
  imagen?: string;
  disponible?: boolean;
}

export const getProducts = async (categoryId?: string | number, includeUnavailable = false): Promise<Product[]> => {
  const params = { ...(categoryId ? { categoryId } : {}), ...(includeUnavailable ? { includeUnavailable: true } : {}) };
  const response = includeUnavailable
    ? await api.get("/api/products/admin")
    : await api.get("/api/products", { params });
  return response.data.data;
};

export const createProduct = async (payload: CreateProductInput): Promise<Product> => {
  const response = await api.post("/api/products", payload);
  return response.data.data;
};

export const updateProduct = async (
  idProducto: string,
  payload: Partial<CreateProductInput>
): Promise<Product> => {
  const response = await api.patch(`/api/products/${idProducto}`, payload);
  return response.data.data;
};
