import api from "./api";
import type { CartItem } from "../context/CartContext";

export type PromoKind = "PLATO_PRECIO" | "DESCUENTO_FIJO" | "PORCENTAJE";

export interface PromoCampaign {
  idPromocion: string;
  codigo: string;
  titulo: string;
  tipo: PromoKind;
  nombrePlato: string | null;
  valor: number;
  publicoObjetivo: string;
  activa: boolean;
  usos: number;
  ingresosRecuperados: number;
  fechaCreacion?: string;
}

export const DEFAULT_LOCAL_PROMOS: PromoCampaign[] = [
  {
    idPromocion: "local_taypa18",
    codigo: "TAYPA18",
    titulo: "Oferta Reactivación: Taypa de S/ 22 a S/ 18",
    tipo: "PLATO_PRECIO",
    nombrePlato: "Taypa",
    valor: 18.0,
    publicoObjetivo: "INACTIVOS",
    activa: true,
    usos: 0,
    ingresosRecuperados: 0
  },
  {
    idPromocion: "local_vuelve5",
    codigo: "VUELVE5",
    titulo: "Bono S/ 5.00 para tu próximo pedido",
    tipo: "DESCUENTO_FIJO",
    nombrePlato: null,
    valor: 5.0,
    publicoObjetivo: "NUNCA_PIDIERON",
    activa: true,
    usos: 0,
    ingresosRecuperados: 0
  }
];

export function calculatePromoDiscount(
  promo: PromoCampaign | null,
  cart: CartItem[],
  subtotal: number
): { discount: number; detail: string } {
  if (!promo || !promo.activa || subtotal <= 0) {
    return { discount: 0, detail: "" };
  }

  if (promo.tipo === "PLATO_PRECIO" && promo.nombrePlato) {
    const target = promo.nombrePlato.trim().toLowerCase();
    let totalSaved = 0;
    let matchedQty = 0;

    for (const item of cart) {
      if (item.product.nombre.toLowerCase().includes(target)) {
        const unitPrice = parseFloat(item.product.precio) || 0;
        if (unitPrice > promo.valor) {
          totalSaved += (unitPrice - promo.valor) * item.quantity;
          matchedQty += item.quantity;
        }
      }
    }

    if (matchedQty === 0) {
      return {
        discount: 0,
        detail: `Agrega "${promo.nombrePlato}" a tu carrito para llevarlo a S/ ${promo.valor.toFixed(2)}.`
      };
    }

    const rounded = Number(totalSaved.toFixed(2));
    return {
      discount: rounded,
      detail: `${matchedQty} plato(s) "${promo.nombrePlato}" a precio oferta S/ ${promo.valor.toFixed(2)} (-S/ ${rounded.toFixed(2)})`
    };
  }

  if (promo.tipo === "PORCENTAJE") {
    const discount = Number(Math.min(subtotal, (subtotal * promo.valor) / 100).toFixed(2));
    return {
      discount,
      detail: `${promo.valor}% de descuento aplicado (-S/ ${discount.toFixed(2)})`
    };
  }

  const discount = Number(Math.min(subtotal, promo.valor).toFixed(2));
  return {
    discount,
    detail: `Cupón ${promo.codigo} (-S/ ${discount.toFixed(2)})`
  };
}

export const getPromosApi = async (onlyActive = false): Promise<PromoCampaign[]> => {
  const response = await api.get<{ data: PromoCampaign[] }>("/api/promos", {
    params: onlyActive ? { active: "true" } : undefined
  });
  return response.data.data;
};

export const validatePromoCodeApi = async (code: string): Promise<PromoCampaign> => {
  const clean = encodeURIComponent(code.trim().toUpperCase());
  const response = await api.get<{ data: PromoCampaign }>(`/api/promos/validate/${clean}`);
  return response.data.data;
};

export const createPromoApi = async (payload: {
  codigo: string;
  titulo: string;
  tipo: PromoKind;
  nombrePlato?: string;
  valor: number;
  publicoObjetivo: string;
}): Promise<PromoCampaign> => {
  const response = await api.post<{ data: PromoCampaign }>("/api/promos", payload);
  return response.data.data;
};

export const togglePromoApi = async (
  idPromocion: string,
  activa: boolean
): Promise<PromoCampaign> => {
  const response = await api.patch<{ data: PromoCampaign }>(`/api/promos/${idPromocion}`, {
    activa
  });
  return response.data.data;
};
