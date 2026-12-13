import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getStoredAuthToken, isBackendUnavailableError } from "../services/api";
import {
  assignOrderRiderApi,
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
  descuento?: number;
  codigoPromocion?: string;
  puntosCanjeados?: number;
  descuentoPuntos?: number;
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
  updateOrderStatus: (idPedido: number, nuevoEstado: OrderStatus, usuario: string, nota?: string) => void;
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
  ) => void;
  confirmClientPaymentAndEmailBoleta: (
    idPedido: number,
    usuario: string,
    emailDestino: string
  ) => Promise<{ success: boolean; message: string; comprobanteId?: string }>;
  reportFailedDelivery: (
    idPedido: number,
    usuario: string,
    data: { motivo: string; detalle: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ) => void;
  assignMotorizado: (
    idPedido: number,
    motorizadoNombre: string,
    usuario: string,
    idMotorizado?: string | number
  ) => void;
  getOrderById: (idPedido: number) => Order | undefined;
  activeOrderId: number | null;
  setActiveOrderId: (id: number | null) => void;
}

const ORDERS_KEY = "four_seas_complete_orders_v3";

const INITIAL_ORDERS: Order[] = [
  {
    idPedido: 502814,
    clienteId: "cli_carlos_chang_demo",
    clienteUsuario: "carlos_chang",
    cliente: {
      nombre: "Carlos Chang",
      telefono: "987654321",
      direccion: "Av. Conquistadores 450",
      referencia: "Dpto 302, timbre blanco",
      distrito: "San Isidro"
    },
    items: [
      { idProducto: "1", nombre: "Chaufa de Pollo", precio: 15.0, cantidad: 2, observaciones: "Sin cebollita china" },
      { idProducto: "8", nombre: "Pollo Chijaukay", precio: 19.0, cantidad: 1, observaciones: "Salsa aparte" }
    ],
    subtotal: 49.0,
    costoEnvio: 5.0,
    total: 54.0,
    metodoPago: "YAPE",
    estado: "PENDIENTE",
    pagoConfirmado: false,
    fechaHora: new Date(Date.now() - 5 * 60000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    motorizadoAsignado: "Pedro Quispe (Moto 02)",
    historialEstados: [
      {
        estado: "PENDIENTE",
        fechaHora: new Date(Date.now() - 5 * 60000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        usuario: "Cliente (Web)",
        nota: "Pedido recibido en Four Seas International House. En espera de confirmación por Recepción."
      }
    ]
  }
];

const OrderContext = createContext<OrderContextType | undefined>(undefined);

function sanitizeStoredOrders(rawList: unknown): Order[] {
  if (!Array.isArray(rawList)) return INITIAL_ORDERS;
  return rawList
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((o) => {
      const cli = (o.cliente && typeof o.cliente === "object"
        ? o.cliente
        : {}) as Partial<Order["cliente"]>;
      return {
        ...(o as unknown as Order),
        idPedido: Number(o.idPedido || 0),
        cliente: {
          nombre: cli.nombre || "Cliente Four Seas",
          telefono: cli.telefono || "999000000",
          email: cli.email,
          direccion: cli.direccion || "Dirección por confirmar",
          referencia: cli.referencia,
          distrito: cli.distrito || "San Isidro"
        },
        items: Array.isArray(o.items) ? (o.items as OrderItem[]) : [],
        subtotal: Number(o.subtotal ?? o.total ?? 0),
        costoEnvio: Number(o.costoEnvio ?? 0),
        total: Number(o.total ?? 0),
        metodoPago: typeof o.metodoPago === "string" && o.metodoPago ? o.metodoPago : "EFECTIVO",
        estado: (typeof o.estado === "string" ? o.estado : "PENDIENTE") as OrderStatus,
        fechaHora: typeof o.fechaHora === "string" ? o.fechaHora : "",
        pagoConfirmado: Boolean(o.pagoConfirmado),
        historialEstados: Array.isArray(o.historialEstados)
          ? (o.historialEstados as OrderTimelineEvent[])
          : []
      };
    });
}

export const OrderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();

  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(ORDERS_KEY);
      return saved ? sanitizeStoredOrders(JSON.parse(saved)) : INITIAL_ORDERS;
    } catch {
      return INITIAL_ORDERS;
    }
  });

  const [activeOrderId, setActiveOrderId] = useState<number | null>(null);

  // Guardar en localStorage como caché/respaldo
  useEffect(() => {
    try {
      localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
    } catch {
      // Ignore storage errors
    }
  }, [orders]);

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

  // Sincronizar avances entre pestañas del navegador
  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === ORDERS_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          if (Array.isArray(parsed)) {
            setOrders(parsed);
          }
        } catch {
          // Ignore malformed storage payload
        }
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  const buildOfficialReceipt = (order: Order) =>
    order.comprobante || {
      idComprobante: `B001-${String(Math.floor(1000 + Math.random() * 9000))}`,
      fecha: new Date().toLocaleDateString("es-PE"),
      montoTotal: order.total
    };

  const replaceOrderInState = (updated: Order) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.idPedido === updated.idPedido);
      if (!exists) return [updated, ...prev];
      return prev.map((o) => (o.idPedido === updated.idPedido ? updated : o));
    });
  };

  const createOrder = async (orderData: NewOrderInput): Promise<Order> => {
    const token = getStoredAuthToken();
    if (token) {
      try {
        const created = await createOrderApi({
          cliente: orderData.cliente,
          items: orderData.items,
          subtotal: orderData.subtotal,
          costoEnvio: orderData.costoEnvio,
          total: orderData.total,
          metodoPago: orderData.metodoPago,
          comentarios: orderData.comentarios,
          codigoPromocion: orderData.codigoPromocion,
          descuento: orderData.descuento,
          puntosCanjeados: orderData.puntosCanjeados,
          descuentoPuntos: orderData.descuentoPuntos
        });
        setOrders((prev) => [created, ...prev.filter((o) => o.idPedido !== created.idPedido)]);
        setActiveOrderId(created.idPedido);
        return created;
      } catch (error) {
        if (!isBackendUnavailableError(error)) {
          throw error;
        }
      }
    }

    const idPedido = Math.floor(100000 + Math.random() * 899999);
    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    const newOrder: Order = {
      ...orderData,
      idPedido,
      estado: "PENDIENTE",
      pagoConfirmado: false,
      fechaHora: nowStr,
      historialEstados: [
        {
          estado: "PENDIENTE",
          fechaHora: nowStr,
          usuario: `${orderData.cliente.nombre} (Cliente)`,
          nota: "Pedido ingresado manualmente por el cliente. En espera de aprobación por Recepción."
        }
      ]
    };

    setOrders((prev) => [newOrder, ...prev]);
    setActiveOrderId(idPedido);
    return newOrder;
  };

  const updateOrderStatus = (
    idPedido: number,
    nuevoEstado: OrderStatus,
    usuario: string,
    nota?: string
  ) => {
    const token = getStoredAuthToken();
    if (token) {
      void updateOrderStatusApi(idPedido, nuevoEstado, nota)
        .then(replaceOrderInState)
        .catch(() => {
          // Si falla la sincronización remota, ya aplicamos actualización optimista
        });
    }

    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    setOrders((prev) =>
      prev.map((order) => {
        if (order.idPedido !== idPedido) return order;

        const isPaid =
          nuevoEstado === "ENTREGADO"
            ? true
            : nuevoEstado === "CANCELADO" || nuevoEstado === "NO_ENTREGADO"
            ? false
            : order.pagoConfirmado;

        const nextReceipt =
          nuevoEstado === "ENTREGADO"
            ? buildOfficialReceipt(order)
            : nuevoEstado === "CANCELADO" || nuevoEstado === "NO_ENTREGADO"
            ? undefined
            : order.comprobante;

        return {
          ...order,
          estado: nuevoEstado,
          pagoConfirmado: isPaid,
          pagoConfirmadoPor: nuevoEstado === "ENTREGADO" ? usuario : order.pagoConfirmadoPor,
          fechaPagoConfirmado: nuevoEstado === "ENTREGADO" ? nowStr : order.fechaPagoConfirmado,
          comprobante: nextReceipt,
          historialEstados: [
            ...order.historialEstados,
            {
              estado: nuevoEstado,
              fechaHora: nowStr,
              usuario,
              nota: nota || `Estado actualizado manualmente a ${nuevoEstado}`
            }
          ]
        };
      })
    );
  };

  const confirmOrderDeliveryAndPayment = (
    idPedido: number,
    usuario: string,
    options?: {
      nota?: string;
      evidenciaFoto?: string;
      evidenciaNombre?: string;
      emailDestino?: string;
      confirmedByClient?: boolean;
    }
  ) => {
    const token = getStoredAuthToken();
    if (token) {
      void confirmOrderPaymentApi(idPedido, {
        nota: options?.nota,
        evidenciaFoto: options?.evidenciaFoto,
        evidenciaNombre: options?.evidenciaNombre,
        emailDestino: options?.emailDestino
      })
        .then(replaceOrderInState)
        .catch(() => {
          // Respaldo optimista local
        });
    }

    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const noteText =
      options?.nota?.trim() ||
      "Pedido entregado en mano al cliente y pago verificado e ingresado en sistema.";

    setOrders((prev) =>
      prev.map((order) => {
        if (order.idPedido !== idPedido) return order;

        const officialReceipt = buildOfficialReceipt(order);
        const targetEmail = (options?.emailDestino || order.cliente.email || "").trim().toLowerCase();
        const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail);
        const nextEmailDispatch: OrderReceiptEmailDispatch | undefined = hasValidEmail
          ? {
              enviada: true,
              correoDestino: targetEmail,
              fechaHora: nowStr,
              asunto: `Boleta Electrónica ${officialReceipt.idComprobante} - Four Seas`,
              reenvios: (order.boletaEmailEnvio?.reenvios || 0) + 1
            }
          : order.boletaEmailEnvio;

        return {
          ...order,
          cliente: hasValidEmail ? { ...order.cliente, email: targetEmail } : order.cliente,
          estado: "ENTREGADO",
          pagoConfirmado: true,
          pagoConfirmadoPor: usuario,
          fechaPagoConfirmado: nowStr,
          clienteConfirmadoPago: options?.confirmedByClient ? true : order.clienteConfirmadoPago,
          comprobante: officialReceipt,
          boletaEmailEnvio: nextEmailDispatch,
          evidenciaEntrega:
            options?.evidenciaFoto || options?.nota
              ? {
                  foto: options?.evidenciaFoto,
                  nombre: options?.evidenciaNombre,
                  nota: options?.nota?.trim()
                }
              : order.evidenciaEntrega,
          historialEstados: [
            ...order.historialEstados,
            {
              estado: "ENTREGADO",
              fechaHora: nowStr,
              usuario,
              nota: hasValidEmail
                ? `${noteText} (Comprobante ${officialReceipt.idComprobante} emitido y enviado a ${targetEmail})`
                : `${noteText} (Comprobante ${officialReceipt.idComprobante} emitido)`,
              evidenciaFoto: options?.evidenciaFoto,
              evidenciaNombre: options?.evidenciaNombre
            }
          ]
        };
      })
    );
  };

  const confirmClientPaymentAndEmailBoleta = async (
    idPedido: number,
    usuario: string,
    emailDestino: string
  ): Promise<{ success: boolean; message: string; comprobanteId?: string }> => {
    const cleanEmail = emailDestino.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return {
        success: false,
        message: "Ingresa un correo electrónico válido (ej. tu_nombre@gmail.com) para enviar la boleta."
      };
    }

    const targetOrder = orders.find((o) => o.idPedido === idPedido);
    if (!targetOrder) {
      return { success: false, message: "Pedido no encontrado." };
    }
    if (targetOrder.estado === "CANCELADO" || targetOrder.estado === "NO_ENTREGADO") {
      return {
        success: false,
        message: "No se puede emitir ni enviar boleta para un pedido cancelado o no entregado."
      };
    }

    const token = getStoredAuthToken();
    const wasAlreadyDelivered = targetOrder.estado === "ENTREGADO" && targetOrder.pagoConfirmado;

    if (token) {
      try {
        const updatedOrder = wasAlreadyDelivered
          ? await sendReceiptEmailApi(idPedido, cleanEmail)
          : await confirmOrderPaymentApi(idPedido, {
              nota: "Cliente confirmó recepción del pedido y pago en plataforma.",
              emailDestino: cleanEmail
            });
        replaceOrderInState(updatedOrder);
        const compId = updatedOrder.comprobante?.idComprobante || "";
        return {
          success: true,
          comprobanteId: compId,
          message: `✅ Pago confirmado. Boleta ${compId} enviada al correo ${cleanEmail}.`
        };
      } catch (error) {
        if (!isBackendUnavailableError(error)) {
          return {
            success: false,
            message: "No se pudo emitir ni enviar la boleta en el servidor."
          };
        }
      }
    }

    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const officialReceipt = buildOfficialReceipt(targetOrder);

    setOrders((prev) =>
      prev.map((order) => {
        if (order.idPedido !== idPedido) return order;
        const receipt = buildOfficialReceipt(order);
        const reenvios = (order.boletaEmailEnvio?.reenvios || 0) + 1;

        return {
          ...order,
          cliente: { ...order.cliente, email: cleanEmail },
          estado: "ENTREGADO",
          pagoConfirmado: true,
          pagoConfirmadoPor: order.pagoConfirmadoPor || usuario,
          fechaPagoConfirmado: order.fechaPagoConfirmado || nowStr,
          clienteConfirmadoPago: true,
          comprobante: receipt,
          boletaEmailEnvio: {
            enviada: true,
            correoDestino: cleanEmail,
            fechaHora: nowStr,
            asunto: `Boleta Electrónica ${receipt.idComprobante} - Four Seas`,
            reenvios
          },
          historialEstados: [
            ...order.historialEstados,
            {
              estado: "ENTREGADO",
              fechaHora: nowStr,
              usuario,
              nota: wasAlreadyDelivered
                ? `Cliente confirmó pago y la Boleta ${receipt.idComprobante} fue enviada al correo ${cleanEmail}.`
                : `Cliente confirmó entrega y pago; Boleta ${receipt.idComprobante} emitida y enviada al correo ${cleanEmail}.`
            }
          ]
        };
      })
    );

    return {
      success: true,
      comprobanteId: officialReceipt.idComprobante,
      message: `✅ Pago confirmado. Boleta ${officialReceipt.idComprobante} enviada al correo ${cleanEmail}.`
    };
  };

  const reportFailedDelivery = (
    idPedido: number,
    usuario: string,
    data: { motivo: string; detalle: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ) => {
    const token = getStoredAuthToken();
    if (token) {
      void reportFailedDeliveryApi(idPedido, data)
        .then(replaceOrderInState)
        .catch(() => {
          // Respaldo optimista local
        });
    }

    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const motivoLimpio = data.motivo.trim();
    const detalleLimpio = data.detalle.trim();
    const notaHistorial = detalleLimpio
      ? `Entrega no realizada (${motivoLimpio}): ${detalleLimpio}. Pago NO recibido (S/ 0.00 en caja, sin boleta).`
      : `Entrega no realizada (${motivoLimpio}). Pago NO recibido (S/ 0.00 en caja, sin boleta).`;

    setOrders((prev) =>
      prev.map((order) => {
        if (order.idPedido !== idPedido) return order;

        return {
          ...order,
          estado: "NO_ENTREGADO",
          pagoConfirmado: false,
          comprobante: undefined,
          incidenciaEntrega: {
            motivo: motivoLimpio,
            detalle: detalleLimpio,
            evidenciaFoto: data.evidenciaFoto,
            evidenciaNombre: data.evidenciaNombre,
            fechaHora: nowStr,
            reportadoPor: usuario
          },
          historialEstados: [
            ...order.historialEstados,
            {
              estado: "NO_ENTREGADO",
              fechaHora: nowStr,
              usuario,
              nota: notaHistorial,
              evidenciaFoto: data.evidenciaFoto,
              evidenciaNombre: data.evidenciaNombre
            }
          ]
        };
      })
    );
  };

  const assignMotorizado = (
    idPedido: number,
    motorizadoNombre: string,
    usuario: string,
    idMotorizado?: string | number
  ) => {
    const token = getStoredAuthToken();
    if (token) {
      void assignOrderRiderApi(idPedido, {
        idMotorizado,
        motorizadoNombre
      })
        .then(replaceOrderInState)
        .catch(() => {
          // Respaldo optimista local
        });
    }

    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    setOrders((prev) =>
      prev.map((order) => {
        if (order.idPedido !== idPedido) return order;

        return {
          ...order,
          idMotorizado: idMotorizado ? String(idMotorizado) : order.idMotorizado,
          motorizadoAsignado: motorizadoNombre,
          historialEstados: [
            ...order.historialEstados,
            {
              estado: order.estado,
              fechaHora: nowStr,
              usuario,
              nota: `Motorizado asignado: ${motorizadoNombre}`
            }
          ]
        };
      })
    );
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
