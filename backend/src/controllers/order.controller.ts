import { Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import {
  changeOrderStatus,
  confirmAndSendReceiptEmail,
  confirmDeliveryAndPayment,
  getOrderForUser,
  listOrdersForUser,
  listMotorizados,
  assignOrderMotorizado,
  dispatchOrder,
  markOrderNotDelivered,
  placeOrderForUser
} from "../services/order.service";

export const listOrdersController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }
    const orders = await listOrdersForUser(req.authUser);
    return res.status(200).json({
      status: "success",
      total: orders.length,
      data: orders
    });
  } catch (error) {
    console.error("Error listing orders:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudieron consultar los pedidos"
    });
  }
};

export const getOrderByIdController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }
    const idPedido = Number(req.params.id);
    if (!Number.isInteger(idPedido) || idPedido <= 0) {
      return res.status(400).json({ status: "error", message: "ID de pedido inválido" });
    }

    const result = await getOrderForUser(idPedido, req.authUser);
    if (result.status === "not_found") {
      return res.status(404).json({ status: "error", message: "Pedido no encontrado" });
    }
    if (result.status === "forbidden") {
      return res.status(403).json({ status: "error", message: "No tienes acceso a este pedido" });
    }

    return res.status(200).json({ status: "success", data: result.order });
  } catch (error) {
    console.error("Error retrieving order:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo consultar el pedido"
    });
  }
};

export const createOrderController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }

    const created = await placeOrderForUser(req.authUser, req.body);
    return res.status(201).json({
      status: "success",
      data: created
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo crear el pedido";
    if (
      message.includes("obligatorios") ||
      message.includes("al menos un plato") ||
      message.includes("Producto no encontrado") ||
      message.includes("pedido mínimo") ||
      message.includes("zona de delivery")
    ) {
      return res.status(400).json({ status: "error", message });
    }
    console.error("Error creating order:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo crear el pedido"
    });
  }
};

export const updateOrderStatusController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }
    const idPedido = Number(req.params.id);
    if (!Number.isInteger(idPedido) || idPedido <= 0) {
      return res.status(400).json({ status: "error", message: "ID de pedido inválido" });
    }

    const { estado, nota } = req.body;
    if (typeof estado !== "string") {
      return res.status(400).json({ status: "error", message: "Estado requerido" });
    }

    const updated = await changeOrderStatus(
      idPedido,
      estado,
      req.authUser,
      typeof nota === "string" ? nota : undefined
    );

    if (!updated) {
      return res.status(404).json({ status: "error", message: "Pedido no encontrado" });
    }

    return res.status(200).json({ status: "success", data: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo actualizar el pedido";
    if (message.includes("acceso a este pedido asignado")) {
      return res.status(403).json({ status: "error", message });
    }
    if (message.includes("no permitido") || message.includes("Transición de estado no permitida") || message.includes("solo puede iniciar la ruta")) {
      return res.status(400).json({ status: "error", message });
    }
    console.error("Error updating order status:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo actualizar el pedido"
    });
  }
};

export const confirmOrderPaymentController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }
    const idPedido = Number(req.params.id);
    if (!Number.isInteger(idPedido) || idPedido <= 0) {
      return res.status(400).json({ status: "error", message: "ID de pedido inválido" });
    }

    const { nota, evidenciaFoto, evidenciaNombre, emailDestino } = req.body || {};
    const result = await confirmDeliveryAndPayment(idPedido, req.authUser, {
      nota: typeof nota === "string" ? nota : undefined,
      evidenciaFoto: typeof evidenciaFoto === "string" ? evidenciaFoto : undefined,
      evidenciaNombre: typeof evidenciaNombre === "string" ? evidenciaNombre : undefined,
      emailDestino: typeof emailDestino === "string" ? emailDestino : undefined
    });

    if (result.status === "not_found") {
      return res.status(404).json({ status: "error", message: "Pedido no encontrado" });
    }
    if (result.status === "forbidden") {
      return res.status(403).json({ status: "error", message: "No tienes acceso a este pedido" });
    }

    return res.status(200).json({ status: "success", data: result.order });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo confirmar la entrega y pago";
    if (message.includes("pedido en camino")) {
      return res.status(400).json({ status: "error", message });
    }
    if (message.includes("no está asignado")) {
      return res.status(403).json({ status: "error", message });
    }
    console.error("Error confirming order payment:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo confirmar la entrega y pago"
    });
  }
};

