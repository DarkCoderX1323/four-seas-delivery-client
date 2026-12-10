import api from "./api";
import type { Order, OrderStatus } from "../context/OrderContext";

interface BackendOrderRecord {
  idPedido: number;
  idUsuarioCliente: string | null;
  idMotorizado?: string | null;
  motorizadoAsignado?: string;
  clienteUsuario: string | null;
  cliente: {
    nombre: string;
    telefono: string;
    email?: string;
    direccion: string;
    referencia?: string;
    distrito: string;
  };
  items: Array<{
    idProducto: string;
    nombre: string;
    precio: number;
    cantidad: number;
    observaciones?: string;
  }>;
  subtotal: number;
  costoEnvio: number;
  total: number;
  metodoPago: string;
  comentarios?: string;
  estado: string;
  fechaHora: string;
  pagoConfirmado: boolean;
  pagoConfirmadoPor?: string;
  fechaPagoConfirmado?: string;
  incidenciaEntrega?: {
    motivo: string;
    detalle: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  };
  comprobante?: {
    idComprobante: string;
    fecha: string;
    montoTotal: number;
  };
  boletaEmailEnvio?: {
    enviada: boolean;
    correoDestino: string;
    fechaHora: string;
    asunto: string;
    reenvios: number;
  };
  historialEstados: Array<{
    estado: string;
    fechaHora: string;
    usuario: string;
    nota?: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  }>;
}

function formatBackendTime(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function mapBackendOrderToFrontend(record: BackendOrderRecord): Order {
  return {
    idPedido: Number(record.idPedido),
    clienteId: record.idUsuarioCliente ? String(record.idUsuarioCliente) : undefined,
    idMotorizado: record.idMotorizado ? String(record.idMotorizado) : undefined,
    motorizadoAsignado: record.motorizadoAsignado,
    clienteUsuario: record.clienteUsuario || undefined,
    cliente: {
      nombre: record.cliente.nombre,
      telefono: record.cliente.telefono,
      email: record.cliente.email,
      direccion: record.cliente.direccion,
      referencia: record.cliente.referencia,
      distrito: record.cliente.distrito
    },
    items: (record.items || []).map((it) => ({
      idProducto: String(it.idProducto),
      nombre: it.nombre,
      precio: Number(it.precio),
      cantidad: Number(it.cantidad),
      observaciones: it.observaciones
    })),
    subtotal: Number(record.subtotal),
    costoEnvio: Number(record.costoEnvio),
    total: Number(record.total),
    metodoPago: record.metodoPago,
    comentarios: record.comentarios,
    estado: record.estado as OrderStatus,
    fechaHora: formatBackendTime(record.fechaHora),
    pagoConfirmado: Boolean(record.pagoConfirmado),
    pagoConfirmadoPor: record.pagoConfirmadoPor,
    fechaPagoConfirmado: record.fechaPagoConfirmado
      ? formatBackendTime(record.fechaPagoConfirmado)
      : undefined,
    incidenciaEntrega: record.incidenciaEntrega
      ? {
          motivo: record.incidenciaEntrega.motivo,
          detalle: record.incidenciaEntrega.detalle,
          evidenciaFoto: record.incidenciaEntrega.evidenciaFoto,
          evidenciaNombre: record.incidenciaEntrega.evidenciaNombre,
          fechaHora: formatBackendTime(record.fechaHora),
          reportadoPor: "Motorizado"
        }
      : undefined,
    comprobante: record.comprobante,
    boletaEmailEnvio: record.boletaEmailEnvio
      ? {
          ...record.boletaEmailEnvio,
          fechaHora: formatBackendTime(record.boletaEmailEnvio.fechaHora)
        }
      : undefined,
    historialEstados: (record.historialEstados || []).map((h) => ({
      estado: h.estado as OrderStatus,
      fechaHora: formatBackendTime(h.fechaHora),
      usuario: h.usuario,
      nota: h.nota,
      evidenciaFoto: h.evidenciaFoto,
      evidenciaNombre: h.evidenciaNombre
    }))
  };
}

export const getOrdersApi = async (): Promise<Order[]> => {
  const response = await api.get<{ data: BackendOrderRecord[] }>("/api/orders");
  return (response.data.data || []).map(mapBackendOrderToFrontend);
};

export const createOrderApi = async (payload: {
  cliente: {
    nombre: string;
    telefono: string;
    email?: string;
    direccion: string;
    referencia?: string;
    distrito: string;
  };
  items: Array<{
    idProducto?: string;
    nombre: string;
    precio: number;
    cantidad: number;
    observaciones?: string;
  }>;
  subtotal: number;
  costoEnvio: number;
  total: number;
  metodoPago: string;
  comentarios?: string;
}): Promise<Order> => {
  const response = await api.post<{ data: BackendOrderRecord }>("/api/orders", payload);
  return mapBackendOrderToFrontend(response.data.data);
};

export const updateOrderStatusApi = async (
  idPedido: number,
  estado: OrderStatus,
  nota?: string
): Promise<Order> => {
  const response = await api.patch<{ data: BackendOrderRecord }>(
    `/api/orders/${idPedido}/status`,
    { estado, nota }
  );
  return mapBackendOrderToFrontend(response.data.data);
};

export const confirmOrderPaymentApi = async (
  idPedido: number,
  options?: {
    nota?: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
    emailDestino?: string;
  }
): Promise<Order> => {
  const response = await api.post<{ data: BackendOrderRecord }>(
    `/api/orders/${idPedido}/confirm-payment`,
    options || {}
  );
  return mapBackendOrderToFrontend(response.data.data);
};

export const sendReceiptEmailApi = async (
  idPedido: number,
  emailDestino: string
): Promise<Order> => {
  const response = await api.post<{ data: BackendOrderRecord }>(
    `/api/orders/${idPedido}/send-receipt-email`,
    { emailDestino }
  );
  return mapBackendOrderToFrontend(response.data.data);
};

export const reportFailedDeliveryApi = async (
  idPedido: number,
  payload: {
    motivo: string;
    detalle: string;
    evidenciaFoto?: string;
    evidenciaNombre?: string;
  }
): Promise<Order> => {
  const response = await api.post<{ data: BackendOrderRecord }>(
    `/api/orders/${idPedido}/report-failed`,
    payload
  );
  return mapBackendOrderToFrontend(response.data.data);
};

export interface MotorizadoOption {
  idUsuario: string;
  nombreCompleto: string;
}

export const getMotorizadosApi = async (): Promise<MotorizadoOption[]> => {
  const response = await api.get<{ data: MotorizadoOption[] }>("/api/orders/motorizados");
  return response.data.data || [];
};

export const dispatchOrderApi = async (
  idPedido: number,
  idMotorizado: string,
  nota?: string
): Promise<Order> => {
  const response = await api.patch<{ data: BackendOrderRecord }>(
    `/api/orders/${idPedido}/dispatch`,
    { idMotorizado, nota }
  );
  return mapBackendOrderToFrontend(response.data.data);
};

export const assignMotorizadoApi = async (
  idPedido: number,
  idMotorizado: string
): Promise<Order> => {
  const response = await api.patch<{ data: BackendOrderRecord }>(
    `/api/orders/${idPedido}/motorizado`,
    { idMotorizado }
  );
  return mapBackendOrderToFrontend(response.data.data);
};
