import React, { useState, useMemo } from "react";
import { CategoryTabs } from "../components/CategoryTabs";
import { ProductCard } from "../components/ProductCard";
import { useStore } from "../context/StoreContext";
import { useAuth } from "../context/AuthContext";

interface MenuPageProps {
  searchTerm: string;
}

export const MenuPage: React.FC<MenuPageProps> = ({ searchTerm }) => {
  const {
    products,
    categories,
    loading,
    isLiveApi,
    refreshCatalog,
    isStoreOpen,
    closedReason,
    estimatedDeliveryTime,
    outOfStockCount,
    freeDeliveryThreshold
  } = useStore();
  const { user, isAuthenticated } = useAuth();

  const clientPoints = user?.puntosAcumulados ?? 0;
  const referralCode =
    user?.codigoReferido ||
    (user?.nombreUsuario
      ? `FS-${user.nombreUsuario.replace(/[^a-z0-9]/gi, "").slice(0, 4).toUpperCase() || "CLI"}`
      : undefined);
  const referralShareText = referralCode
    ? `¡Prueba el mejor Chifa en Four Seas! Regístrate con mi código ${referralCode} y gana 5 puntos de regalo (S/ 5.00): ${typeof window !== "undefined" ? `${window.location.origin}/?ref=${encodeURIComponent(referralCode)}` : "https://four-seas-delivery-client.vercel.app"}`
    : "";

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  // Filtrar productos por categoría y por término de búsqueda
  const filteredProducts = useMemo(() => {
    return products.filter((prod) => {
      // Filtro de categoría
      const matchesCategory =
        selectedCategoryId === null ||
        prod.idCategoria === selectedCategoryId;

      // Filtro de búsqueda por texto
      const cleanSearch = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !cleanSearch ||
        prod.nombre.toLowerCase().includes(cleanSearch) ||
        prod.categoria.toLowerCase().includes(cleanSearch);

      return matchesCategory && matchesSearch;
    });
  }, [products, selectedCategoryId, searchTerm]);

  return (
    <main className="menu-page">
      {/* Banner de estado de conexión */}
      <div className="api-status-banner">
        {isLiveApi ? (
          <span className="status-live">
            🟢 Conectado con la API en vivo (Node.js & PostgreSQL)
          </span>
        ) : (
          <span className="status-mock">
            ℹ️ Catálogo activo en modo local / demo (Inicia el backend en puerto 3000 para sincronización en tiempo real)
            <button className="retry-btn" onClick={refreshCatalog}>
              🔄 Reintentar conexión
            </button>
          </span>
        )}
      </div>

      {/* Banner de Tienda Cerrada / Pausa Operativa */}
      {!isStoreOpen && (
        <div className="store-closed-client-banner">
          <div className="banner-icon-side">🏮</div>
          <div className="banner-text-side">
            <h4>Four Seas está temporalmente en Pausa Operativa</h4>
            <p>{closedReason}</p>
            <span className="banner-subtext">
              Puedes ver nuestra carta y explorar los platos. La toma de pedidos se reanudará en cuanto la cocina se libere.
            </span>
          </div>
        </div>
      )}

      {/* Alerta de platos agotados hoy si la tienda está abierta */}
      {isStoreOpen && outOfStockCount > 0 && (
        <div className="stock-notice-pill-bar">
          <span>⚠️ <strong>Aviso de cocina:</strong> Hay {outOfStockCount} plato(s) marcado(s) como agotado(s) por hoy debido a la alta demanda.</span>
        </div>
      )}

      {/* Billetera de Puntos y Referidos del Cliente */}
      {isAuthenticated && user?.rol === "CLIENTE" && (
        <section className="client-loyalty-banner" aria-label="Tus puntos y referidos Four Seas">
          <div className="clb-left">
            <span className="clb-star-badge">⭐ {clientPoints} pts</span>
            <div>
              <strong>
                Tu Billetera Four Seas: S/ {clientPoints.toFixed(2)} disponibles para canjear
              </strong>
              <p>
                Acumulas puntos en cada entrega confirmada y +10 pts por cada amigo o familiar que pida con tu código{" "}
                {referralCode ? <code>{referralCode}</code> : null}.
              </p>
            </div>
          </div>
          {referralCode && (
            <a
              href={`https://wa.me/?text=${encodeURIComponent(referralShareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="clb-share-wa-btn"
            >
              🎁 Invitar amigo (+10 pts)
            </a>
          )}
        </section>
      )}

      {/* Hero promocional */}
      <section className="menu-hero">
        <div className="hero-content">
          <div className="hero-header-badges">
            <span className="hero-tag">🔥 Especialidad de la casa</span>
            <span className="hero-delivery-badge">⏱️ Entrega estimada: {estimatedDeliveryTime}</span>
            {freeDeliveryThreshold > 0 && (
              <span className="hero-free-delivery-badge">
                🛵 Envío GRATIS desde S/ {freeDeliveryThreshold.toFixed(2)}
              </span>
            )}
          </div>
          <h2 className="hero-title">Sabor Chifa Inconfundible</h2>
          <p className="hero-text">
            Chaufas dorados al wok con sillao cantones, tallarines taypa crocantes,
            pollo chijaukay y wanton frito. Haz tu pedido directo sin intermediarios.
          </p>
        </div>
      </section>

      {/* Selector de Categorías */}
      <CategoryTabs
        categories={categories}
        selectedCategoryId={selectedCategoryId}
        onSelectCategory={setSelectedCategoryId}
        totalProductsCount={products.length}
      />

      {/* Contenido / Listado */}
      {loading ? (
        <div className="loading-state">
          <div className="spinner"></div>
          <p>Cargando los platos de la carta Four Seas...</p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="no-results-state">
          <span className="no-results-icon">🍲</span>
          <h3>No encontramos platos que coincidan con "{searchTerm}"</h3>
          <p>Prueba con otra palabra o revisa nuestras categorías principales.</p>
        </div>
      ) : (
        <section className="products-grid-section">
          <div className="section-header-info">
            <h3>
              {selectedCategoryId
                ? categories.find((c) => c.idCategoria === selectedCategoryId)?.nombre
                : "Todos los Platos"}
            </h3>
            <span className="results-count">
              {filteredProducts.length} {filteredProducts.length === 1 ? "plato disponible" : "platos disponibles"}
            </span>
          </div>

          <div className="products-grid">
            {filteredProducts.map((product) => (
              <ProductCard key={product.idProducto} product={product} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
};