export const reportFailedDeliveryController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }
    const idPedido = Number(req.params.id);
    if (!Number.isInteger(idPedido) || idPedido <= 0) {
      return res.status(400).json({ status: "error", message: "ID de pedido inválido" });
    }

    const { motivo, detalle, evidenciaFoto, evidenciaNombre } = req.body || {};
    const updated = await markOrderNotDelivered(idPedido, req.authUser, {
      motivo: typeof motivo === "string" ? motivo : "",
      detalle: typeof detalle === "string" ? detalle : "",
      evidenciaFoto: typeof evidenciaFoto === "string" ? evidenciaFoto : undefined,
      evidenciaNombre: typeof evidenciaNombre === "string" ? evidenciaNombre : undefined
    });

    if (!updated) {
      return res.status(404).json({ status: "error", message: "Pedido no encontrado" });
    }

    return res.status(200).json({ status: "success", data: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo registrar la incidencia";
    if (message.includes("Debes indicar") || message.includes("pedido en camino")) {
      return res.status(400).json({ status: "error", message });
    }
    if (message.includes("no está asignado")) {
      return res.status(403).json({ status: "error", message });
    }
    console.error("Error reporting failed delivery:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo registrar la incidencia"
    });
  }
};

export const sendReceiptEmailController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ status: "error", message: "No autenticado" });
    }
    const idPedido = Number(req.params.id);
    if (!Number.isInteger(idPedido) || idPedido <= 0) {
      return res.status(400).json({ status: "error", message: "ID de pedido inválido" });
    }

    const { emailDestino } = req.body || {};
    if (typeof emailDestino !== "string" || !emailDestino.trim()) {
      return res.status(400).json({
        status: "error",
        message: "El correo electrónico de destino es obligatorio"
      });
    }

    const result = await confirmAndSendReceiptEmail(
      idPedido,
      req.authUser,
      emailDestino
    );

    if (result.status === "not_found") {
      return res.status(404).json({ status: "error", message: "Pedido no encontrado" });
    }
    if (result.status === "forbidden") {
      return res.status(403).json({ status: "error", message: "No tienes acceso a este pedido" });
    }

    return res.status(200).json({
      status: "success",
      message: `Boleta enviada al correo ${emailDestino.trim().toLowerCase()}`,
      data: result.order
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo enviar la boleta";
    if (message.includes("no es válido") || message.includes("no entregado")) {
      return res.status(400).json({ status: "error", message });
    }
    if (message.includes("no está configurado")) {
      return res.status(501).json({ status: "error", message });
    }
    console.error("Error sending receipt email:", error);
    return res.status(500).json({
      status: "error",
      message: "No se pudo enviar la boleta al correo"
    });
  }
};

export const listMotorizadosController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) return res.status(401).json({ status: "error", message: "No autenticado" });
    const riders = await listMotorizados(req.authUser);
    return res.status(200).json({ status: "success", total: riders.length, data: riders });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo consultar la flota";
    if (message.includes("permisos")) return res.status(403).json({ status: "error", message });
    console.error("Error listing motorizados:", error);
    return res.status(500).json({ status: "error", message: "No se pudo consultar la flota" });
  }
};

export const dispatchOrderController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) return res.status(401).json({ status: "error", message: "No autenticado" });
    const idPedido = Number(req.params.id);
    const idMotorizado = Number(req.body?.idMotorizado);
    const nota = typeof req.body?.nota === "string" ? req.body.nota : undefined;

    if (!Number.isSafeInteger(idPedido) || idPedido <= 0 || !Number.isSafeInteger(idMotorizado) || idMotorizado <= 0) {
      return res.status(400).json({ status: "error", message: "Identificador de pedido o motorizado inválido" });
    }

    const result = await dispatchOrder(idPedido, idMotorizado, req.authUser, nota);
    if (result.status === "forbidden") {
      return res.status(403).json({ status: "error", message: "No tienes permisos para despachar pedidos" });
    }
    if (result.status === "not_found") {
      return res.status(404).json({ status: "error", message: "Pedido no encontrado" });
    }
    return res.status(200).json({ status: "success", data: result.order });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo despachar el pedido";
    if (message.includes("Solo se puede despachar") || message.includes("motorizado no existe")) {
      return res.status(400).json({ status: "error", message });
    }
    console.error("Error dispatching order:", error);
    return res.status(500).json({ status: "error", message: "No se pudo despachar el pedido" });
  }
};

export const assignMotorizadoController = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  try {
    if (!req.authUser) return res.status(401).json({ status: "error", message: "No autenticado" });
    const idPedido = Number(req.params.id);
    const idMotorizado = Number(req.body?.idMotorizado);
    if (!Number.isSafeInteger(idPedido) || idPedido <= 0 || !Number.isSafeInteger(idMotorizado) || idMotorizado <= 0) {
      return res.status(400).json({ status: "error", message: "Identificador de pedido o motorizado inválido" });
    }
    const result = await assignOrderMotorizado(idPedido, idMotorizado, req.authUser);
    if (result.status === "forbidden") return res.status(403).json({ status: "error", message: "No tienes permisos para asignar motorizados" });
    if (result.status === "not_found") return res.status(404).json({ status: "error", message: "Pedido no encontrado" });
    return res.status(200).json({ status: "success", data: result.order });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo asignar el motorizado";
    if (message.includes("Solo se puede") || message.includes("motorizado no existe")) {
      return res.status(400).json({ status: "error", message });
    }
    console.error("Error assigning motorizado:", error);
    return res.status(500).json({ status: "error", message: "No se pudo asignar el motorizado" });
  }
};
