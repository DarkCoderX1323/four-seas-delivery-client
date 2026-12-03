import React, { createContext, useContext, useEffect, useState } from "react";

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

export interface Order {
  idPedido: number;
  clienteId?: string;
  clienteUsuario?: string;
  cliente: {
    nombre: string;
    telefono: string;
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
  motorizadoAsignado?: string;
  pagoConfirmado: boolean;
  pagoConfirmadoPor?: string;
  fechaPagoConfirmado?: string;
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
  | "evidenciaEntrega"
  | "incidenciaEntrega"
>;

interface OrderContextType {
  orders: Order[];
  createOrder: (orderData: NewOrderInput) => Order;
  updateOrderStatus: (idPedido: number, nuevoEstado: OrderStatus, usuario: string, nota?: string) => void;
  confirmOrderDeliveryAndPayment: (
    idPedido: number,
    usuario: string,
    options?: { nota?: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ) => void;
  reportFailedDelivery: (
    idPedido: number,
    usuario: string,
    data: { motivo: string; detalle: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ) => void;
  assignMotorizado: (idPedido: number, motorizadoNombre: string, usuario: string) => void;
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

export const OrderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(ORDERS_KEY);
      return saved ? JSON.parse(saved) : INITIAL_ORDERS;
    } catch {
      return INITIAL_ORDERS;
    }
  });

  const [activeOrderId, setActiveOrderId] = useState<number | null>(null);

  // Guardar en localStorage
  useEffect(() => {
    try {
      localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
    } catch {
      // Ignore storage errors
    }
  }, [orders]);

  // PROCESO 100% MANUAL: Cada usuario (Cliente, Recepción, Cocina, Motorizado, Admin)
  // debe ejecutar su respectiva acción manualmente.

  const buildOfficialReceipt = (order: Order) =>
    order.comprobante || {
      idComprobante: `B001-${String(Math.floor(1000 + Math.random() * 9000))}`,
      fecha: new Date().toLocaleDateString("es-PE"),
      montoTotal: order.total
    };

  const createOrder = (orderData: NewOrderInput): Order => {
    const idPedido = Math.floor(100000 + Math.random() * 900000);
    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    const newOrder: Order = {
      ...orderData,
      idPedido,
      fechaHora: nowStr,
      estado: "PENDIENTE",
      pagoConfirmado: false,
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
    options?: { nota?: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ) => {
    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const noteText =
      options?.nota?.trim() ||
      "Pedido entregado en mano al cliente y pago verificado e ingresado en sistema.";

    setOrders((prev) =>
      prev.map((order) => {
        if (order.idPedido !== idPedido) return order;

        const officialReceipt = buildOfficialReceipt(order);

        return {
          ...order,
          estado: "ENTREGADO",
          pagoConfirmado: true,
          pagoConfirmadoPor: usuario,
          fechaPagoConfirmado: nowStr,
          comprobante: officialReceipt,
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
              nota: `${noteText} (Comprobante ${officialReceipt.idComprobante} emitido)`,
              evidenciaFoto: options?.evidenciaFoto,
              evidenciaNombre: options?.evidenciaNombre
            }
          ]
        };
      })
    );
  };

  const reportFailedDelivery = (
    idPedido: number,
    usuario: string,
    data: { motivo: string; detalle: string; evidenciaFoto?: string; evidenciaNombre?: string }
  ) => {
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

  const assignMotorizado = (idPedido: number, motorizadoNombre: string, usuario: string) => {
    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    setOrders((prev) =>
      prev.map((order) => {
        if (order.idPedido !== idPedido) return order;

        return {
          ...order,
          motorizadoAsignado: motorizadoNombre,
          historialEstados: [
            ...order.historialEstados,
            {
              estado: order.estado,
              fechaHora: nowStr,
              usuario,
              nota: `Motorizado asignado manualmente: ${motorizadoNombre}`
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
