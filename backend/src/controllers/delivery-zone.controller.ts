import { Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import {
  createDeliveryZone,
  deleteDeliveryZone,
  getDeliveryConfig,
  listDeliveryZones,
  updateDeliveryConfig,
  updateDeliveryZone
} from "../services/delivery-zone.service";

export const listDeliveryZonesController = async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const data = await listDeliveryZones();
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ status: "success", data });
  } catch (error) {
    console.error("Error listing delivery zones:", error);
    return res.status(500).json({ status: "error", message: "No se pudieron consultar las zonas" });
  }
};

export const createDeliveryZoneController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { nombre, tarifa, tiempoEstimado, pedidoMinimo, activa } = req.body || {};
    const data = await createDeliveryZone({
      nombre: typeof nombre === "string" ? nombre : "",
      tarifa: Number(tarifa),
      tiempoEstimado: typeof tiempoEstimado === "string" && tiempoEstimado.trim() ? tiempoEstimado.trim() : "35 - 50 min",
      pedidoMinimo: Number(pedidoMinimo ?? 0),
      activa: typeof activa === "boolean" ? activa : true
    });
    return res.status(201).json({ status: "success", data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo crear la zona";
    return res.status(400).json({ status: "error", message });
  }
};

export const updateDeliveryZoneController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ status: "error", message: "ID de zona inválido" });
    const { nombre, tarifa, tiempoEstimado, pedidoMinimo, activa } = req.body || {};
    const data = await updateDeliveryZone(id, {
      nombre: typeof nombre === "string" ? nombre : undefined,
      tarifa: tarifa !== undefined ? Number(tarifa) : undefined,
      tiempoEstimado: typeof tiempoEstimado === "string" ? tiempoEstimado : undefined,
      pedidoMinimo: pedidoMinimo !== undefined ? Number(pedidoMinimo) : undefined,
      activa: typeof activa === "boolean" ? activa : undefined
    });
    if (!data) return res.status(404).json({ status: "error", message: "Zona no encontrada" });
    return res.status(200).json({ status: "success", data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo actualizar la zona";
    return res.status(400).json({ status: "error", message });
  }
};

export const deleteDeliveryZoneController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ status: "error", message: "ID de zona inválido" });
    const deleted = await deleteDeliveryZone(id);
    if (!deleted) return res.status(409).json({ status: "error", message: "No se puede eliminar: la zona no existe o tiene pedidos asociados" });
    return res.status(200).json({ status: "success", message: "Zona eliminada" });
  } catch (error) {
    console.error("Error deleting delivery zone:", error);
    return res.status(500).json({ status: "error", message: "No se pudo eliminar la zona" });
  }
};

export const getDeliveryConfigController = async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const data = await getDeliveryConfig();
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ status: "success", data });
  } catch (error) {
    console.error("Error retrieving delivery config:", error);
    return res.status(500).json({ status: "error", message: "No se pudo consultar la configuración de delivery" });
  }
};

export const updateDeliveryConfigController = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const threshold = Number(req.body?.umbralEnvioGratis);
    const data = await updateDeliveryConfig(threshold);
    return res.status(200).json({ status: "success", data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo actualizar la configuración";
    return res.status(400).json({ status: "error", message });
  }
};
