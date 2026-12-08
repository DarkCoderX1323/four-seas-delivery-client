import { Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import {
  createPromo,
  findPromoByCode,
  findPromos,
  PromoKind,
  updatePromoActive
} from "../repositories/promo.repository";

const VALID_TYPES: PromoKind[] = ["PLATO_PRECIO", "DESCUENTO_FIJO", "PORCENTAJE"];

export const listPromosController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const onlyActive = req.query.active === "true";
    const data = await findPromos(onlyActive);
    return res.status(200).json({ status: "success", data });
  } catch (error) {
    console.error("Error listing promos:", error);
    return res
      .status(500)
      .json({ status: "error", message: "No se pudieron obtener las promociones" });
  }
};

export const validatePromoController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const code = String(req.params.code || "").trim();
    if (!code) {
      return res.status(400).json({ status: "error", message: "Código requerido" });
    }
    const promo = await findPromoByCode(code);
    if (!promo) {
      return res.status(404).json({
        status: "error",
        message: "El código promocional no existe o ya no está activo"
      });
    }
    return res.status(200).json({ status: "success", data: promo });
  } catch (error) {
    console.error("Error validating promo:", error);
    return res
      .status(500)
      .json({ status: "error", message: "No se pudo validar el código" });
  }
};

export const createPromoController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const { codigo, titulo, tipo, nombrePlato, valor, publicoObjetivo } = req.body || {};
    if (
      typeof codigo !== "string" ||
      !codigo.trim() ||
      typeof titulo !== "string" ||
      !titulo.trim()
    ) {
      return res.status(400).json({
        status: "error",
        message: "Código y título de la campaña son obligatorios"
      });
    }

    const numericValue = Number(valor);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      return res.status(400).json({
        status: "error",
        message: "El valor de la promoción debe ser mayor a 0"
      });
    }

    const promoType = String(tipo || "DESCUENTO_FIJO").toUpperCase() as PromoKind;
    if (!VALID_TYPES.includes(promoType)) {
      return res.status(400).json({ status: "error", message: "Tipo de promoción inválido" });
    }

    if (promoType === "PLATO_PRECIO" && (!nombrePlato || !String(nombrePlato).trim())) {
      return res.status(400).json({
        status: "error",
        message: "Indica el nombre del plato para el precio especial (ej. Taypa)"
      });
    }

    const created = await createPromo({
      codigo: codigo.replace(/\s+/g, "").toUpperCase(),
      titulo,
      tipo: promoType,
      nombrePlato: typeof nombrePlato === "string" ? nombrePlato : undefined,
      valor: numericValue,
      publicoObjetivo: typeof publicoObjetivo === "string" ? publicoObjetivo : "TODOS"
    });

    return res.status(201).json({ status: "success", data: created });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      return res
        .status(409)
        .json({ status: "error", message: "Ya existe una promoción con ese código" });
    }
    console.error("Error creating promo:", error);
    return res
      .status(500)
      .json({ status: "error", message: "No se pudo crear la promoción" });
  }
};

export const togglePromoController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const id = Number(req.params.id);
    const { activa } = req.body || {};
    if (!Number.isInteger(id) || id <= 0 || typeof activa !== "boolean") {
      return res.status(400).json({ status: "error", message: "Parámetros inválidos" });
    }
    const updated = await updatePromoActive(id, activa);
    if (!updated) {
      return res.status(404).json({ status: "error", message: "Promoción no encontrada" });
    }
    return res.status(200).json({ status: "success", data: updated });
  } catch (error) {
    console.error("Error updating promo:", error);
    return res
      .status(500)
      .json({ status: "error", message: "No se pudo actualizar la promoción" });
  }
};
