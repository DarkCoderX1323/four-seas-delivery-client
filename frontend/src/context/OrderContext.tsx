import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getStoredAuthToken } from "../services/api";
import {
  assignMotorizadoApi,
  dispatchOrderApi,
  confirmOrderPaymentApi,
  createOrderApi,
  getOrdersApi,
  reportFailedDeliveryApi,
  sendReceiptEmailApi,
  updateOrderStatusApi
} from "../services/order.service";
import { useAuth } from "./AuthContext";

export type OrderStatus =
  | "PENDIENTE"
  | "EN_PREPARACION"
  | "LISTO_PARA_ENTREGA"
  | "EN_CAMINO"
  | "ENTREGADO"
  | "NO_ENTREGADO"
  | "CANCELADO";

export interface OrderTimelineEvent {
  estado: OrderStatus;
  fechaHora: string;
  usuario: string;
  nota?: string;
  evidenciaFoto?: string;
  evidenciaNombre?: string;
}

export interface OrderItem {
  idProducto: string;
  nombre: string;
  precio: number;
  cantidad: number;
  observaciones?: string;
}

export interface OrderDeliveryIncident {
  motivo: string;
  detalle: string;
  evidenciaFoto?: string;
  evidenciaNombre?: string;
  fechaHora: string;
  reportadoPor: string;
}

export interface OrderDeliveryEvidence {
  foto?: string;
  nombre?: string;
  nota?: string;
}

export interface OrderReceiptEmailDispatch {
  enviada: boolean;
  correoDestino: string;
  fechaHora: string;
  asunto: string;
  reenvios: number;
}

export interface Order {
  idPedido: number;
  clienteId?: string;
  clienteUsuario?: string;
  cliente: {
    nombre: string;
    telefono: string;
    email?: string;
    direccion: string;
    referencia?: string;
    distrito: string;
  };
  items: OrderItem[];
  subtotal: number;
  costoEnvio: number;
  total: number;
  metodoPago: string;
  montoEfectivo?: string;
  comentarios?: string;
  estado: OrderStatus;
  fechaHora: string;
  idMotorizado?: string;
  motorizadoAsignado?: string;
  pagoConfirmado: boolean;
  pagoConfirmadoPor?: string;
  fechaPagoConfirmado?: string;
  clienteConfirmadoPago?: boolean;
  boletaEmailEnvio?: OrderReceiptEmailDispatch;
  evidenciaEntrega?: OrderDeliveryEvidence;
  incidenciaEntrega?: OrderDeliveryIncident;
  historialEstados: OrderTimelineEvent[];
  comprobante?: {
    idComprobante: string;
    fecha: string;
    montoTotal: number;
  };
}

export const isOrderPaidAndDelivered = (order: Order): boolean =>
  order.estado === "ENTREGADO" && order.pagoConfirmado !== false;

export const isOrderOwnedByUser = (
  order: Order,
  user: { id: string; nombreUsuario: string; rol: string } | null
): boolean => {
  if (!user) return false;
  if (user.rol === "ADMINISTRADOR") return true;
  if (order.clienteId && order.clienteId === user.id) return true;
  if (
    order.clienteUsuario &&
    order.clienteUsuario.toLowerCase() === user.nombreUsuario.toLowerCase()
  ) {
    return true;
  }
  return false;
};

type NewOrderInput = Omit<
  Order,
  | "idPedido"
  | "fechaHora"
  | "estado"
  | "historialEstados"
  | "comprobante"
  | "pagoConfirmado"
  | "pagoConfirmadoPor"
  | "fechaPagoConfirmado"
  | "clienteConfirmadoPago"
  | "boletaEmailEnvio"
  | "evidenciaEntrega"
  | "incidenciaEntrega"
>;

