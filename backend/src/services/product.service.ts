import {
  createProductInDb,
  CreateProductDbData,
  findAllProducts,
  ProductFilters,
  updateProductInDb,
  UpdateProductDbData
} from "../repositories/product.repository";

export const getProducts = async (filters: ProductFilters) => {
  return await findAllProducts(filters);
};

export const createProduct = async (data: CreateProductDbData) => {
  const nombre = data.nombre.trim();
  if (!nombre) {
    throw new Error("El nombre del plato es obligatorio");
  }
  if (!Number.isFinite(data.precio) || data.precio <= 0) {
    throw new Error("El precio debe ser mayor a 0");
  }

  return await createProductInDb({
    ...data,
    nombre
  });
};

export const updateProduct = async (
  idProducto: number,
  data: UpdateProductDbData
) => {
  if (data.precio !== undefined && (!Number.isFinite(data.precio) || data.precio <= 0)) {
    throw new Error("El precio debe ser mayor a 0");
  }

  return await updateProductInDb(idProducto, data);
};
