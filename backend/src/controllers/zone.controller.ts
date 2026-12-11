import { Request, Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import {
  createDeliveryZone,
  getZonesAndSettings,
  removeDeliveryZone,
  resetZonesToDefaults,
  updateDeliveryZone,
  updateStoreSettings
} from "../services/zone.service";

export const listZonesController = async (_req: Request, res: Response) => {
  try {
    const data = await getZonesAndSettings();
    return res.status(200).json({ status: "success", data });
  } catch (error) {
    console.error("Error listing zones:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudieron consultar las zonas de delivery"
    });
  }
};

export const createZoneController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { nombre, tarifa, tiempoEstimado, pedidoMinimo, activa } = req.body || {};
    if (typeof nombre !== "string") {
      return res.status(400).json({ status: "error", message: "El nombre de la zona es obligatorio" });
    }

    const created = await createDeliveryZone({
      nombre,
      tarifa: Number(tarifa),
      tiempoEstimado: typeof tiempoEstimado === "string" ? tiempoEstimado : undefined,
      pedidoMinimo: pedidoMinimo !== undefined ? Number(pedidoMinimo) : undefined,
      activa: typeof activa === "boolean" ? activa : true
    });

    return res.status(201).json({ status: "success", data: created });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "No se pudo crear la zona";
    if (message.includes("obligatorio") || message.includes("mayor o igual")) {
      return res.status(400).json({ status: "error", message });
    }
    if ((error as { code?: string })?.code === "23505") {
      return res.status(409).json({ status: "error", message: "Ya existe una zona con ese nombre" });
    }
    console.error("Error creating zone:", error);
    return res.status(500).json({ status: "error", message: "No se pudo crear la zona" });
  }
};

export const updateZoneController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const idZona = Number(req.params.id);
    if (!Number.isInteger(idZona) || idZona <= 0) {
      return res.status(400).json({ status: "error", message: "ID de zona inválido" });
    }

    const { nombre, tarifa, tiempoEstimado, pedidoMinimo, activa } = req.body || {};
    const updated = await updateDeliveryZone(idZona, {
      nombre: typeof nombre === "string" ? nombre : undefined,
      tarifa: tarifa !== undefined ? Number(tarifa) : undefined,
      tiempoEstimado: typeof tiempoEstimado === "string" ? tiempoEstimado : undefined,
      pedidoMinimo: pedidoMinimo !== undefined ? Number(pedidoMinimo) : undefined,
      activa: typeof activa === "boolean" ? activa : undefined
    });

    if (!updated) {
      return res.status(404).json({ status: "error", message: "Zona no encontrada" });
    }

    return res.status(200).json({ status: "success", data: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo actualizar la zona";
    if (message.includes("mayor o igual") || message.includes("vacío")) {
      return res.status(400).json({ status: "error", message });
    }
    console.error("Error updating zone:", error);
    return res.status(500).json({ status: "error", message: "No se pudo actualizar la zona" });
  }
};

export const deleteZoneController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const idZona = Number(req.params.id);
    if (!Number.isInteger(idZona) || idZona <= 0) {
      return res.status(400).json({ status: "error", message: "ID de zona inválido" });
    }

    const deleted = await removeDeliveryZone(idZona);
    if (!deleted) {
      return res.status(404).json({ status: "error", message: "Zona no encontrada" });
    }

    return res.status(200).json({ status: "success", message: "Zona eliminada" });
  } catch (error: unknown) {
    if ((error as { code?: string })?.code === "23503") {
      return res.status(409).json({
        status: "error",
        message: "La zona tiene pedidos históricos asociados; puedes pausarla en lugar de eliminarla"
      });
    }
    console.error("Error deleting zone:", error);
    return res.status(500).json({ status: "error", message: "No se pudo eliminar la zona" });
  }
};

export const resetZonesController = async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const zones = await resetZonesToDefaults();
    return res.status(200).json({ status: "success", data: zones });
  } catch (error) {
    console.error("Error resetting zones:", error);
    return res.status(500).json({ status: "error", message: "No se pudieron restablecer las zonas" });
  }
};

export const updateStoreSettingsController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    const { freeDeliveryThreshold, isStoreOpen, closedReason } = req.body || {};
    const updated = await updateStoreSettings({
      freeDeliveryThreshold:
        freeDeliveryThreshold !== undefined ? Number(freeDeliveryThreshold) : undefined,
      isStoreOpen: typeof isStoreOpen === "boolean" ? isStoreOpen : undefined,
      closedReason: typeof closedReason === "string" ? closedReason.trim() : undefined
    });
    return res.status(200).json({ status: "success", data: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo actualizar la configuración";
    if (message.includes("mayor o igual")) {
      return res.status(400).json({ status: "error", message });
    }
    console.error("Error updating store settings:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo actualizar la configuración de la tienda"
    });
  }
};