interface OrderContextType {
  orders: Order[];
  createOrder: (orderData: NewOrderInput) => Promise<Order>;
  updateOrderStatus: (idPedido: number, nuevoEstado: OrderStatus, usuario: string, nota?: string) => Promise<void>;
  confirmOrderDeliveryAndPayment: (
    idPedido: number,
    usuario: string,
    options?: {
      nota?: string;
      evidenciaFoto?: string;
      evidenciaNombre?: string;
      emailDestino?: string;
      confirmedByClient?: boolean;
    }
  ) => Promise<void>;
  confirmClientPaymentAndEmailBoleta: (
    idPedido: number,
    usuario: string,
    emailDestino: string
  ) => Promise<{ success: boolean; message: string; comprobanteId?: string }>;
  reportFailedDelivery: (
    idPedido: number,
    usuario: string,
    data: { motivo: string; detalle: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ) => Promise<void>;
  assignMotorizado: (idPedido: number, idMotorizado: string) => Promise<void>;
  dispatchOrder: (idPedido: number, idMotorizado: string, nota?: string) => Promise<void>;
  getOrderById: (idPedido: number) => Order | undefined;
  activeOrderId: number | null;
  setActiveOrderId: (id: number | null) => void;
}

const INITIAL_ORDERS: Order[] = [];

const OrderContext = createContext<OrderContextType | undefined>(undefined);

export const OrderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();

  const [orders, setOrders] = useState<Order[]>(INITIAL_ORDERS);

  const [activeOrderId, setActiveOrderId] = useState<number | null>(null);

  // Sincronizar con PostgreSQL cuando haya sesión con token JWT
  const syncOrdersFromApi = useCallback(async () => {
    const token = getStoredAuthToken();
    if (!isAuthenticated || !user || !token) return;
    try {
      const liveOrders = await getOrdersApi();
      setOrders(liveOrders);
    } catch {
      // Mantener estado actual si backend no está disponible
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    const token = getStoredAuthToken();
    if (!isAuthenticated || !user || !token) return;

    const timer = window.setTimeout(() => {
      void syncOrdersFromApi();
    }, 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncOrdersFromApi();
      }
    }, 20000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void syncOrdersFromApi();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isAuthenticated, user, syncOrdersFromApi]);

