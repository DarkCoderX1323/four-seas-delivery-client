import React, { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import type { UserRole } from "../context/AuthContext";
import { useOrders, isOrderOwnedByUser } from "../context/OrderContext";
import type { Order, OrderStatus, OrderTimelineEvent } from "../context/OrderContext";
import { useStore } from "../context/StoreContext";
import { useCart } from "../context/CartContext";
import { ProfileModal } from "./ProfileModal";

export const ROLE_HOME_PATH: Record<UserRole, string> = {
  ADMINISTRADOR: "/admin",
  RECEPCION: "/recepcion",
  COCINA: "/cocina",
  MOTORIZADO: "/motorizado",
  CLIENTE: "/cliente"
};

interface NavItemConfig {
  to: string;
  end?: boolean;
  icon: string;
  label: string;
  badgeCount?: number;
  badgeVariant?: "amber" | "red" | "blue" | "green";
  badgeTitle?: string;
}

interface NavGroupConfig {
  category: string;
  items: NavItemConfig[];
}

interface SectionMeta {
  title: string;
  subtitle: string;
}

interface OrderNotificationItem {
  id: string;
  orderId: number;
  estado: OrderStatus;
  icon: string;
  title: string;
  message: string;
  time: string;
  actor: string;
  isFinal: boolean;
}

const SECTION_META_BY_PATH: Record<string, SectionMeta> = {
  "/admin": {
    title: "Panel Ejecutivo & Auditoría",
    subtitle: "KPIs financieros, pipeline en vivo, stock, tarifas y cierre de caja"
  },
  "/admin/recepcion": {
    title: "Supervisión · Recepción",
    subtitle: "Validación de pedidos entrantes, pagos digitales y pase a cocina"
  },
  "/admin/cocina": {
    title: "Supervisión · Cocina Wok (KDS)",
    subtitle: "Preparación de comandas en tiempo real y despacho a flota"
  },
  "/admin/motorizado": {
    title: "Supervisión · Flota Repartidores",
    subtitle: "Seguimiento de entregas, liquidación en destino y evidencias"
  },
  "/admin/clientes": {
    title: "Trazabilidad de Clientes & WhatsApp",
    subtitle: "Clientes conectados, frecuencia de pedidos y campañas por WhatsApp"
  },
  "/admin/personal": {
    title: "Personal",
    subtitle: "Administración de credenciales, roles y accesos internos"
  },
  "/admin/pedidos": {
    title: "Auditoría de Pedidos",
    subtitle: "Historial completo, boletas emitidas y detalle por cliente"
  },
  "/admin/operacion": {
    title: "Salud del Sistema & Respaldo",
    subtitle: "Revisa si la tienda funciona bien, reporta fallas y guarda copias de seguridad"
  },
  "/admin/carta": {
    title: "Carta del Restaurante",
    subtitle: "Vista previa pública de platos, precios y disponibilidad"
  },
  "/recepcion": {
    title: "Estación de Recepción",
    subtitle: "Valida pedidos entrantes, confirma pagos y coordina despacho"
  },
  "/recepcion/carta": {
    title: "Carta del Restaurante",
    subtitle: "Consulta precios, porciones y platos disponibles"
  },
  "/cocina": {
    title: "Monitor Cocina Wok (KDS)",
    subtitle: "Comandas en preparación y notificación de pedido listo"
  },
  "/cocina/carta": {
    title: "Carta del Restaurante",
    subtitle: "Consulta rápida de platos, categorías y disponibilidad"
  },
  "/motorizado": {
    title: "Mis Entregas Asignadas",
    subtitle: "Rutas activas, cobro contraentrega y evidencia de entrega"
  },
  "/motorizado/carta": {
    title: "Carta del Restaurante",
    subtitle: "Consulta rápida de platos y referencias del menú"
  },
  "/cliente": {
    title: "Menú & Carta Four Seas",
    subtitle: "Elige tus platos favoritos preparados al wok y arma tu pedido"
  },
  "/cliente/pedidos": {
    title: "Mis Pedidos en Tiempo Real",
    subtitle: "Seguimiento paso a paso, confirmación de pago y boleta electrónica"
  }
};

const ROLE_UI_META: Record<
  UserRole,
  { subtitle: string; badgeLabel: string; fallbackTitle: string }
> = {
  ADMINISTRADOR: {
    subtitle: "Centro Administrativo",
    badgeLabel: "👑 Administrador",
    fallbackTitle: "Panel Administrador"
  },
  RECEPCION: {
    subtitle: "Estación Recepción",
    badgeLabel: "🛎️ Recepción",
    fallbackTitle: "Estación de Recepción"
  },
  COCINA: {
    subtitle: "Cocina Wok (KDS)",
    badgeLabel: "🍳 Cocina Wok",
    fallbackTitle: "Monitor Cocina Wok"
  },
  MOTORIZADO: {
    subtitle: "Flota Delivery",
    badgeLabel: "🛵 Repartidor",
    fallbackTitle: "Mis Entregas"
  },
  CLIENTE: {
    subtitle: "Portal Cliente",
    badgeLabel: "🥢 Cliente",
    fallbackTitle: "Menú Four Seas"
  }
};

const ORDER_STATUS_NOTIF_META: Record<
  OrderStatus,
  { icon: string; getTitle: (id: number) => string; fallbackMsg: string; isFinal: boolean }
> = {
  PENDIENTE: {
    icon: "🕒",
    getTitle: (id) => `Pedido #${id} recibido`,
    fallbackMsg: "Tu pedido ingresó y espera confirmación de Recepción.",
    isFinal: false
  },
  EN_PREPARACION: {
    icon: "🍳",
    getTitle: (id) => `Pedido #${id} en Cocina Wok`,
    fallbackMsg: "El chef ha comenzado a preparar tus platos al wok.",
    isFinal: false
  },
  LISTO_PARA_ENTREGA: {
    icon: "🥡",
    getTitle: (id) => `Pedido #${id} listo para entrega`,
    fallbackMsg: "Tu pedido está empaquetado esperando al repartidor.",
    isFinal: false
  },
  EN_CAMINO: {
    icon: "🛵",
    getTitle: (id) => `Pedido #${id} en camino`,
    fallbackMsg: "El repartidor salió hacia tu dirección de entrega.",
    isFinal: false
  },
  ENTREGADO: {
    icon: "✅",
    getTitle: (id) => `Pedido #${id} entregado y finalizado`,
    fallbackMsg: "Pedido finalizado con éxito. Puedes descargar o reenviar tu boleta.",
    isFinal: true
  },
  NO_ENTREGADO: {
    icon: "⚠️",
    getTitle: (id) => `Incidencia en entrega #${id}`,
    fallbackMsg: "El repartidor reportó un inconveniente con la entrega.",
    isFinal: true
  },
  CANCELADO: {
    icon: "❌",
    getTitle: (id) => `Pedido #${id} cancelado`,
    fallbackMsg: "El pedido ha sido cancelado.",
    isFinal: true
  }
};

function getSeenStorageKey(userId: string) {
  return `fourseas_seen_notifs_${userId}`;
}

function readSeenNotifIds(userId: string): string[] {
  try {
    const raw = localStorage.getItem(getSeenStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function writeSeenNotifIds(userId: string, ids: string[]) {
  try {
    localStorage.setItem(getSeenStorageKey(userId), JSON.stringify(ids.slice(-150)));
  } catch {
    // Ignore storage errors
  }
}

function buildOrderNotification(
  order: Order,
  event: OrderTimelineEvent,
  idx: number
): OrderNotificationItem {
  const meta = ORDER_STATUS_NOTIF_META[event.estado];
  return {
    id: `${order.idPedido}:${idx}:${event.estado}:${event.fechaHora}`,
    orderId: order.idPedido,
    estado: event.estado,
    icon: meta.icon,
    title: meta.getTitle(order.idPedido),
    message: event.nota || meta.fallbackMsg,
    time: event.fechaHora,
    actor: event.usuario,
    isFinal: meta.isFinal
  };
}

interface RoleWorkspaceLayoutProps {
  allowedRole: UserRole;
  searchTerm?: string;
  onSearchChange?: (value: string) => void;
}

export const RoleWorkspaceLayout: React.FC<RoleWorkspaceLayoutProps> = ({
  allowedRole,
  searchTerm = "",
  onSearchChange
}) => {
  const { user, isAuthenticated, logout, activeSessions, currentAddress } = useAuth();
  const { orders } = useOrders();
  const { isStoreOpen } = useStore();
  const { totalItems, setIsCartOpen } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [seenByUser, setSeenByUser] = useState<Record<string, string[]>>({});
  const [liveToastNotification, setLiveToastNotification] =
    useState<OrderNotificationItem | null>(null);

  const notifMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const baselineIdsRef = useRef<{ userKey: string; ids: Set<string> } | null>(null);

  // Cerrar popovers al hacer clic fuera
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (notifMenuRef.current && !notifMenuRef.current.contains(target)) {
        setIsNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const counts = useMemo(() => {
    const hasRider = (o: Order) =>
      Boolean(o.idMotorizado || (o.motorizadoAsignado && o.motorizadoAsignado.trim().length > 0));
    const isForCurrentRider = (o: Order) => {
      if (!hasRider(o)) return false;
      if (!user || user.rol === "ADMINISTRADOR") return true;
      if (o.idMotorizado) return String(o.idMotorizado) === String(user.id);
      return (o.motorizadoAsignado || "")
        .toLowerCase()
        .includes(user.nombreCompleto.toLowerCase());
    };

    const recepcion = orders.filter(
      (o) => o.estado === "PENDIENTE" || (o.estado === "LISTO_PARA_ENTREGA" && !hasRider(o))
    ).length;
    const cocina = orders.filter((o) => o.estado === "EN_PREPARACION").length;
    const motorizado = orders.filter(
      (o) => (o.estado === "LISTO_PARA_ENTREGA" || o.estado === "EN_CAMINO") && isForCurrentRider(o)
    ).length;
    const clientActive = orders.filter(
      (o) =>
        isOrderOwnedByUser(o, user) &&
        o.estado !== "ENTREGADO" &&
        o.estado !== "CANCELADO" &&
        o.estado !== "NO_ENTREGADO"
    ).length;

    return { recepcion, cocina, motorizado, clientActive };
  }, [orders, user]);

  // Historial de notificaciones de avance ordenadas (más recientes primero) según el rol
  const notifications = useMemo<OrderNotificationItem[]>(() => {
    if (!user) return [];

    const relevantOrders =
      user.rol === "CLIENTE"
        ? orders.filter((o) => isOrderOwnedByUser(o, user))
        : orders;

    const list: OrderNotificationItem[] = [];

    for (const order of relevantOrders) {
      const timeline = order.historialEstados || [];
      for (let idx = timeline.length - 1; idx >= 0; idx -= 1) {
        const event = timeline[idx];

        if (
          user.rol === "RECEPCION" &&
          event.estado !== "PENDIENTE" &&
          event.estado !== "LISTO_PARA_ENTREGA"
        ) {
          continue;
        }
        if (user.rol === "COCINA" && event.estado !== "EN_PREPARACION") {
          continue;
        }
        if (
          user.rol === "MOTORIZADO" &&
          ((event.estado !== "LISTO_PARA_ENTREGA" &&
            event.estado !== "EN_CAMINO" &&
            event.estado !== "ENTREGADO" &&
            event.estado !== "NO_ENTREGADO") ||
            !(order.idMotorizado
              ? String(order.idMotorizado) === String(user.id)
              : (order.motorizadoAsignado || "")
                  .toLowerCase()
                  .includes(user.nombreCompleto.toLowerCase())))
        ) {
          continue;
        }

        list.push(buildOrderNotification(order, event, idx));
      }
    }

    return list.slice(0, 25);
  }, [orders, user]);

  const seenIds = useMemo(() => {
    if (!user) return [];
    return seenByUser[user.id] ?? readSeenNotifIds(user.id);
  }, [user, seenByUser]);

  const seenIdSet = useMemo(() => new Set(seenIds), [seenIds]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !seenIdSet.has(n.id)),
    [notifications, seenIdSet]
  );

  // Detectar en vivo nuevos avances posteriores al montaje de la sesión para mostrar toast flotante
  useEffect(() => {
    if (!user) {
      baselineIdsRef.current = null;
      return;
    }

    const userKey = `${user.id}:${user.rol}`;
    if (!baselineIdsRef.current || baselineIdsRef.current.userKey !== userKey) {
      baselineIdsRef.current = {
        userKey,
        ids: new Set(notifications.map((n) => n.id))
      };
      return;
    }

    const newestLive = unreadNotifications.find((n) => !baselineIdsRef.current!.ids.has(n.id));
    if (!newestLive) return;

    baselineIdsRef.current.ids.add(newestLive.id);
    const timer = window.setTimeout(() => {
      setLiveToastNotification(newestLive);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user, notifications, unreadNotifications]);

  const navGroups = useMemo<NavGroupConfig[]>(() => {
    switch (allowedRole) {
      case "ADMINISTRADOR":
        return [
          {
            category: "Operaciones",
            items: [
              { to: "/admin", end: true, icon: "👑", label: "Panel Ejecutivo" },
              {
                to: "/admin/recepcion",
                icon: "🛎️",
                label: "Recepción",
                badgeCount: counts.recepcion,
                badgeVariant: "amber"
              },
              {
                to: "/admin/cocina",
                icon: "🍳",
                label: "Cocina Wok",
                badgeCount: counts.cocina,
                badgeVariant: "red"
              },
              {
                to: "/admin/motorizado",
                icon: "🛵",
                label: "Repartidores",
                badgeCount: counts.motorizado,
                badgeVariant: "blue"
              }
            ]
          },
          {
            category: "Clientes y Gestión",
            items: [
              {
                to: "/admin/clientes",
                icon: "📈",
                label: "Clientes & WhatsApp",
                badgeCount: activeSessions.length,
                badgeVariant: "green",
                badgeTitle: "Clientes conectados"
              },
              { to: "/admin/personal", icon: "👥", label: "Personal" },
              { to: "/admin/pedidos", icon: "📦", label: "Auditoría Pedidos" },
              { to: "/admin/operacion", icon: "🛡️", label: "Salud & Respaldo" }
            ]
          },
          {
            category: "Tienda",
            items: [{ to: "/admin/carta", icon: "🥢", label: "Carta del Restaurante" }]
          }
        ];

      case "RECEPCION":
        return [
          {
            category: "Mi Estación",
            items: [
              {
                to: "/recepcion",
                end: true,
                icon: "🛎️",
                label: "Bandeja Recepción",
                badgeCount: counts.recepcion,
                badgeVariant: "amber"
              }
            ]
          },
          {
            category: "Carta y Referencia",
            items: [{ to: "/recepcion/carta", icon: "🥢", label: "Ver Carta" }]
          }
        ];

      case "COCINA":
        return [
          {
            category: "Mi Estación",
            items: [
              {
                to: "/cocina",
                end: true,
                icon: "🍳",
                label: "Monitor Cocina Wok",
                badgeCount: counts.cocina,
                badgeVariant: "red"
              }
            ]
          },
          {
            category: "Carta y Referencia",
            items: [{ to: "/cocina/carta", icon: "🥢", label: "Ver Carta" }]
          }
        ];

      case "MOTORIZADO":
        return [
          {
            category: "Mi Estación",
            items: [
              {
                to: "/motorizado",
                end: true,
                icon: "🛵",
                label: "Mis Entregas",
                badgeCount: counts.motorizado,
                badgeVariant: "blue"
              }
            ]
          },
          {
            category: "Carta y Referencia",
            items: [{ to: "/motorizado/carta", icon: "🥢", label: "Ver Carta" }]
          }
        ];

      case "CLIENTE":
      default:
        return [
          {
            category: "Pedidos y Carta",
            items: [
              { to: "/cliente", end: true, icon: "🥢", label: "Menú & Carta" },
              {
                to: "/cliente/pedidos",
                icon: "📦",
                label: "Mis Pedidos",
                badgeCount: counts.clientActive,
                badgeVariant: "green",
                badgeTitle: "Pedidos en curso"
              }
            ]
          }
        ];
    }
  }, [allowedRole, counts, activeSessions.length]);

  // Proteger rutas y redirigir siempre al espacio del rol autenticado
  if (!isAuthenticated || !user) {
    return <Navigate to="/" replace />;
  }

  if (user.rol !== allowedRole) {
    return <Navigate to={ROLE_HOME_PATH[user.rol]} replace />;
  }

  const normalizedPath = location.pathname.replace(/\/+$/, "") || ROLE_HOME_PATH[allowedRole];
  const roleUi = ROLE_UI_META[allowedRole];
  const currentSection = SECTION_META_BY_PATH[normalizedPath] ?? {
    title: roleUi.fallbackTitle,
    subtitle: roleUi.subtitle
  };

  const initials = (user.nombreCompleto || "FS")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  const isMenuRoute = normalizedPath === "/cliente" || normalizedPath.endsWith("/carta");
  const showClientCommerceTools = allowedRole === "CLIENTE";

  const markIdsAsSeen = (idsToMark: string[]) => {
    if (idsToMark.length === 0) return;
    const merged = Array.from(new Set([...seenIds, ...idsToMark]));
    writeSeenNotifIds(user.id, merged);
    setSeenByUser((prev) => ({ ...prev, [user.id]: merged }));
  };

  const handleToggleNotifPopover = () => {
    setIsUserMenuOpen(false);
    setIsNotifOpen((prev) => !prev);
  };

  const handleNotificationClick = (notif: OrderNotificationItem) => {
    markIdsAsSeen([notif.id]);
    if (liveToastNotification?.id === notif.id) {
      setLiveToastNotification(null);
    }
    setIsNotifOpen(false);

    if (user.rol === "CLIENTE") {
      navigate("/cliente/pedidos");
    } else if (user.rol === "ADMINISTRADOR") {
      navigate("/admin/pedidos");
    } else {
      navigate(ROLE_HOME_PATH[user.rol]);
    }
  };

  const handleMarkAllRead = () => {
    markIdsAsSeen(notifications.map((n) => n.id));
    setLiveToastNotification(null);
  };

  const handleLogout = () => {
    setIsUserMenuOpen(false);
    setIsNotifOpen(false);
    logout();
    navigate("/", { replace: true });
  };

  return (
    <div className={`admin-layout-shell ${isMobileSidebarOpen ? "sidebar-open" : ""}`}>
      {isMobileSidebarOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={() => setIsMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Menú Lateral Izquierdo Unificado por Rol */}
      <aside className="admin-sidebar" aria-label={`Navegación ${roleUi.subtitle}`}>
        <div className="admin-sidebar-brand">
          <div className="admin-brand-crest" aria-hidden="true">
            🏮
          </div>
          <div className="admin-brand-text">
            <strong>FOUR SEAS</strong>
            <span>{roleUi.subtitle}</span>
          </div>
          <button
            type="button"
            className="admin-sidebar-close-btn"
            onClick={() => setIsMobileSidebarOpen(false)}
            aria-label="Cerrar menú lateral"
          >
            ✕
          </button>
        </div>

        <nav className="admin-sidebar-nav" onClick={() => setIsMobileSidebarOpen(false)}>
          {navGroups.map((group) => (
            <div className="admin-nav-group" key={group.category}>
              <span className="admin-nav-category">{group.category}</span>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `admin-nav-link ${isActive ? "active" : ""}`}
                >
                  <span className="admin-nav-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="admin-nav-label">{item.label}</span>
                  {item.badgeCount !== undefined && item.badgeCount > 0 && (
                    <span
                      className={`admin-nav-badge badge-${item.badgeVariant || "amber"}`}
                      title={item.badgeTitle}
                    >
                      {item.badgeCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          ))}

          {allowedRole === "CLIENTE" && (
            <div className="admin-nav-group">
              <span className="admin-nav-category">Mi Cuenta</span>
              <button
                type="button"
                className="admin-nav-link admin-nav-action-btn"
                onClick={() => setIsProfileModalOpen(true)}
              >
                <span className="admin-nav-icon" aria-hidden="true">
                  👤
                </span>
                <span className="admin-nav-label">Mi Perfil y Dirección</span>
              </button>
            </div>
          )}
        </nav>

        <div className="admin-sidebar-footer">
          {allowedRole !== "CLIENTE" && (
            <button
              type="button"
              className="admin-profile-footer-btn"
              onClick={() => {
                setIsMobileSidebarOpen(false);
                setIsProfileModalOpen(true);
              }}
            >
              <span className="admin-nav-icon" aria-hidden="true">
                👤
              </span>
              <span>Mi Perfil</span>
            </button>
          )}
          <button type="button" className="admin-logout-btn" onClick={handleLogout}>
            <span className="admin-nav-icon" aria-hidden="true">
              🚪
            </span>
            <span>Cerrar Sesión</span>
          </button>
        </div>
      </aside>

      {/* Área Derecha: Topbar + Contenido Principal (<Outlet />) */}
      <div className="admin-workspace-column">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              type="button"
              className="admin-mobile-menu-btn"
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Abrir menú de navegación"
              aria-expanded={isMobileSidebarOpen}
            >
              ☰
            </button>
            <div className="admin-topbar-titles">
              <h1>{currentSection.title}</h1>
              <p>{currentSection.subtitle}</p>
            </div>
          </div>

          <div className="admin-topbar-right">
            {isMenuRoute && onSearchChange && (
              <div className="workspace-topbar-search">
                <span aria-hidden="true">🔍</span>
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Buscar platos al wok..."
                  aria-label="Buscar platos en la carta"
                />
              </div>
            )}

            {showClientCommerceTools && (
              <>
                <button
                  type="button"
                  className="workspace-address-pill"
                  onClick={() => setIsProfileModalOpen(true)}
                  title="Editar dirección de entrega"
                >
                  <span>📍</span>
                  <span>{currentAddress || "Definir dirección"}</span>
                </button>
                <button
                  type="button"
                  className="workspace-cart-btn"
                  onClick={() => setIsCartOpen(true)}
                  aria-label={`Abrir carrito (${totalItems} productos)`}
                >
                  <span>🛒</span>
                  <span>Carrito</span>
                  {totalItems > 0 && <span className="workspace-cart-badge">{totalItems}</span>}
                </button>
              </>
            )}

            <div
              className={`admin-topbar-store-pill ${isStoreOpen ? "is-open" : "is-paused"}`}
              title="Estado actual de recepción de pedidos"
            >
              <span className="pulse-dot" />
              <span>{isStoreOpen ? "Tienda Abierta" : "En Pausa"}</span>
            </div>

            {/* Campanita de Notificaciones de Avance del Pedido */}
            <div className="workspace-notif-wrapper" ref={notifMenuRef}>
              <button
                type="button"
                className={`workspace-notif-btn ${isNotifOpen ? "is-open" : ""} ${
                  unreadNotifications.length > 0 ? "has-unread" : ""
                }`}
                onClick={handleToggleNotifPopover}
                aria-label={`Notificaciones de pedidos (${unreadNotifications.length} nuevas)`}
                aria-expanded={isNotifOpen}
                title="Notificaciones de avance de pedidos"
              >
                <span className="notif-bell-icon" aria-hidden="true">
                  🔔
                </span>
                {unreadNotifications.length > 0 && (
                  <span className="workspace-notif-badge">
                    {unreadNotifications.length > 9 ? "9+" : unreadNotifications.length}
                  </span>
                )}
              </button>

              {isNotifOpen && (
                <div
                  className="workspace-notif-popover"
                  role="dialog"
                  aria-label="Centro de notificaciones de pedidos"
                >
                  <div className="notif-popover-header">
                    <div>
                      <strong>🔔 Avances de Pedidos</strong>
                      <span>
                        {unreadNotifications.length > 0
                          ? `${unreadNotifications.length} notificación(es) nueva(s)`
                          : "Al día con todas tus notificaciones"}
                      </span>
                    </div>
                    {unreadNotifications.length > 0 && (
                      <button
                        type="button"
                        className="notif-mark-read-btn"
                        onClick={handleMarkAllRead}
                      >
                        Marcar leídas
                      </button>
                    )}
                  </div>

                  <div className="notif-popover-list">
                    {notifications.length === 0 ? (
                      <div className="notif-empty-state">
                        <span>🛎️</span>
                        <p>Aún no hay avisos de pedidos registrados.</p>
                      </div>
                    ) : (
                      notifications.map((notif) => {
                        const isUnread = !seenIdSet.has(notif.id);
                        return (
                          <button
                            key={notif.id}
                            type="button"
                            className={`notif-item-btn ${isUnread ? "is-unread" : ""} ${
                              notif.isFinal ? "is-final" : ""
                            }`}
                            onClick={() => handleNotificationClick(notif)}
                          >
                            <span className="notif-item-icon" aria-hidden="true">
                              {notif.icon}
                            </span>
                            <div className="notif-item-body">
                              <div className="notif-item-top">
                                <strong>{notif.title}</strong>
                                <span className="notif-item-time">{notif.time}</span>
                              </div>
                              <p>{notif.message}</p>
                              <small>Por: {notif.actor}</small>
                            </div>
                            {isUnread && <span className="notif-unread-dot" aria-label="No leída" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Perfil Clicable con Menú Desplegable (incluye Cerrar Sesión) */}
            <div className="workspace-user-menu-wrapper" ref={userMenuRef}>
              <button
                type="button"
                className={`admin-topbar-user admin-topbar-user-btn ${
                  isUserMenuOpen ? "is-open" : ""
                }`}
                onClick={() => {
                  setIsNotifOpen(false);
                  setIsUserMenuOpen((prev) => !prev);
                }}
                aria-expanded={isUserMenuOpen}
                aria-haspopup="menu"
                title="Opciones de cuenta y cerrar sesión"
              >
                <div className="admin-user-avatar" aria-hidden="true">
                  {initials}
                </div>
                <div className="admin-user-meta">
                  <strong>{user.nombreCompleto}</strong>
                  <span>{roleUi.badgeLabel}</span>
                </div>
                <span className="admin-user-caret" aria-hidden="true">
                  ▾
                </span>
              </button>

              {isUserMenuOpen && (
                <div className="workspace-user-dropdown" role="menu">
                  <div className="workspace-user-dropdown-header">
                    <strong>{user.nombreCompleto}</strong>
                    <span>{user.email || `@${user.nombreUsuario}`}</span>
                    <small>{roleUi.badgeLabel}</small>
                    {allowedRole === "CLIENTE" && (
                      <div className="workspace-loyalty-pill">
                        <span>🏆 {user.puntosAcumulados ?? 0} pts</span>
                        {user.codigoReferido && (
                          <span title="Tu código para invitar familiares o amigos">
                            · Ref: <b>{user.codigoReferido}</b>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    className="workspace-user-menu-item"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      setIsProfileModalOpen(true);
                    }}
                  >
                    <span>👤</span>
                    <span>Mi Perfil y Dirección</span>
                  </button>

                  {allowedRole === "CLIENTE" && user.codigoReferido && (
                    <a
                      role="menuitem"
                      className="workspace-user-menu-item"
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `¡Hola! 🏮 Te recomiendo pedir chifa al wok en Four Seas. Regístrate con mi código ${user.codigoReferido} en ${window.location.origin}/?ref=${user.codigoReferido} y gana puntos de bienvenida.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setIsUserMenuOpen(false)}
                    >
                      <span>🎁</span>
                      <span>Invitar amigo por WhatsApp</span>
                    </a>
                  )}

                  {allowedRole === "CLIENTE" && (
                    <button
                      type="button"
                      role="menuitem"
                      className="workspace-user-menu-item"
                      onClick={() => {
                        setIsUserMenuOpen(false);
                        navigate("/cliente/pedidos");
                      }}
                    >
                      <span>📦</span>
                      <span>Mis Pedidos</span>
                    </button>
                  )}

                  {allowedRole === "ADMINISTRADOR" && (
                    <button
                      type="button"
                      role="menuitem"
                      className="workspace-user-menu-item"
                      onClick={() => {
                        setIsUserMenuOpen(false);
                        navigate("/admin/pedidos");
                      }}
                    >
                      <span>📦</span>
                      <span>Auditoría de Pedidos</span>
                    </button>
                  )}

                  <div className="workspace-user-menu-divider" />

                  <button
                    type="button"
                    role="menuitem"
                    className="workspace-user-menu-item is-logout"
                    onClick={handleLogout}
                  >
                    <span>🚪</span>
                    <span>Cerrar Sesión</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="admin-layout-main">
          <div className="admin-content-container">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Aviso emergente en vivo cada vez que avanza el pedido hasta finalizar */}
      {liveToastNotification && (
        <div className="order-progress-toast" role="status" aria-live="polite">
          <button
            type="button"
            className="order-progress-toast-body"
            onClick={() => handleNotificationClick(liveToastNotification)}
          >
            <span className="order-toast-icon" aria-hidden="true">
              {liveToastNotification.icon}
            </span>
            <div className="order-toast-text">
              <strong>{liveToastNotification.title}</strong>
              <p>{liveToastNotification.message}</p>
            </div>
          </button>
          <button
            type="button"
            className="order-toast-close"
            onClick={() => {
              markIdsAsSeen([liveToastNotification.id]);
              setLiveToastNotification(null);
            }}
            aria-label="Cerrar notificación"
          >
            ✕
          </button>
        </div>
      )}

      <ProfileModal isOpen={isProfileModalOpen} onClose={() => setIsProfileModalOpen(false)} />
    </div>
  );
};
