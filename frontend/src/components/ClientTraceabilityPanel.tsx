import React, { useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useOrders, isOrderPaidAndDelivered } from "../context/OrderContext";

type TraceFilter = "TODOS" | "CONECTADOS" | "TOP_PEDIDOS" | "SIN_PEDIDOS" | "CON_PEDIDOS";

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
  totalOrders: number;
  paidOrders: number;
  failedOrders: number;
  totalSpent: number;
  favoriteDish: string;
  lastOrderId?: number;
  lastOrderDate?: string;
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
    id: "welcome",
    label: "🎁 Para los que nunca pidieron",
    text: "¡Hola {nombre}! 🏮 Te saluda Chifa Four Seas. Vemos que te registraste con nosotros pero aún no pruebas nuestro wok. Hoy tienes 15% DCTO o delivery gratis a {distrito} en tu primer pedido. ¡Pide aquí!"
  },
  {
    id: "vip",
    label: "🏆 Para clientes frecuentes",
    text: "¡Hola {nombre}! 🥢 Gracias por ser parte de la familia Four Seas (sabemos que te encanta {plato}). Hoy tenemos una promoción especial exclusiva para ti en {distrito}. ¿Te enviamos la carta?"
  },
  {
    id: "general",
    label: "🔥 Promo del día",
    text: "¡Hola {nombre}! 🏮 Hoy en Chifa Four Seas tenemos combos especiales al wok recién hechos con envío rápido a {distrito}. ¡Aprovecha nuestra oferta de hoy!"
  }
];

export const ClientTraceabilityPanel: React.FC = () => {
  const {
    registeredClients,
    activeSessions,
    refreshTraceability,
    isLiveAuthApi,
    authApiNotice
  } = useAuth();
  const { orders } = useOrders();

  const [filter, setFilter] = useState<TraceFilter>("TODOS");
  const [search, setSearch] = useState("");
  const [offerMessage, setOfferMessage] = useState(OFFER_PRESETS[0].text);
  const [sentOfferLogs, setSentOfferLogs] = useState<Record<string, string>>(() =>
    loadOfferLogs()
  );
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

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
        isOnline,
        totalOrders: 0,
        paidOrders: 0,
        failedOrders: 0,
        totalSpent: 0,
        favoriteDish: "Chaufa de Pollo"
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
          totalOrders: 0,
          paidOrders: 0,
          failedOrders: 0,
          totalSpent: 0,
          favoriteDish: "Chaufa de Pollo"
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
  }, [registeredClients, orders, activeSessions]);

  const topBuyer = useMemo(
    () => clientRows.find((r) => r.totalOrders > 0),
    [clientRows]
  );

  const neverOrderedCount = useMemo(
    () => clientRows.filter((r) => r.totalOrders === 0).length,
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
      if (filter === "SIN_PEDIDOS" && r.totalOrders > 0) return false;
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

    if (filter === "TOP_PEDIDOS") {
      return [...base].sort((a, b) => b.totalOrders - a.totalOrders || b.totalSpent - a.totalSpent);
    }
    return base;
  }, [clientRows, filter, search]);

  const buildPersonalizedMessage = (row: ClientTraceRow) => {
    const firstName = row.nombreCompleto.split(" ")[0] || row.nombreCompleto;
    return offerMessage
      .replace(/\{nombre\}/g, firstName)
      .replace(/\{plato\}/g, row.favoriteDish)
      .replace(/\{distrito\}/g, row.distrito || "tu distrito");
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
      <div className="api-status-banner">
        {isLiveAuthApi ? (
          <span className="status-live">
            🟢 Trazabilidad conectada en vivo con PostgreSQL (clientes sincronizados entre dispositivos)
          </span>
        ) : (
          <span className="status-mock">
            ⚠️ {authApiNotice || "Mostrando datos locales del navegador (sin conexión activa a PostgreSQL)"}
            <button type="button" className="retry-btn" onClick={refreshTraceability}>
              🔄 Reintentar
            </button>
          </span>
        )}
      </div>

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

      {/* Compositor de oferta WhatsApp */}
      <div className="wa-campaign-card">
        <div className="wa-campaign-top">
          <div>
            <h4>💬 Plantilla de Oferta para WhatsApp</h4>
            <p>
              Usa <code>{"{nombre}"}</code>, <code>{"{plato}"}</code> o <code>{"{distrito}"}</code> y haz clic en <strong>Enviar Oferta</strong> en cualquier cliente.
            </p>
          </div>
          <div className="wa-presets-row">
            {OFFER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="wa-preset-btn"
                onClick={() => setOfferMessage(preset.text)}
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
              <th>Segmento</th>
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
              filteredRows.map((row) => {
                const waDigits = formatWhatsAppPhone(row.telefono);
                const personalized = buildPersonalizedMessage(row);
                const waUrl = waDigits
                  ? `https://wa.me/${waDigits}?text=${encodeURIComponent(personalized)}`
                  : null;
                const lastSent = sentOfferLogs[row.key];

                return (
                  <tr key={row.key}>
                    <td>
                      <span className={`presence-pill ${row.isOnline ? "is-online" : "is-offline"}`}>
                        {row.isOnline ? "🟢 Conectado" : "⚪ Desconectado"}
                      </span>
                      <small className="trace-subtime">
                        {row.lastLoginAt ? `Últ. ingreso: ${formatShortDate(row.lastLoginAt)}` : ""}
                      </small>
                    </td>

                    <td>
                      <div className="client-data-cell">
                        <strong className="client-name">{row.nombreCompleto}</strong>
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
