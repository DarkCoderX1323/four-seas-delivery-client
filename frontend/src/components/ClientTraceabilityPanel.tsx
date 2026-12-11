import React, { useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useOrders, isOrderPaidAndDelivered } from "../context/OrderContext";
import {
  DEFAULT_LOCAL_PROMOS,
  type PromoCampaign,
  type PromoKind,
  createPromoApi,
  getPromosApi,
  togglePromoApi
} from "../services/promo.service";
import {
  getFunnelAnalyticsApi,
  type LiveSessionRecord
} from "../services/analytics.service";

type TraceFilter =
  | "TODOS"
  | "CONECTADOS"
  | "CARRITO_PENDIENTE"
  | "MAYOR_CONSUMO"
  | "TOP_PEDIDOS"
  | "SIN_PEDIDOS"
  | "DORMIDOS"
  | "CON_PEDIDOS";

interface ClientTraceRow {
  key: string;
  id: string;
  nombreCompleto: string;
  nombreUsuario: string;
  email?: string;
  telefono: string;
  distrito: string;
  registeredAccount: boolean;
  createdAt?: string;
  lastLoginAt?: string;
  isOnline: boolean;
  pendingCartItems: number;
  pendingCartAmount: number;
  totalOrders: number;
  paidOrders: number;
  failedOrders: number;
  totalSpent: number;
  favoriteDish: string;
  lastOrderId?: number;
  lastOrderDate?: string;
  puntosAcumulados: number;
  codigoReferido?: string;
  isDormant14d: boolean;
}

const LOCAL_PROMOS_KEY = "four_seas_local_promos_v1";

