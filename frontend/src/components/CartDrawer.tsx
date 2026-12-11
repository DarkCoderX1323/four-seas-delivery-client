import React, { useMemo, useState } from "react";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { useStore } from "../context/StoreContext";
import { trackFunnelEventApi } from "../services/analytics.service";

interface CartDrawerProps {
  onOpenCheckout: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({ onOpenCheckout }) => {
  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    addToCart,
    updateQuantity,
    updateNotes,
    removeFromCart,
    clearCart,
    subtotal,
    totalItems,
    appliedPromo,
    promoDiscount,
    promoDetail,
    applyPromoCode,
    removePromo
  } = useCart();

  const { requireAuth, isAuthenticated, user, currentAddress } = useAuth();
  const { products, deliveryZones } = useStore();
  const [promoInput, setPromoInput] = useState("");
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [applyingPromo, setApplyingPromo] = useState(false);

  const estimatedZone = useMemo(() => {
    const active = deliveryZones.filter((z) => z.activa);
    const hint = (user?.distrito || currentAddress || "").toLowerCase();
    const matched = hint
      ? active.find((z) => hint.includes(z.nombre.toLowerCase().replace(/\s*\(.*?\)/g, "").trim()))
      : undefined;
    return matched || active[0] || { nombre: "San Borja", tarifa: 5.0, pedidoMinimo: 20.0 };
  }, [deliveryZones, user?.distrito, currentAddress]);

  const missingForMin = Math.max(0, Number((estimatedZone.pedidoMinimo - subtotal).toFixed(2)));

  const quickUpsellDishes = useMemo(() => {
    if (missingForMin <= 0) return [];
    const inCartIds = new Set(cart.map((c) => c.product.idProducto));
    return [...products]
      .filter((p) => p.disponible && !inCartIds.has(p.idProducto))
      .sort((a, b) => (parseFloat(a.precio) || 0) - (parseFloat(b.precio) || 0))
      .slice(0, 3);
  }, [products, cart, missingForMin]);

  if (!isCartOpen) return null;

