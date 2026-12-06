import {
  confirmOrderPaymentInDb,
  createOrderInDb,
  CreateOrderDbInput,
  dispatchReceiptEmailInDb,
  findAllOrders,
  findOrderById,
  findOrdersByClientUser,
  reportFailedDeliveryInDb,
  updateOrderStatusInDb
} from "../repositories/order.repository";
import { AuthenticatedUser } from "../middleware/auth.middleware";

const ALLOWED_TRANSITIONS = [
  "EN_PREPARACION",
  "LISTO_PARA_ENTREGA",
  "EN_CAMINO",
  "CANCELADO"
];

export const listOrdersForUser = async (user: AuthenticatedUser) => {
  if (user.rol.toUpperCase() === "CLIENTE") {
    return await findOrdersByClientUser(Number(user.idUsuario));
  }
  return await findAllOrders();
};

export const getOrderForUser = async (
  idPedido: number,
  user: AuthenticatedUser
) => {
  const order = await findOrderById(idPedido);
  if (!order) {
    return { status: "not_found" as const };
  }

  if (
    user.rol.toUpperCase() === "CLIENTE" &&
    order.idUsuarioCliente !== user.idUsuario
  ) {
    return { status: "forbidden" as const };
  }

  return { status: "ok" as const, order };
};

export const placeOrderForUser = async (
  user: AuthenticatedUser,
  input: Omit<CreateOrderDbInput, "idUsuarioCliente">
) => {
  if (
    !input.cliente?.nombre?.trim() ||
    !input.cliente?.telefono?.trim() ||
    !input.cliente?.direccion?.trim()
  ) {
    throw new Error("Los datos de contacto y dirección son obligatorios");
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error("El pedido debe contener al menos un plato");
  }

  return await createOrderInDb({
    ...input,
    idUsuarioCliente: Number(user.idUsuario)
  });
};

export const changeOrderStatus = async (
  idPedido: number,
  nuevoEstado: string,
  user: AuthenticatedUser,
  nota?: string
) => {
  const estadoUpper = nuevoEstado.toUpperCase();
  if (!ALLOWED_TRANSITIONS.includes(estadoUpper)) {
    throw new Error("Estado de pedido no permitido en esta operación");
  }

  return await updateOrderStatusInDb(
    idPedido,
    estadoUpper,
    Number(user.idUsuario),
    nota
  );
};

export const confirmDeliveryAndPayment = async (
  idPedido: number,
  user: AuthenticatedUser,
  options?: {
    nota?: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
    emailDestino?: string;
  }
) => {
  const access = await getOrderForUser(idPedido, user);
  if (access.status !== "ok") {
    return access;
  }

  const updated = await confirmOrderPaymentInDb(
    idPedido,
    Number(user.idUsuario),
    `${user.nombreCompleto} (${user.rol})`,
    options
  );
  return { status: "ok" as const, order: updated };
};

export const confirmAndSendReceiptEmail = async (
  idPedido: number,
  user: AuthenticatedUser,
  emailDestino: string
) => {
  const cleanEmail = emailDestino.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("El correo electrónico destino no es válido");
  }

  const access = await getOrderForUser(idPedido, user);
  if (access.status !== "ok") {
    return access;
  }

  if (access.order.estado === "CANCELADO" || access.order.estado === "NO_ENTREGADO") {
    throw new Error("No se puede emitir ni enviar boleta de un pedido cancelado o no entregado");
  }

  const updated = await dispatchReceiptEmailInDb(
    idPedido,
    Number(user.idUsuario),
    `${user.nombreCompleto} (${user.rol})`,
    cleanEmail
  );

  return { status: "ok" as const, order: updated };
};

export const markOrderNotDelivered = async (
  idPedido: number,
  user: AuthenticatedUser,
  data: {
    motivo: string;
    detalle: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  }
) => {
  if (!data.motivo?.trim() || !data.detalle?.trim()) {
    throw new Error("Debes indicar el motivo y el detalle de la no entrega");
  }

  return await reportFailedDeliveryInDb(
    idPedido,
    Number(user.idUsuario),
    {
      motivo: data.motivo.trim(),
      detalle: data.detalle.trim(),
      evidenciaFoto: data.evidenciaFoto,
      evidenciaNombre: data.evidenciaNombre
    }
  );
};