function loadLocalPromos(): PromoCampaign[] {
  try {
    const raw = localStorage.getItem(LOCAL_PROMOS_KEY);
    if (!raw) return DEFAULT_LOCAL_PROMOS;
    const parsed = JSON.parse(raw) as PromoCampaign[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_LOCAL_PROMOS;
  } catch {
    return DEFAULT_LOCAL_PROMOS;
  }
}

const WA_OFFERS_KEY = "four_seas_wa_offers_v1";

function loadOfferLogs(): Record<string, string> {
  try {
    const raw = localStorage.getItem(WA_OFFERS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function formatWhatsAppPhone(phone?: string): string | null {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 9 && digits.startsWith("9")) {
    return `51${digits}`;
  }
  if (digits.startsWith("51") && digits.length >= 11) {
    return digits;
  }
  return digits.length >= 8 ? digits : null;
}

function formatShortDate(iso?: string): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("es-PE", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "—";
  }
}

const OFFER_PRESETS = [
  {
    id: "taypa18",
    promoCode: "TAYPA18",
    label: "🥢 Taypa S/ 22 → S/ 18",
    text: "¡Hola {nombre}! 🏮 Te extrañamos en Chifa Four Seas. Solo por hoy disfruta nuestro Combinado Taypa (antes S/ 22) a solo S/ 18 con delivery rápido a {distrito}. Entra aquí con el cupón {cupon} aplicado: {link}"
  },
  {
    id: "welcome",
    promoCode: "VUELVE5",
    label: "🎁 S/ 5 Dcto (Nunca pidieron)",
    text: "¡Hola {nombre}! 🏮 Vemos que te registraste en Four Seas pero aún no pruebas nuestro wok. Hoy tienes S/ 5 de descuento en tu primer pedido a {distrito} usando el cupón {cupon}: {link}"
  },
  {
    id: "vip",
    promoCode: "VUELVE5",
    label: "🏆 Clientes Frecuentes (VIP)",
    text: "¡Hola {nombre}! 🥢 Gracias por pedir siempre en Four Seas (sabemos que te encanta {plato}). Tienes S/ 5 de regalo con el código {cupon} para tu próximo pedido a {distrito}: {link}"
  },
  {
    id: "cart",
    promoCode: "VUELVE5",
    label: "🛒 Carrito Abandonado",
    text: "¡Hola {nombre}! 🛒 Vimos que dejaste platos deliciosos listos en tu carrito de Four Seas. Complétalo ahora hacia {distrito} con S/ 5 de regalo usando el cupón {cupon}: {link}"
  }
];

export const ClientTraceabilityPanel: React.FC = () => {
  const {
    registeredClients,
    activeSessions,
    refreshTraceability,
    isLiveAuthApi
  } = useAuth();
  const { orders } = useOrders();

  const [referenceNowMs] = useState<number>(() => Date.now());
  const [filter, setFilter] = useState<TraceFilter>("TODOS");
  const [search, setSearch] = useState("");
  const [selectedPromoCode, setSelectedPromoCode] = useState<string>("TAYPA18");
  const [offerMessage, setOfferMessage] = useState(OFFER_PRESETS[0].text);
  const [sentOfferLogs, setSentOfferLogs] = useState<Record<string, string>>(() =>
    loadOfferLogs()
  );
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  // Gestión de campañas promocionales
  const [promos, setPromos] = useState<PromoCampaign[]>(() => loadLocalPromos());
  const [liveFunnelSessions, setLiveFunnelSessions] = useState<LiveSessionRecord[]>([]);
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);
  const [showPromoForm, setShowPromoForm] = useState(false);
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [promoTitleInput, setPromoTitleInput] = useState("");
  const [promoKindInput, setPromoKindInput] = useState<PromoKind>("PLATO_PRECIO");
  const [promoDishInput, setPromoDishInput] = useState("Taypa");
  const [promoValueInput, setPromoValueInput] = useState("18");
  const [promoAudienceInput, setPromoAudienceInput] = useState("INACTIVOS");
  const [isSavingPromo, setIsSavingPromo] = useState(false);

  useEffect(() => {
    let active = true;
    const syncPromos = async () => {
      try {
        const list = await getPromosApi(false);
        if (active && list.length > 0) {
          setPromos(list);
          try {
            localStorage.setItem(LOCAL_PROMOS_KEY, JSON.stringify(list));
          } catch {
            // Ignore
          }
        }
      } catch {
        // Mantiene campañas locales si el backend está apagado
      }
      try {
        const funnel = await getFunnelAnalyticsApi();
        if (active && Array.isArray(funnel.liveNow?.sessions)) {
          setLiveFunnelSessions(funnel.liveNow.sessions);
        }
      } catch {
        // Sin telemetría en vivo local
      }
    };
    void syncPromos();
    return () => {
      active = false;
    };
  }, []);

  const onlineClientCount = useMemo(() => {
    const uniqueClients = new Set(
      activeSessions
        .filter((s) => s.rol === "CLIENTE")
        .map((s) => s.nombreUsuario.toLowerCase())
    );
    return uniqueClients.size;
  }, [activeSessions]);

  const onlineTotalCount = useMemo(() => {
    const uniqueUsers = new Set(activeSessions.map((s) => `${s.rol}:${s.nombreUsuario.toLowerCase()}`));
    return uniqueUsers.size;
  }, [activeSessions]);

  const clientRows = useMemo<ClientTraceRow[]>(() => {
    const map = new Map<string, ClientTraceRow>();

    // 1. Incluir todos los clientes registrados (incluso con 0 pedidos)
    for (const c of registeredClients) {
      const key = c.nombreUsuario.trim().toLowerCase();
      const isOnline = activeSessions.some(
        (s) =>
          s.rol === "CLIENTE" &&
          (s.userId === c.id || s.nombreUsuario.toLowerCase() === key)
      );

      const matchingLive = liveFunnelSessions.find(
        (ls) =>
          (ls.idUsuario && ls.idUsuario === c.id) ||
          ls.nombreVisitante.toLowerCase() === c.nombreCompleto.toLowerCase()
      );

      map.set(key, {
        key,
        id: c.id,
        nombreCompleto: c.nombreCompleto,
        nombreUsuario: c.nombreUsuario,
        email: c.email,
        telefono: c.telefono || "",
        distrito: c.distrito || "San Isidro",
        registeredAccount: true,
        createdAt: c.createdAt,
        lastLoginAt: c.lastLoginAt,
        isOnline: isOnline || Boolean(matchingLive),
        pendingCartItems: matchingLive && matchingLive.etapaActual !== "COMPRADO" ? matchingLive.itemsCarrito : 0,
        pendingCartAmount: matchingLive && matchingLive.etapaActual !== "COMPRADO" ? matchingLive.montoCarrito : 0,
        totalOrders: 0,
        paidOrders: 0,
        failedOrders: 0,
        totalSpent: 0,
        favoriteDish: "Chaufa de Pollo",
        puntosAcumulados: c.puntosAcumulados ?? 0,
        codigoReferido: c.codigoReferido,
        isDormant14d: false
      });
    }

    // 2. Asociar pedidos a cada cliente (o agregar clientes históricos de pedidos)
    const dishFreqByClient = new Map<string, Map<string, number>>();

    for (const o of orders) {
      const key = (
        o.clienteUsuario ||
        o.clienteId ||
        o.cliente.nombre.trim().toLowerCase()
      ).toLowerCase();

      let row = map.get(key);
      if (!row) {
        const isOnline = activeSessions.some(
          (s) =>
            s.rol === "CLIENTE" &&
            (s.userId === o.clienteId || s.nombreUsuario.toLowerCase() === key)
        );
        row = {
          key,
          id: o.clienteId || key,
          nombreCompleto: o.cliente.nombre,
          nombreUsuario: o.clienteUsuario || key,
          email: o.cliente.email,
          telefono: o.cliente.telefono,
          distrito: o.cliente.distrito,
          registeredAccount: false,
          isOnline,
          pendingCartItems: 0,
          pendingCartAmount: 0,
          totalOrders: 0,
          paidOrders: 0,
          failedOrders: 0,
          totalSpent: 0,
          favoriteDish: "Chaufa de Pollo",
          puntosAcumulados: 0,
          isDormant14d: false
        };
        map.set(key, row);
      }

      row.totalOrders += 1;
      if (!row.telefono && o.cliente.telefono) row.telefono = o.cliente.telefono;
      if (!row.email && o.cliente.email) row.email = o.cliente.email;

      if (isOrderPaidAndDelivered(o)) {
        row.paidOrders += 1;
        row.totalSpent += o.total;
      } else if (o.estado === "NO_ENTREGADO" || o.estado === "CANCELADO") {
        row.failedOrders += 1;
      }

      if (!row.lastOrderId) {
        row.lastOrderId = o.idPedido;
        row.lastOrderDate = o.fechaHora;
      }

      let freq = dishFreqByClient.get(key);
      if (!freq) {
        freq = new Map<string, number>();
        dishFreqByClient.set(key, freq);
      }
      for (const item of o.items) {
        freq.set(item.nombre, (freq.get(item.nombre) || 0) + item.cantidad);
      }
    }

    const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;
    for (const row of map.values()) {
      if (row.totalOrders > 0 && row.lastOrderDate) {
        const parsedMs = Date.parse(row.lastOrderDate);
        if (!Number.isNaN(parsedMs) && referenceNowMs - parsedMs >= fourteenDaysMs) {
          row.isDormant14d = true;
        }
      }
    }

    for (const [key, freq] of dishFreqByClient.entries()) {
      const row = map.get(key);
      if (!row) continue;
      let topDish = "Chaufa de Pollo";
      let topQty = 0;
      for (const [dish, qty] of freq.entries()) {
        if (qty > topQty) {
          topQty = qty;
          topDish = dish;
        }
      }
      row.favoriteDish = topDish;
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.totalOrders !== a.totalOrders) return b.totalOrders - a.totalOrders;
      if (b.totalSpent !== a.totalSpent) return b.totalSpent - a.totalSpent;
      return Number(b.isOnline) - Number(a.isOnline);
    });
  }, [registeredClients, orders, activeSessions, liveFunnelSessions, referenceNowMs]);

  const topConsumers = useMemo(
    () =>
      [...clientRows]
        .filter((r) => r.totalSpent > 0)
        .sort((a, b) => b.totalSpent - a.totalSpent || b.totalOrders - a.totalOrders)
        .slice(0, 5),
    [clientRows]
  );

  const topBuyer = useMemo(
    () => topConsumers[0] || clientRows.find((r) => r.totalOrders > 0),
    [topConsumers, clientRows]
  );

  const paidBuyersCount = useMemo(
    () => clientRows.filter((r) => r.totalSpent > 0).length,
    [clientRows]
  );

  const neverOrderedCount = useMemo(
    () => clientRows.filter((r) => r.totalOrders === 0).length,
    [clientRows]
  );

  const dormantCount = useMemo(
    () => clientRows.filter((r) => r.isDormant14d).length,
    [clientRows]
  );

  const pendingCartCount = useMemo(
    () => clientRows.filter((r) => r.pendingCartItems > 0).length,
    [clientRows]
  );

  const orderedCount = useMemo(
    () => clientRows.filter((r) => r.totalOrders > 0).length,
    [clientRows]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = clientRows.filter((r) => {
      if (filter === "CONECTADOS" && !r.isOnline) return false;
      if (filter === "CARRITO_PENDIENTE" && r.pendingCartItems === 0) return false;
      if (filter === "MAYOR_CONSUMO" && r.totalSpent <= 0) return false;
      if (filter === "SIN_PEDIDOS" && r.totalOrders > 0) return false;
      if (filter === "DORMIDOS" && !r.isDormant14d) return false;
      if ((filter === "CON_PEDIDOS" || filter === "TOP_PEDIDOS") && r.totalOrders === 0) {
        return false;
      }

      if (!q) return true;
      return (
        r.nombreCompleto.toLowerCase().includes(q) ||
        r.nombreUsuario.toLowerCase().includes(q) ||
        (r.email && r.email.toLowerCase().includes(q)) ||
        r.telefono.toLowerCase().includes(q) ||
        r.distrito.toLowerCase().includes(q)
      );
    });

    if (filter === "MAYOR_CONSUMO") {
      return [...base].sort((a, b) => b.totalSpent - a.totalSpent || b.totalOrders - a.totalOrders);
    }
    if (filter === "TOP_PEDIDOS") {
      return [...base].sort((a, b) => b.totalOrders - a.totalOrders || b.totalSpent - a.totalSpent);
    }
    return base;
  }, [clientRows, filter, search]);

  const buildPromoLink = (code?: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://four-seas-delivery-client.vercel.app";
    return code ? `${origin}/?promo=${encodeURIComponent(code)}` : `${origin}/`;
  };

  const buildPersonalizedMessage = (row: ClientTraceRow) => {
    const firstName = row.nombreCompleto.split(" ")[0] || row.nombreCompleto;
    const activeCode = selectedPromoCode || "TAYPA18";
    return offerMessage
      .replace(/\{nombre\}/g, firstName)
      .replace(/\{plato\}/g, row.favoriteDish)
      .replace(/\{distrito\}/g, row.distrito || "tu distrito")
      .replace(/\{cupon\}/g, activeCode)
      .replace(/\{link\}/g, buildPromoLink(activeCode));
  };

  const handleSelectPromoForWa = (promo: PromoCampaign) => {
    setSelectedPromoCode(promo.codigo);
    const benefitText =
      promo.tipo === "PLATO_PRECIO"
        ? `nuestro ${promo.nombrePlato || "plato favorito"} a solo S/ ${promo.valor.toFixed(2)}`
        : promo.tipo === "DESCUENTO_FIJO"
          ? `S/ ${promo.valor.toFixed(2)} de descuento directo`
          : `${promo.valor}% de descuento`;

    setOfferMessage(
      `¡Hola {nombre}! 🏮 Te saluda Chifa Four Seas. Hoy activamos la promoción "${promo.titulo}": ${benefitText} con delivery a {distrito}. Entra directo con el cupón {cupon} aquí: {link}`
    );
    setPromoFeedback(`✅ Plantilla cargada con el cupón ${promo.codigo}. Ya puedes enviarla por WhatsApp.`);
    setTimeout(() => setPromoFeedback(null), 4000);
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = promoCodeInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const numericVal = Number(promoValueInput);
    if (!cleanCode || !promoTitleInput.trim() || Number.isNaN(numericVal) || numericVal <= 0) {
      setPromoFeedback("⚠️ Completa un código válido, título y valor mayor a 0.");
      return;
    }

    setIsSavingPromo(true);
    try {
      const created = await createPromoApi({
        codigo: cleanCode,
        titulo: promoTitleInput.trim(),
        tipo: promoKindInput,
        nombrePlato: promoKindInput === "PLATO_PRECIO" ? promoDishInput.trim() || "Taypa" : undefined,
        valor: numericVal,
        publicoObjetivo: promoAudienceInput
      });
      const updated = [created, ...promos.filter((p) => p.codigo !== created.codigo)];
      setPromos(updated);
      try {
        localStorage.setItem(LOCAL_PROMOS_KEY, JSON.stringify(updated));
      } catch {
        // Ignore
      }
      setPromoFeedback(`🎉 Promoción ${created.codigo} guardada correctamente.`);
    } catch {
      const localPromo: PromoCampaign = {
        idPromocion: `LOCAL-${Date.now()}`,
        codigo: cleanCode,
        titulo: promoTitleInput.trim(),
        tipo: promoKindInput,
        nombrePlato: promoKindInput === "PLATO_PRECIO" ? promoDishInput.trim() || "Taypa" : null,
        valor: numericVal,
        publicoObjetivo: promoAudienceInput,
        activa: true,
        usos: 0,
        ingresosRecuperados: 0
      };
      const updated = [localPromo, ...promos.filter((p) => p.codigo !== localPromo.codigo)];
      setPromos(updated);
      try {
        localStorage.setItem(LOCAL_PROMOS_KEY, JSON.stringify(updated));
      } catch {
        // Ignore
      }
      setPromoFeedback(`💾 Promoción ${localPromo.codigo} guardada en modo local.`);
    } finally {
      setIsSavingPromo(false);
      setPromoCodeInput("");
      setPromoTitleInput("");
      setShowPromoForm(false);
    }
  };

  const handleTogglePromo = async (promo: PromoCampaign) => {
    const nextState = !promo.activa;
    try {
      const updatedPromo = await togglePromoApi(promo.idPromocion, nextState);
      setPromos((prev) => prev.map((p) => (p.idPromocion === promo.idPromocion ? updatedPromo : p)));
    } catch {
      const updated = promos.map((p) =>
        p.idPromocion === promo.idPromocion ? { ...p, activa: nextState } : p
      );
      setPromos(updated);
      try {
        localStorage.setItem(LOCAL_PROMOS_KEY, JSON.stringify(updated));
      } catch {
        // Ignore
      }
    }
  };

  const handleMarkOfferSent = (row: ClientTraceRow) => {
    const stamp = new Date().toLocaleTimeString("es-PE", {
      hour: "2-digit",
      minute: "2-digit"
    });
    const updated = { ...sentOfferLogs, [row.key]: stamp };
    setSentOfferLogs(updated);
    try {
      localStorage.setItem(WA_OFFERS_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage errors
    }
  };

  const handleCopyFilteredPhones = async () => {
    const phones = filteredRows
      .map((r) => r.telefono.trim())
      .filter(Boolean);
    if (phones.length === 0) {
      setCopyFeedback("⚠️ No hay números en el filtro actual.");
      setTimeout(() => setCopyFeedback(null), 3000);
      return;
    }
    try {
      await navigator.clipboard.writeText(phones.join(", "));
      setCopyFeedback(`✅ Copiados ${phones.length} números al portapapeles.`);
    } catch {
      setCopyFeedback(`📋 Números: ${phones.join(", ")}`);
    }
    setTimeout(() => setCopyFeedback(null), 3500);
  };

  return (
    <div className="traceability-workspace">
      {/* Aviso solo si no hay sincronización en vivo */}
      {!isLiveAuthApi && (
        <div className="api-status-banner">
          <span className="status-mock">
            ⚠️ Mostrando datos guardados en este dispositivo (sin sincronización con el servidor)
            <button type="button" className="retry-btn" onClick={refreshTraceability}>
              🔄 Reintentar
            </button>
          </span>
        </div>
      )}

      <div className="trace-header-row">
        <div>
          <h3>📈 Trazabilidad de Clientes y Ofertas por WhatsApp</h3>
          <p className="admin-subtitle">
            Monitorea sesiones conectadas, clientes registrados, ranking de pedidos y detecta quiénes nunca han pedido para enviarles promociones por WhatsApp.
          </p>
        </div>
        <button
          type="button"
          className="refresh-btn"
          onClick={refreshTraceability}
          title="Actualizar sesiones y registros"
        >
          🔄 Actualizar en vivo
        </button>
      </div>

      {/* KPIs principales */}
      <div className="trace-kpi-grid">
        <div className="trace-kpi-card kpi-online">
          <span className="trace-kpi-label">🟢 Conectados Ahora</span>
          <strong className="trace-kpi-val">{onlineTotalCount} usuarios</strong>
          <small>{onlineClientCount} cliente(s) · {Math.max(0, onlineTotalCount - onlineClientCount)} personal en línea</small>
        </div>

        <div className="trace-kpi-card kpi-registered">
          <span className="trace-kpi-label">👥 Clientes Registrados</span>
          <strong className="trace-kpi-val">{registeredClients.length} cuentas</strong>
          <small>{clientRows.length} clientes totales en historial</small>
        </div>

        <div className="trace-kpi-card kpi-top">
          <span className="trace-kpi-label">🏆 Quienes Más Piden</span>
          <strong className="trace-kpi-val">{orderedCount} activos</strong>
          <small>
            {topBuyer
              ? `Top: ${topBuyer.nombreCompleto} (${topBuyer.totalOrders} ped. · S/ ${topBuyer.totalSpent.toFixed(2)})`
              : "Aún sin pedidos"}
          </small>
        </div>

        <div className="trace-kpi-card kpi-never">
          <span className="trace-kpi-label">😴 Nunca Han Pedido</span>
          <strong className="trace-kpi-val">{neverOrderedCount} clientes</strong>
          <small>Ideales para enviar oferta de bienvenida por WhatsApp</small>
        </div>
      </div>

      {/* Podio Top 5 Clientes que Más Consumen (S/) */}
      <section className="top-consumers-card" aria-label="Ranking Top 5 de mayor consumo">
        <div className="top-consumers-head">
          <div>
            <h4>🏆 Top Clientes que Más Consumen (S/)</h4>
            <p>Ranking ordenado por consumo real pagado (entregas confirmadas) para premiar con cupones VIP.</p>
          </div>
          {paidBuyersCount > 0 && (
            <button
              type="button"
              className="btn-view-top-table"
              onClick={() => setFilter("MAYOR_CONSUMO")}
            >
              💎 Ver ranking completo ({paidBuyersCount})
            </button>
          )}
        </div>

        {topConsumers.length === 0 ? (
          <div className="top-consumers-empty">
            Aún no hay pedidos pagados y entregados para generar el ranking de consumo.
          </div>
        ) : (
          <div className="top-consumers-grid">
            {topConsumers.map((consumer, idx) => {
              const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
              const waDigits = formatWhatsAppPhone(consumer.telefono);
              const vipMsg = `¡Hola ${consumer.nombreCompleto.split(" ")[0] || consumer.nombreCompleto}! 🏆 Gracias por ser parte de nuestro Top de clientes en Four Seas (${consumer.favoriteDish}). Te regalamos un cupón VIP para tu próximo pedido: ${buildPromoLink("VUELVE5")}`;
              return (
                <div key={consumer.key} className={`top-consumer-item rank-${idx + 1}`}>
                  <div className="tc-top-row">
                    <span className="tc-rank-badge">{medal} Puesto {idx + 1}</span>
                    <strong className="tc-amount">S/ {consumer.totalSpent.toFixed(2)}</strong>
                  </div>
                  <strong className="tc-name">{consumer.nombreCompleto}</strong>
                  <small className="tc-meta">
                    {consumer.paidOrders} pedido(s) pagado(s) · Fav: {consumer.favoriteDish} · ⭐ {consumer.puntosAcumulados} pts
                  </small>
                  {waDigits && (
                    <a
                      href={`https://wa.me/${waDigits}?text=${encodeURIComponent(vipMsg)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tc-wa-btn"
                      onClick={() => handleMarkOfferSent(consumer)}
                    >
                      💬 Premiar por WhatsApp
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Gestor de Campañas y Cupones de Recuperación */}
      <div className="promo-campaigns-section">
        <div className="promo-sec-head">
          <div>
            <h4>🎟️ Campañas Promocionales y Cupones de Recuperación</h4>
            <p>
              Crea ofertas tipo <strong>Taypa S/ 22 → S/ 18</strong> o descuentos directos y envíalas con un enlace de aplicación automática.
            </p>
          </div>
          <button
            type="button"
            className="btn-new-promo"
            onClick={() => setShowPromoForm((prev) => !prev)}
          >
            {showPromoForm ? "✕ Cerrar formulario" : "+ Crear Nueva Promoción"}
          </button>
        </div>

        {promoFeedback && <div className="promo-feedback-banner">{promoFeedback}</div>}

        {showPromoForm && (
          <form className="promo-create-form" onSubmit={handleCreatePromo}>
            <div className="promo-form-grid">
              <div className="promo-field">
                <label>Código del Cupón</label>
                <input
                  type="text"
                  placeholder="Ej: CHAUFA15"
                  value={promoCodeInput}
                  onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <div className="promo-field">
                <label>Título de Campaña</label>
                <input
                  type="text"
                  placeholder="Ej: Arroz Chaufa a S/ 15"
                  value={promoTitleInput}
                  onChange={(e) => setPromoTitleInput(e.target.value)}
                  required
                />
              </div>
              <div className="promo-field">
                <label>Tipo de Beneficio</label>
                <select
                  value={promoKindInput}
                  onChange={(e) => setPromoKindInput(e.target.value as PromoKind)}
                >
                  <option value="PLATO_PRECIO">Precio especial en plato (S/)</option>
                  <option value="DESCUENTO_FIJO">Descuento fijo al total (S/)</option>
                  <option value="PORCENTAJE">Porcentaje de descuento (%)</option>
                </select>
              </div>
              {promoKindInput === "PLATO_PRECIO" && (
                <div className="promo-field">
                  <label>Plato en Oferta</label>
                  <input
                    type="text"
                    placeholder="Ej: Taypa"
                    value={promoDishInput}
                    onChange={(e) => setPromoDishInput(e.target.value)}
                    required
                  />
                </div>
              )}
              <div className="promo-field">
                <label>{promoKindInput === "PORCENTAJE" ? "Descuento (%)" : "Precio / Dcto (S/)"}</label>
                <input
                  type="number"
                  min="1"
                  step="0.5"
                  value={promoValueInput}
                  onChange={(e) => setPromoValueInput(e.target.value)}
                  required
                />
              </div>
              <div className="promo-field">
                <label>Público Objetivo</label>
                <select
                  value={promoAudienceInput}
                  onChange={(e) => setPromoAudienceInput(e.target.value)}
                >
                  <option value="INACTIVOS">Clientes que nunca pidieron / inactivos</option>
                  <option value="FRECUENTES">Clientes frecuentes VIP</option>
                  <option value="TODOS">Todo el público</option>
                </select>
              </div>
            </div>
            <div className="promo-form-actions">
              <button type="submit" className="btn-save-promo" disabled={isSavingPromo}>
                {isSavingPromo ? "Guardando..." : "💾 Guardar Promoción"}
              </button>
            </div>
          </form>
        )}

        <div className="promo-cards-grid">
          {promos.map((promo) => (
            <div
              key={promo.idPromocion}
              className={`promo-campaign-card ${promo.activa ? "is-active" : "is-paused"} ${
                selectedPromoCode === promo.codigo ? "is-selected-wa" : ""
              }`}
            >
              <div className="promo-card-top">
                <span className="promo-code-pill">{promo.codigo}</span>
                <span className={`promo-status-badge ${promo.activa ? "on" : "off"}`}>
                  {promo.activa ? "🟢 Activa" : "⏸️ Pausada"}
                </span>
              </div>
              <strong className="promo-card-title">{promo.titulo}</strong>
              <small className="promo-card-meta">
                {promo.tipo === "PLATO_PRECIO"
                  ? `Plato "${promo.nombrePlato || "Especial"}" a S/ ${promo.valor.toFixed(2)}`
                  : promo.tipo === "DESCUENTO_FIJO"
                    ? `S/ ${promo.valor.toFixed(2)} de descuento`
                    : `${promo.valor}% de descuento`}{" "}
                · Público: {promo.publicoObjetivo}
              </small>
              <div className="promo-card-stats">
                <span>🎟️ {promo.usos} canjes</span>
                <span>💰 S/ {promo.ingresosRecuperados.toFixed(2)} recuperado</span>
              </div>
              <div className="promo-card-actions">
                <button
                  type="button"
                  className="btn-use-promo-wa"
                  onClick={() => handleSelectPromoForWa(promo)}
                >
                  💬 Usar en WhatsApp
                </button>
                <button
                  type="button"
                  className="btn-toggle-promo"
                  onClick={() => void handleTogglePromo(promo)}
                >
                  {promo.activa ? "Pausar" : "Activar"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Compositor de oferta WhatsApp */}
      <div className="wa-campaign-card">
        <div className="wa-campaign-top">
          <div>
            <h4>
              💬 Plantilla de Oferta para WhatsApp{" "}
              <span className="wa-active-coupon-tag">Cupón activo: {selectedPromoCode}</span>
            </h4>
            <p>
              Variables: <code>{"{nombre}"}</code>, <code>{"{plato}"}</code>, <code>{"{distrito}"}</code>, <code>{"{cupon}"}</code> y <code>{"{link}"}</code> (aplica la promo automáticamente).
            </p>
          </div>
          <div className="wa-presets-row">
            {OFFER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="wa-preset-btn"
                onClick={() => {
                  setSelectedPromoCode(preset.promoCode);
                  setOfferMessage(preset.text);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <textarea
          rows={2}
          className="wa-campaign-textarea"
          value={offerMessage}
          onChange={(e) => setOfferMessage(e.target.value)}
          placeholder="Escribe la oferta promocional para enviar por WhatsApp..."
        />
      </div>

      {/* Filtros y buscador */}
      <div className="trace-filters-bar">
        <div className="trace-search-box">
          <span>🔍</span>
          <input
            type="text"
            placeholder="Buscar cliente por nombre, usuario, correo, celular o distrito..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="clear-search-btn" onClick={() => setSearch("")}>
              ✕
            </button>
          )}
        </div>

        <div className="trace-chips-row">
          <button
            type="button"
            className={`audit-chip-btn ${filter === "TODOS" ? "active" : ""}`}
            onClick={() => setFilter("TODOS")}
          >
            Todos ({clientRows.length})
          </button>
          <button
            type="button"
            className={`audit-chip-btn ${filter === "CONECTADOS" ? "active" : ""}`}
            onClick={() => setFilter("CONECTADOS")}
          >
            🟢 Conectados ({clientRows.filter((r) => r.isOnline).length})
          </button>
          <button
            type="button"
            className={`audit-chip-btn ${filter === "CARRITO_PENDIENTE" ? "active" : ""}`}
            onClick={() => setFilter("CARRITO_PENDIENTE")}
          >
            🛒 Con carrito ({pendingCartCount})
          </button>
          <button
            type="button"
            className={`audit-chip-btn ${filter === "MAYOR_CONSUMO" ? "active" : ""}`}
            onClick={() => setFilter("MAYOR_CONSUMO")}
          >
            💎 Mayor consumo ({paidBuyersCount})
          </button>
          <button
            type="button"
            className={`audit-chip-btn ${filter === "TOP_PEDIDOS" ? "active" : ""}`}
            onClick={() => setFilter("TOP_PEDIDOS")}
          >
            🏆 Hacen más pedidos ({orderedCount})
          </button>
          <button
            type="button"
            className={`audit-chip-btn ${filter === "SIN_PEDIDOS" ? "active" : ""}`}
            onClick={() => setFilter("SIN_PEDIDOS")}
          >
            😴 Nunca piden ({neverOrderedCount})
          </button>
          <button
            type="button"
            className={`audit-chip-btn ${filter === "DORMIDOS" ? "active" : ""}`}
            onClick={() => setFilter("DORMIDOS")}
          >
            🕰️ Sin pedir +14d ({dormantCount})
          </button>
        </div>

        <button
          type="button"
          className="btn-copy-wa-list"
          onClick={handleCopyFilteredPhones}
        >
          📋 Copiar WhatsApps ({filteredRows.length})
        </button>
      </div>

      {copyFeedback && <div className="alert alert-success">{copyFeedback}</div>}

      {/* Tabla responsiva de trazabilidad */}
      <div className="table-responsive">
        <table className="pro-audit-table trace-table">
          <thead>
            <tr>
              <th>Conexión</th>
              <th>Cliente &amp; Registro</th>
              <th>Contacto / Correo</th>
              <th>Pedidos</th>
              <th>Consumo Pagado</th>
              <th>Segmento &amp; Puntos</th>
              <th style={{ textAlign: "center" }}>Oferta WhatsApp</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="table-empty-row">
                  <span className="empty-icon">👥</span>
                  <p>No hay clientes que coincidan con este filtro.</p>
                </td>
              </tr>
            ) : (
              filteredRows.map((row, rowIndex) => {
                const waDigits = formatWhatsAppPhone(row.telefono);
                const personalized = buildPersonalizedMessage(row);
                const waUrl = waDigits
                  ? `https://wa.me/${waDigits}?text=${encodeURIComponent(personalized)}`
                  : null;
                const lastSent = sentOfferLogs[row.key];
                const showRank = filter === "MAYOR_CONSUMO" || filter === "TOP_PEDIDOS";

                return (
                  <tr key={row.key}>
                    <td>
                      <span className={`presence-pill ${row.isOnline ? "is-online" : "is-offline"}`}>
                        {row.isOnline ? "🟢 Conectado" : "⚪ Desconectado"}
                      </span>
                      {row.pendingCartItems > 0 && (
                        <small className="trace-pending-cart-tag">
                          🛒 {row.pendingCartItems} u. · S/ {row.pendingCartAmount.toFixed(2)} sin pagar
                        </small>
                      )}
                      <small className="trace-subtime">
                        {row.lastLoginAt ? `Últ. ingreso: ${formatShortDate(row.lastLoginAt)}` : ""}
                      </small>
                    </td>

                    <td>
                      <div className="client-data-cell">
                        <strong className="client-name">
                          {showRank && (
                            <span className="trace-rank-tag">
                              {rowIndex === 0 ? "🥇 #1" : rowIndex === 1 ? "🥈 #2" : rowIndex === 2 ? "🥉 #3" : `#${rowIndex + 1}`}
                            </span>
                          )}
                          {row.nombreCompleto}
                        </strong>
                        <small className="trace-meta-line">
                          @{row.nombreUsuario} · {row.distrito}
                        </small>
                        <small className="trace-meta-line">
                          {row.registeredAccount
                            ? `Registrado: ${formatShortDate(row.createdAt)}`
                            : "Registro histórico de pedido"}
                        </small>
                      </div>
                    </td>

                    <td>
                      <div className="client-data-cell">
                        <span className="client-phone-link">📞 {row.telefono || "Sin celular"}</span>
                        {row.email && <small className="trace-meta-line">📧 {row.email}</small>}
                      </div>
                    </td>

                    <td>
                      <strong>{row.totalOrders} pedidos</strong>
                      <small className="trace-subtime">
                        {row.paidOrders} cobrados
                        {row.failedOrders > 0 ? ` · ${row.failedOrders} no ent.` : ""}
                      </small>
                    </td>

                    <td>
                      <strong className="order-total-amount">S/ {row.totalSpent.toFixed(2)}</strong>
                      {row.totalOrders > 0 && (
                        <small className="trace-subtime">Fav: {row.favoriteDish}</small>
                      )}
                    </td>

                    <td>
                      {row.totalOrders >= 2 ? (
                        <span className="segment-pill seg-vip">🏆 Frecuente</span>
                      ) : row.totalOrders === 1 ? (
                        <span className="segment-pill seg-active">🛍️ 1 Pedido</span>
                      ) : (
                        <span className="segment-pill seg-never">😴 Nunca pidió</span>
                      )}
                      <small className="trace-subtime">
                        ⭐ {row.puntosAcumulados} pts
                        {row.codigoReferido ? ` · Ref: ${row.codigoReferido}` : ""}
                      </small>
                    </td>

                    <td style={{ textAlign: "center" }}>
                      {waUrl ? (
                        <div className="wa-action-cell">
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-send-wa-offer"
                            onClick={() => handleMarkOfferSent(row)}
                          >
                            💬 Enviar Oferta
                          </a>
                          {lastSent && (
                            <small className="wa-sent-tag">✓ Enviado {lastSent}</small>
                          )}
                        </div>
                      ) : (
                        <span className="trace-subtime">Sin WhatsApp</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