  const deliveryCost = subtotal > 0 ? estimatedZone.tarifa : 0;
  const grandTotal = Math.max(0, subtotal - promoDiscount + deliveryCost);

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setApplyingPromo(true);
    setPromoFeedback(null);
    const res = await applyPromoCode(promoInput);
    setApplyingPromo(false);
    setPromoFeedback({ ok: res.success, text: res.message });
    if (res.success) setPromoInput("");
  };

  const handleProceed = () => {
    if (!isAuthenticated) {
      void trackFunnelEventApi({
        tipoEvento: "FRICCION_LOGIN",
        detalle: "Se solicitó iniciar sesión o registrarse al ir a pagar",
        monto: subtotal
      });
    }
    setIsCartOpen(false);
    requireAuth(
      "Para confirmar tu pedido de chifa y realizar el seguimiento en tiempo real, por favor inicia sesión o crea tu cuenta.",
      () => {
        onOpenCheckout();
      }
    );
  };

  return (
    <div className="cart-overlay" onClick={() => setIsCartOpen(false)}>
      <aside
        className="cart-drawer"
        onClick={(e) => e.stopPropagation()}
        aria-label="Carrito de compras"
      >
        <div className="cart-header">
          <div className="cart-title-group">
            <h2>🛒 Tu Pedido</h2>
            <span className="cart-count">({totalItems} {totalItems === 1 ? "ítem" : "ítems"})</span>
          </div>
          <button
            className="cart-close-btn"
            onClick={() => setIsCartOpen(false)}
            aria-label="Cerrar carrito"
          >
            ✕
          </button>
        </div>

        {cart.length === 0 ? (
          <div className="cart-empty">
            <div className="cart-empty-icon">🥢</div>
            <p className="cart-empty-title">Tu pedido está vacío</p>
            <p className="cart-empty-desc">
              Agrega tus platos favoritos de Four Seas para comenzar.
            </p>
            <button
              className="cart-browse-btn"
              onClick={() => setIsCartOpen(false)}
            >
              Ver la carta
            </button>
          </div>
        ) : (
          <>
            <div className="cart-items-list">
              {cart.map((item) => {
                const itemPrice = parseFloat(item.product.precio) || 0;
                const itemTotal = (itemPrice * item.quantity).toFixed(2);

                return (
                  <div key={item.product.idProducto} className="cart-item">
                    <div className="cart-item-header">
                      <div className="cart-item-info">
                        <h4 className="cart-item-title">{item.product.nombre}</h4>
                        <span className="cart-item-unit-price">
                          S/ {itemPrice.toFixed(2)} c/u
                        </span>
                      </div>
                      <button
                        className="cart-item-remove"
                        onClick={() => removeFromCart(item.product.idProducto)}
                        title="Eliminar plato"
                      >
                        🗑️
                      </button>
                    </div>

                    <div className="cart-item-footer">
                      <div className="cart-item-qty">
                        <button
                          className="qty-btn"
                          onClick={() =>
                            updateQuantity(
                              item.product.idProducto,
                              item.quantity - 1
                            )
                          }
                        >
                          -
                        </button>
                        <span className="qty-value">{item.quantity}</span>
                        <button
                          className="qty-btn"
                          onClick={() =>
                            updateQuantity(
                              item.product.idProducto,
                              item.quantity + 1
                            )
                          }
                        >
                          +
                        </button>
                      </div>

                      <div className="cart-item-subtotal">
                        S/ {itemTotal}
                      </div>
                    </div>

                    <div className="cart-item-notes-container">
                      <input
                        type="text"
                        placeholder="Nota: ej. sin cebolla china, salsa extra..."
                        defaultValue={item.notes || ""}
                        onBlur={(e) => {
                          updateNotes(item.product.idProducto, e.target.value);
                        }}
                        className="cart-item-notes-input"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="cart-summary">
              {missingForMin > 0 && quickUpsellDishes.length > 0 && (
                <div className="cart-upsell-card">
                  <div className="cart-upsell-title">
                    🥢 Te faltan <strong>S/ {missingForMin.toFixed(2)}</strong> para el pedido mínimo de {estimatedZone.nombre} (S/ {estimatedZone.pedidoMinimo.toFixed(2)})
                  </div>
                  <div className="cart-upsell-chips">
                    {quickUpsellDishes.map((dish) => (
                      <button
                        key={dish.idProducto}
                        type="button"
                        className="cart-upsell-chip"
                        onClick={() => addToCart(dish, 1)}
                      >
                        + {dish.nombre} (S/ {parseFloat(dish.precio).toFixed(2)})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="cart-promo-box">
                {appliedPromo ? (
                  <div className="cart-promo-applied">
                    <div>
                      <strong>🎁 {appliedPromo.codigo}</strong>
                      <small>{promoDetail || appliedPromo.titulo}</small>
                    </div>
                    <button
                      type="button"
                      className="cart-promo-remove-btn"
                      onClick={() => {
                        removePromo();
                        setPromoFeedback(null);
                      }}
                    >
                      Quitar
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyPromo} className="cart-promo-form">
                    <input
                      type="text"
                      placeholder="Código oferta (ej. TAYPA18)"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value)}
                    />
                    <button type="submit" disabled={applyingPromo}>
                      {applyingPromo ? "..." : "Aplicar"}
                    </button>
                  </form>
                )}
                {promoFeedback && (
                  <p className={`cart-promo-feedback ${promoFeedback.ok ? "ok" : "err"}`}>
                    {promoFeedback.text}
                  </p>
                )}
              </div>

              <div className="summary-row">
                <span>Subtotal platos:</span>
                <span>S/ {subtotal.toFixed(2)}</span>
              </div>
              {promoDiscount > 0 && (
                <div className="summary-row" style={{ color: "#15803d", fontWeight: 700 }}>
                  <span>Descuento ({appliedPromo?.codigo}):</span>
                  <span>-S/ {promoDiscount.toFixed(2)}</span>
                </div>
              )}
              <div className="summary-row">
                <span>Costo de delivery estimado:</span>
                <span>S/ {deliveryCost.toFixed(2)}</span>
              </div>
              <div className="summary-row total-row">
                <span>Total a pagar:</span>
                <span>S/ {grandTotal.toFixed(2)}</span>
              </div>

              <div className="cart-actions">
                <button
                  className="checkout-btn"
                  onClick={handleProceed}
                >
                  Continuar al Pedido · S/ {grandTotal.toFixed(2)}
                </button>
                <button className="cart-clear-btn" onClick={clearCart}>
                  Vaciar pedido
                </button>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