  const replaceOrderInState = (updated: Order) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.idPedido === updated.idPedido);
      if (!exists) return [updated, ...prev];
      return prev.map((o) => (o.idPedido === updated.idPedido ? updated : o));
    });
  };

  const createOrder = async (orderData: NewOrderInput): Promise<Order> => {
    const token = getStoredAuthToken();
    if (!isAuthenticated || !user || !token) {
      throw new Error("Debes iniciar sesión con una cuenta de cliente para realizar un pedido.");
    }

    // El pedido solo se considera creado cuando el backend confirma su
    // persistencia en PostgreSQL. Nunca generar IDs ni pedidos ficticios localmente.
    const created = await createOrderApi({
      cliente: orderData.cliente,
      items: orderData.items,
      subtotal: orderData.subtotal,
      costoEnvio: orderData.costoEnvio,
      total: orderData.total,
      metodoPago: orderData.metodoPago,
      comentarios: orderData.comentarios
    });

    setOrders((prev) => [created, ...prev.filter((o) => o.idPedido !== created.idPedido)]);
    setActiveOrderId(created.idPedido);
    return created;
  };

  const updateOrderStatus = async (
    idPedido: number,
    nuevoEstado: OrderStatus,
    _usuario: string,
    nota?: string
  ): Promise<void> => {
    if (!getStoredAuthToken()) throw new Error("Debes iniciar sesión para actualizar el pedido.");
    const updated = await updateOrderStatusApi(idPedido, nuevoEstado, nota);
    replaceOrderInState(updated);
  };

  const confirmOrderDeliveryAndPayment = async (
    idPedido: number,
    _usuario: string,
    options?: {
      nota?: string;
      evidenciaFoto?: string;
      evidenciaNombre?: string;
      emailDestino?: string;
      confirmedByClient?: boolean;
    }
  ): Promise<void> => {
    if (!getStoredAuthToken()) throw new Error("Debes iniciar sesión para confirmar la entrega.");
    const updated = await confirmOrderPaymentApi(idPedido, {
      nota: options?.nota,
      evidenciaFoto: options?.evidenciaFoto,
      evidenciaNombre: options?.evidenciaNombre,
      emailDestino: options?.emailDestino
    });
    replaceOrderInState(updated);
  };

  const confirmClientPaymentAndEmailBoleta = async (
    idPedido: number,
    _usuario: string,
    emailDestino: string
  ): Promise<{ success: boolean; message: string; comprobanteId?: string }> => {
    const cleanEmail = emailDestino.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return {
        success: false,
        message: "Ingresa un correo electrónico válido para continuar."
      };
    }

    const targetOrder = orders.find((order) => order.idPedido === idPedido);
    if (!targetOrder) {
      return { success: false, message: "Pedido no encontrado." };
    }
    if (targetOrder.estado === "CANCELADO" || targetOrder.estado === "NO_ENTREGADO") {
      return {
        success: false,
        message: "No se puede confirmar el pago de un pedido cancelado o no entregado."
      };
    }

    if (!getStoredAuthToken()) {
      return {
        success: false,
        message: "Debes iniciar sesión para confirmar el pago en el servidor."
      };
    }

    try {
      const wasAlreadyDelivered =
        targetOrder.estado === "ENTREGADO" && targetOrder.pagoConfirmado;
      const updatedOrder = wasAlreadyDelivered
        ? await sendReceiptEmailApi(idPedido, cleanEmail)
        : await confirmOrderPaymentApi(idPedido, {
            nota: "Cliente confirmó recepción del pedido y pago en plataforma.",
            emailDestino: cleanEmail
          });

      replaceOrderInState(updatedOrder);
      const comprobanteId = updatedOrder.comprobante?.idComprobante;

      if (wasAlreadyDelivered) {
        return {
          success: true,
          comprobanteId,
          message: "El servidor confirmó el reenvío de la boleta."
        };
      }

      return {
        success: true,
        comprobanteId,
        message: "Pago confirmado y comprobante interno registrado. El envío por correo aún no está implementado."
      };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error
          ? error.message
          : "No se pudo confirmar el pago en el servidor."
      };
    }
  };

  const reportFailedDelivery = async (
    idPedido: number,
    _usuario: string,
    data: { motivo: string; detalle: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ): Promise<void> => {
    if (!getStoredAuthToken()) throw new Error("Debes iniciar sesión para reportar una incidencia.");
    const updated = await reportFailedDeliveryApi(idPedido, data);
    replaceOrderInState(updated);
  };

  const assignMotorizado = async (
    idPedido: number,
    idMotorizado: string
  ): Promise<void> => {
    if (!getStoredAuthToken()) throw new Error("Debes iniciar sesión para asignar un motorizado.");
    const updated = await assignMotorizadoApi(idPedido, idMotorizado);
    replaceOrderInState(updated);
  };

  const dispatchOrder = async (
    idPedido: number,
    idMotorizado: string,
    nota?: string
  ): Promise<void> => {
    if (!getStoredAuthToken()) throw new Error("Debes iniciar sesión para despachar un pedido.");
    const updated = await dispatchOrderApi(idPedido, idMotorizado, nota);
    replaceOrderInState(updated);
  };

  const getOrderById = (idPedido: number): Order | undefined => {
    return orders.find((o) => o.idPedido === idPedido);
  };

  return (
    <OrderContext.Provider
      value={{
        orders,
        createOrder,
        updateOrderStatus,
        confirmOrderDeliveryAndPayment,
        confirmClientPaymentAndEmailBoleta,
        reportFailedDelivery,
        assignMotorizado,
        dispatchOrder,
        getOrderById,
        activeOrderId,
        setActiveOrderId
      }}
    >
      {children}
    </OrderContext.Provider>
  );
};

export const useOrders = (): OrderContextType => {
  const context = useContext(OrderContext);
  if (!context) {
    throw new Error("useOrders debe ser usado dentro de un OrderProvider");
  }
  return context;
};
