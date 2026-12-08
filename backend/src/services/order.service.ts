import {
  assignMotorizadoInDb,
  dispatchOrderInDb,
  findActiveMotorizados,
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

const ROLE_TRANSITIONS: Record<string, string[]> = {
  ADMINISTRADOR: ["EN_PREPARACION", "LISTO_PARA_ENTREGA", "EN_CAMINO", "CANCELADO"],
  RECEPCION: ["CANCELADO", "EN_CAMINO"],
  COCINA: ["EN_PREPARACION", "LISTO_PARA_ENTREGA"],
  MOTORIZADO: ["EN_CAMINO"]
};

const hasRole = (user: AuthenticatedUser, ...roles: string[]) =>
  roles.includes(user.rol.toUpperCase());

export const listOrdersForUser = async (user: AuthenticatedUser) => {
  const role = user.rol.toUpperCase();
  if (role === "CLIENTE") {
    return await findOrdersByClientUser(Number(user.idUsuario));
  }
  if (role === "MOTORIZADO") {
    const assignedOrders = await findAllOrders();
    return assignedOrders.filter(
      (order) => order.idMotorizado === String(user.idUsuario)
    );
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

  const role = user.rol.toUpperCase();
  if (role === "CLIENTE" && order.idUsuarioCliente !== user.idUsuario) {
    return { status: "forbidden" as const };
  }
  if (role === "MOTORIZADO" && order.idMotorizado !== user.idUsuario) {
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
  const allowed = ROLE_TRANSITIONS[user.rol.toUpperCase()] || [];
  if (!allowed.includes(estadoUpper)) {
    throw new Error("Estado de pedido no permitido para tu rol");
  }

  // Un motorizado solo puede iniciar la ruta de un pedido asignado a su cuenta.
  if (user.rol.toUpperCase() === "MOTORIZADO") {
    const access = await getOrderForUser(idPedido, user);
    if (access.status !== "ok") {
      throw new Error("No tienes acceso a este pedido asignado");
    }
    if (estadoUpper !== "EN_CAMINO" || access.order.estado !== "LISTO_PARA_ENTREGA") {
      throw new Error("El motorizado solo puede iniciar la ruta de un pedido listo que tenga asignado");
    }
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
  if (!hasRole(user, "MOTORIZADO", "ADMINISTRADOR")) {
    return { status: "forbidden" as const };
  }

  const access = await getOrderForUser(idPedido, user);
  if (access.status !== "ok") {
    return access;
  }
  if (access.order.estado !== "EN_CAMINO") {
    throw new Error("Solo se puede confirmar la entrega de un pedido en camino");
  }

  const updated = await confirmOrderPaymentInDb(
    idPedido,
    Number(user.idUsuario),
    `${user.nombreCompleto} (${user.rol})`,
    user.rol,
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

  if (!hasRole(user, "CLIENTE", "RECEPCION", "ADMINISTRADOR")) {
    return { status: "forbidden" as const };
  }
  if (access.order.estado !== "ENTREGADO" || !access.order.pagoConfirmado) {
    throw new Error("La boleta solo puede enviarse después de confirmar la entrega y el pago");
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
  if (!hasRole(user, "MOTORIZADO", "ADMINISTRADOR")) {
    return null;
  }
  const access = await getOrderForUser(idPedido, user);
  if (access.status !== "ok") {
    return null;
  }
  if (access.order.estado !== "EN_CAMINO") {
    throw new Error("Solo se puede reportar una incidencia de un pedido en camino");
  }
  if (!data.motivo?.trim() || !data.detalle?.trim()) {
    throw new Error("Debes indicar el motivo y el detalle de la no entrega");
  }

  return await reportFailedDeliveryInDb(
    idPedido,
    Number(user.idUsuario),
    user.rol,
    {
      motivo: data.motivo.trim(),
      detalle: data.detalle.trim(),
      evidenciaFoto: data.evidenciaFoto,
      evidenciaNombre: data.evidenciaNombre
    }
  );
};

export const listMotorizados = async (user: AuthenticatedUser) => {
  if (!hasRole(user, "ADMINISTRADOR", "RECEPCION")) {
    throw new Error("No tienes permisos para consultar la flota");
  }
  return findActiveMotorizados();
};

export const dispatchOrder = async (
  idPedido: number,
  idMotorizado: number,
  user: AuthenticatedUser,
  nota?: string
) => {
  if (!hasRole(user, "ADMINISTRADOR", "RECEPCION")) {
    return { status: "forbidden" as const };
  }
  const updated = await dispatchOrderInDb(
    idPedido,
    idMotorizado,
    Number(user.idUsuario),
    nota
  );
  return updated
    ? { status: "ok" as const, order: updated }
    : { status: "not_found" as const };
};

export const assignOrderMotorizado = async (
  idPedido: number,
  idMotorizado: number,
  user: AuthenticatedUser
) => {
  if (!hasRole(user, "ADMINISTRADOR", "RECEPCION")) {
    return { status: "forbidden" as const };
  }
  const updated = await assignMotorizadoInDb(
    idPedido,
    idMotorizado,
    Number(user.idUsuario)
  );
  return updated
    ? { status: "ok" as const, order: updated }
    : { status: "not_found" as const };
};
