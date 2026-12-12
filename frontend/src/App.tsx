import { useState, useEffect, useRef } from "react";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate
} from "react-router-dom";
import { CartProvider, useCart } from "./context/CartContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { OrderProvider } from "./context/OrderContext";
import { StoreProvider } from "./context/StoreContext";
import {
  getVisitSessionId,
  savePendingReferral,
  sendVisitHeartbeatApi,
  trackFunnelEventApi
} from "./services/analytics.service";
import { Header } from "./components/Header";
import type { AppTab } from "./components/Header";
import { RoleWorkspaceLayout, ROLE_HOME_PATH } from "./components/RoleWorkspaceLayout";
import { CartDrawer } from "./components/CartDrawer";
import { CheckoutModal } from "./components/CheckoutModal";
import { AuthModal } from "./components/AuthModal";
import { Footer } from "./components/Footer";
import { MenuPage } from "./pages/MenuPage";
import { ClientOrdersPage } from "./pages/ClientOrdersPage";
import { StaffDashboardPage } from "./pages/StaffDashboardPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { OpsContinuityPanel } from "./components/OpsContinuityPanel";
import "./App.css";

interface StorefrontLayoutProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
}

function StorefrontLayout({ searchTerm, onSearchChange }: StorefrontLayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const activeTab: AppTab =
    location.pathname === "/mis-pedidos" ? "my-orders" : "menu";

  const handleTabChange = (tab: AppTab) => {
    if (user) {
      if (tab === "menu") {
        navigate(user.rol === "CLIENTE" ? "/cliente" : `${ROLE_HOME_PATH[user.rol]}/carta`);
      } else if (tab === "my-orders") {
        navigate(user.rol === "ADMINISTRADOR" ? "/admin/pedidos" : "/cliente/pedidos");
      } else if (tab === "staff") {
        navigate(ROLE_HOME_PATH[user.rol]);
      } else if (tab === "admin-users") {
        navigate("/admin/clientes");
      }
    } else {
      navigate(tab === "my-orders" ? "/mis-pedidos" : "/");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="app-layout">
      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        searchTerm={searchTerm}
        onSearchChange={onSearchChange}
      />

      <main className="main-content">
        <Outlet />
      </main>

      <Footer />
    </div>
  );
}

function AppRoutes() {
  const [searchTerm, setSearchTerm] = useState("");
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [promoNotice, setPromoNotice] = useState<string | null>(null);
  const {
    isAuthenticated,
    user,
    authToast,
    clearAuthToast,
    currentAddress,
    setIsAuthModalOpen,
    setAuthModalTab
  } = useAuth();
  const { totalItems, subtotal, applyPromoCode } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const previousUserKeyRef = useRef<string | null>(null);
  const trackedInitialVisitRef = useRef(false);

  // Detectar ?promo=CODE y ?ref=CODE en enlaces de campañas WhatsApp o referidos
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const promoCode = params.get("promo") || params.get("cupon");
    const refCode = params.get("ref");

    if (refCode && refCode.trim()) {
      savePendingReferral(refCode);
      if (!isAuthenticated) {
        setAuthModalTab("register");
        setIsAuthModalOpen(true);
      }
    }

    if (promoCode && promoCode.trim()) {
      void applyPromoCode(promoCode).then((res) => {
        if (res.success) {
          setPromoNotice(res.message);
          window.setTimeout(() => setPromoNotice(null), 6500);
        }
      });
    }

    if (promoCode || refCode) {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
    }
  }, [applyPromoCode, isAuthenticated, setAuthModalTab, setIsAuthModalOpen]);

  // Telemetría en vivo de sesiones y embudo (visitantes y clientes)
  useEffect(() => {
    const sessionId = getVisitSessionId();
    const stage = isCheckoutOpen ? "CHECKOUT" : totalItems > 0 ? "CARRITO" : "CARTA";

    if (!trackedInitialVisitRef.current) {
      trackedInitialVisitRef.current = true;
      void trackFunnelEventApi({
        tipoEvento: "VISITA_CARTA",
        detalle: `Ingresó a ${location.pathname}`,
        distrito: user?.distrito
      });
    }

    const sendHeartbeat = () => {
      if (document.visibilityState !== "visible") return;
      void sendVisitHeartbeatApi({
        sessionId,
        nombreVisitante: user?.nombreCompleto || "Visitante Web",
        rol: user?.rol || "VISITANTE",
        etapaActual: stage,
        itemsCarrito: totalItems,
        montoCarrito: subtotal,
        distrito: user?.distrito || currentAddress
      }).catch(() => {
        // Ignorar errores no críticos de telemetría
      });
    };

    sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, 25000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        sendHeartbeat();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isCheckoutOpen, totalItems, subtotal, user, currentAddress, location.pathname]);

  // Redirigir automáticamente a cada rol hacia su espacio uniformizado al iniciar o recargar sesión
  useEffect(() => {
    const currentKey = isAuthenticated && user ? `${user.id}:${user.rol}` : null;
    const prevKey = previousUserKeyRef.current;

    if (!currentKey && prevKey) {
      if (location.pathname !== "/") {
        navigate("/", { replace: true });
      }
    } else if (currentKey && user && !isCheckoutOpen) {
      const targetHome = ROLE_HOME_PATH[user.rol];
      const justLoggedIn = currentKey !== prevKey;
      const isOutsideRoleWorkspace = !location.pathname.startsWith(targetHome);

      if (justLoggedIn || (location.pathname === "/" && isOutsideRoleWorkspace)) {
        navigate(targetHome, { replace: true });
      }
    }

    previousUserKeyRef.current = currentKey;
  }, [isAuthenticated, user, isCheckoutOpen, location.pathname, navigate]);

  const handleOrderCreated = () => {
    if (user?.rol === "ADMINISTRADOR") {
      navigate("/admin/pedidos");
    } else if (user?.rol === "CLIENTE") {
      navigate("/cliente/pedidos");
    } else {
      navigate("/mis-pedidos");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      {(authToast || promoNotice) && (
        <div className="global-auth-toast" role="status">
          <span>{promoNotice || authToast?.message}</span>
          <button
            type="button"
            className="toast-close-btn"
            onClick={() => {
              setPromoNotice(null);
              clearAuthToast();
            }}
            aria-label="Cerrar aviso"
          >
            ✕
          </button>
        </div>
      )}

      <Routes>
        {/* Vista pública inicial para visitantes sin sesión */}
        <Route
          element={
            <StorefrontLayout searchTerm={searchTerm} onSearchChange={setSearchTerm} />
          }
        >
          <Route path="/" element={<MenuPage searchTerm={searchTerm} />} />
          <Route
            path="/mis-pedidos"
            element={<ClientOrdersPage onBackToMenu={() => navigate("/")} />}
          />
        </Route>

        {/* Espacio unificado: Administrador */}
        <Route
          path="/admin"
          element={
            <RoleWorkspaceLayout
              allowedRole="ADMINISTRADOR"
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
            />
          }
        >
          <Route index element={<StaffDashboardPage forcedArea="ADMINISTRADOR" embeddedInAdminLayout />} />
          <Route
            path="recepcion"
            element={<StaffDashboardPage forcedArea="RECEPCION" embeddedInAdminLayout />}
          />
          <Route
            path="cocina"
            element={<StaffDashboardPage forcedArea="COCINA" embeddedInAdminLayout />}
          />
          <Route
            path="motorizado"
            element={<StaffDashboardPage forcedArea="MOTORIZADO" embeddedInAdminLayout />}
          />
          <Route
            path="clientes"
            element={<AdminUsersPage forcedSubTab="clientes" embeddedInAdminLayout />}
          />
          <Route
            path="personal"
            element={<AdminUsersPage forcedSubTab="personal" embeddedInAdminLayout />}
          />
          <Route
            path="pedidos"
            element={
              <ClientOrdersPage
                onBackToMenu={() => navigate("/admin/carta")}
                onGoToStaff={() => navigate("/admin")}
              />
            }
          />
          <Route path="operacion" element={<OpsContinuityPanel />} />
          <Route path="carta" element={<MenuPage searchTerm={searchTerm} />} />
        </Route>

        {/* Espacio unificado: Recepción */}
        <Route
          path="/recepcion"
          element={
            <RoleWorkspaceLayout
              allowedRole="RECEPCION"
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
            />
          }
        >
          <Route index element={<StaffDashboardPage forcedArea="RECEPCION" embeddedInAdminLayout />} />
          <Route path="carta" element={<MenuPage searchTerm={searchTerm} />} />
        </Route>

        {/* Espacio unificado: Cocina Wok */}
        <Route
          path="/cocina"
          element={
            <RoleWorkspaceLayout
              allowedRole="COCINA"
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
            />
          }
        >
          <Route index element={<StaffDashboardPage forcedArea="COCINA" embeddedInAdminLayout />} />
          <Route path="carta" element={<MenuPage searchTerm={searchTerm} />} />
        </Route>

        {/* Espacio unificado: Motorizado / Repartidor */}
        <Route
          path="/motorizado"
          element={
            <RoleWorkspaceLayout
              allowedRole="MOTORIZADO"
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
            />
          }
        >
          <Route index element={<StaffDashboardPage forcedArea="MOTORIZADO" embeddedInAdminLayout />} />
          <Route path="carta" element={<MenuPage searchTerm={searchTerm} />} />
        </Route>

        {/* Espacio unificado: Cliente */}
        <Route
          path="/cliente"
          element={
            <RoleWorkspaceLayout
              allowedRole="CLIENTE"
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
            />
          }
        >
          <Route index element={<MenuPage searchTerm={searchTerm} />} />
          <Route
            path="pedidos"
            element={<ClientOrdersPage onBackToMenu={() => navigate("/cliente")} />}
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <CartDrawer onOpenCheckout={() => setIsCheckoutOpen(true)} />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        onOrderCreated={handleOrderCreated}
      />

      <AuthModal />
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <StoreProvider>
          <OrderProvider>
            <CartProvider>
              <AppRoutes />
            </CartProvider>
          </OrderProvider>
        </StoreProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
