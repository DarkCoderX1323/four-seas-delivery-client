import { Request, Response } from "express";
import {
  getCachedValue,
  invalidateCatalogCache,
  setCachedValue
} from "../config/cache";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import {
  createProduct,
  getProducts,
  updateProduct
} from "../services/product.service";

const PRODUCTS_CACHE_TTL_MS = 45_000;

export const listProducts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    let categoryId: number | undefined;

    if (req.query.categoryId !== undefined) {
      const rawCategoryId = req.query.categoryId;

      if (
        typeof rawCategoryId !== "string" ||
        !/^[1-9]\d*$/.test(rawCategoryId) ||
        !Number.isSafeInteger(Number(rawCategoryId))
      ) {
        res.status(400).json({
          status: "error",
          message: "categoryId must be a positive integer"
        });
        return;
      }

      categoryId = Number(rawCategoryId);
    }

    const includeUnavailable = req.query.includeUnavailable === "true";
    const cacheKey = `catalog:products:${categoryId ?? "all"}:${includeUnavailable ? "all" : "avail"}`;
    const cached = getCachedValue<Awaited<ReturnType<typeof getProducts>>>(cacheKey);
    const products =
      cached ?? (await getProducts({ categoryId, includeUnavailable }));
    if (!cached) {
      setCachedValue(cacheKey, products, PRODUCTS_CACHE_TTL_MS);
    }

    res.setHeader("Cache-Control", "public, max-age=30");
    res.status(200).json({
      status: "success",
      total: products.length,
      data: products
    });
  } catch (error) {
    console.error("Error listing products:", error);

    res.status(500).json({
      status: "error",
      message: "Unable to retrieve products"
    });
  }
};

export const listAllProductsForStaff = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const role = req.authUser?.rol.toUpperCase();
    if (!role || !["ADMINISTRADOR", "RECEPCION", "COCINA"].includes(role)) {
      res.status(403).json({ status: "error", message: "No tienes permisos para consultar el inventario" });
      return;
    }
    const products = await getProducts({ includeUnavailable: true });
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ status: "success", total: products.length, data: products });
  } catch (error) {
    console.error("Error listing staff products:", error);
    res.status(500).json({ status: "error", message: "No se pudo consultar el inventario" });
  }
};

export const createProductController = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const {
      nombre,
      precio,
      idCategoria,
      nuevaCategoria,
      descripcion,
      imagen,
      disponible
    } = req.body || {};

    if (typeof nombre !== "string" || !nombre.trim()) {
      res.status(400).json({
        status: "error",
        message: "El nombre del plato es obligatorio"
      });
      return;
    }

    const numericPrice = Number(precio);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      res.status(400).json({
        status: "error",
        message: "El precio debe ser mayor a 0"
      });
      return;
    }

    const created = await createProduct({
      nombre,
      precio: numericPrice,
      idCategoria:
        idCategoria !== undefined && idCategoria !== ""
          ? Number(idCategoria)
          : undefined,
      nuevaCategoria:
        typeof nuevaCategoria === "string" && nuevaCategoria.trim()
          ? nuevaCategoria.trim()
          : undefined,
      descripcion: typeof descripcion === "string" ? descripcion.trim() : undefined,
      imagen: typeof imagen === "string" ? imagen.trim() : undefined,
      disponible: typeof disponible === "boolean" ? disponible : true
    });

    invalidateCatalogCache();
    res.status(201).json({
      status: "success",
      data: created
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo crear el plato";
    if (message.includes("obligatorio") || message.includes("categoría") || message.includes("precio")) {
      res.status(400).json({ status: "error", message });
      return;
    }
    console.error("Error creating product:", error);
    res.status(500).json({
      status: "error",
      message: "No se pudo crear el plato"
    });
  }
};

export const updateProductController = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const idProducto = Number(req.params.id);
    if (!Number.isInteger(idProducto) || idProducto <= 0) {
      res.status(400).json({ status: "error", message: "ID de producto inválido" });
      return;
    }

    const { nombre, precio, idCategoria, descripcion, imagen, disponible } =
      req.body || {};

    const isAdmin = req.authUser?.rol.toUpperCase() === "ADMINISTRADOR";
    if (
      !isAdmin &&
      (nombre !== undefined ||
        precio !== undefined ||
        idCategoria !== undefined ||
        descripcion !== undefined ||
        imagen !== undefined)
    ) {
      res.status(403).json({
        status: "error",
        message: "Solo el Administrador puede editar precio, nombre o imagen"
      });
      return;
    }

    const updated = await updateProduct(idProducto, {
      nombre: typeof nombre === "string" ? nombre.trim() : undefined,
      precio: precio !== undefined ? Number(precio) : undefined,
      idCategoria: idCategoria !== undefined ? Number(idCategoria) : undefined,
      descripcion: typeof descripcion === "string" ? descripcion.trim() : undefined,
      imagen: typeof imagen === "string" ? imagen.trim() : undefined,
      disponible: typeof disponible === "boolean" ? disponible : undefined
    });

    if (!updated) {
      res.status(404).json({ status: "error", message: "Plato no encontrado" });
      return;
    }

    invalidateCatalogCache();
    res.status(200).json({
      status: "success",
      data: updated
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo actualizar el plato";
    if (message.includes("precio")) {
      res.status(400).json({ status: "error", message });
      return;
    }
    console.error("Error updating product:", error);
    res.status(500).json({
      status: "error",
      message: "No se pudo actualizar el plato"
    });
  }
};
