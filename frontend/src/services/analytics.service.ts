import api from "./api";

export type VisitStage = "CARTA" | "CARRITO" | "CHECKOUT" | "COMPRADO";

export interface LiveSessionRecord {
  sessionId: string;
  idUsuario: string | null;
  nombreVisitante: string;
  rol: string;
  etapaActual: VisitStage;
  itemsCarrito: number;
  montoCarrito: number;
  distrito: string | null;
  ultimaActividad: string;
}

export interface FunnelAnalyticsPayload {
  liveNow: {
    totalConnected: number;
    visitorsCount: number;
    clientsCount: number;
    staffCount: number;
    withCartCount: number;
    inCheckoutCount: number;
    activeCartValue: number;
    sessions: LiveSessionRecord[];
  };
  funnel24h: {
    visits: number;
    addedToCart: number;
    startedCheckout: number;
    completedOrders: number;
    conversionRate: number;
    cartDropRate: number;
    checkoutDropRate: number;
  };
  frictionReasons: Array<{
    tipoEvento: string;
    total: number;
    ultimoDetalle: string | null;
    ultimaVez: string;
  }>;
  retention: {
    neverOrderedCount: number;
    inactive7dCount: number;
    dormantBuyers14dCount: number;
    vipBuyersCount: number;
    promoUsesTotal: number;
    recoveredRevenueTotal: number;
  };
}

const VISIT_SESSION_KEY = "four_seas_visit_session_v1";
const REFERRAL_SESSION_KEY = "four_seas_pending_referral_v1";

export function getVisitSessionId(): string {
  try {
    const existing = sessionStorage.getItem(VISIT_SESSION_KEY);
    if (existing) return existing;
    const next = `vis_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(VISIT_SESSION_KEY, next);
    return next;
  } catch {
    return `vis_${Date.now()}`;
  }
}

export function getSavedPendingReferral(): string {
  try {
    return sessionStorage.getItem(REFERRAL_SESSION_KEY) || "";
  } catch {
    return "";
  }
}

export function savePendingReferral(code: string): void {
  try {
    if (code.trim()) {
      sessionStorage.setItem(REFERRAL_SESSION_KEY, code.trim().toUpperCase());
    } else {
      sessionStorage.removeItem(REFERRAL_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export const sendVisitHeartbeatApi = async (payload: {
  sessionId: string;
  nombreVisitante: string;
  rol: string;
  etapaActual: VisitStage;
  itemsCarrito: number;
  montoCarrito: number;
  distrito?: string;
}): Promise<void> => {
  await api.post("/api/analytics/heartbeat", payload);
};

export const trackFunnelEventApi = async (payload: {
  tipoEvento: string;
  detalle?: string;
  distrito?: string;
  monto?: number;
}): Promise<void> => {
  try {
    await api.post("/api/analytics/event", {
      sessionId: getVisitSessionId(),
      ...payload
    });
  } catch {
    // Telemetría no bloqueante
  }
};

export const getFunnelAnalyticsApi = async (): Promise<FunnelAnalyticsPayload> => {
  const response = await api.get<{ data: FunnelAnalyticsPayload }>("/api/analytics/funnel");
  return response.data.data;
};
