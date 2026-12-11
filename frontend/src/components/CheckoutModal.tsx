import React, { useState, useEffect, useMemo, useRef } from "react";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { useOrders } from "../context/OrderContext";
import { useStore } from "../context/StoreContext";
import type { DeliveryZone } from "../context/StoreContext";
import { trackFunnelEventApi } from "../services/analytics.service";

function findMatchingZone(zones: DeliveryZone[], text?: string): DeliveryZone | undefined {
  const query = text?.trim().toLowerCase();
  if (!query) return undefined;
  return zones.find((z) => {
    const fullName = z.nombre.toLowerCase();
    const baseName = fullName.replace(/\s*\(.*?\)/g, "").trim();
    return fullName.includes(query) || (baseName.length > 0 && query.includes(baseName));
  });
}

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOrderCreated?: (idPedido: number) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  onOrderCreated
}) => {
  const {
    cart,
    subtotal,
    addToCart,
    clearCart,
    appliedPromo,
    promoDiscount,
    promoDetail,
    applyPromoCode,
    removePromo
  } = useCart();
  const { user, isAuthenticated, setIsAuthModalOpen, currentAddress, adjustUserPointsLocal } = useAuth();
  const { createOrder } = useOrders();
  const { isStoreOpen, closedReason, deliveryZones, freeDeliveryThreshold, products } = useStore();
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [promoStatusMsg, setPromoStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [redeemPoints, setRedeemPoints] = useState(false);
  const trackedCheckoutOpenRef = useRef(false);

  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [zonaId, setZonaId] = useState("");
  const [direccion, setDireccion] = useState("");
  const [referencia, setReferencia] = useState("");
  const [metodoPago, setMetodoPago] = useState("YAPE");
  const [montoEfectivo, setMontoEfectivo] = useState("");
  const [comentarios, setComentarios] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedId, setConfirmedId] = useState<number | null>(null);
  const [confirmedTotal, setConfirmedTotal] = useState<number | null>(null);

  const activeZones = useMemo(
    () => deliveryZones.filter((z) => z.activa),
    [deliveryZones]
  );

  const wasOpenRef = useRef(false);
  const lastAuthUserIdRef = useRef<string | null>(null);

  const effectiveZonaId = activeZones.some((z) => z.id === zonaId)
    ? zonaId
    : activeZones[0]?.id || "";

  // Auto-completar datos solo al abrir el modal o al iniciar sesión desde el checkout
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      lastAuthUserIdRef.current = null;
      return;
    }

    const currentUserId = isAuthenticated && user ? user.id : null;
    const justOpened = !wasOpenRef.current;
    const userChangedWhileOpen =
      currentUserId !== null && lastAuthUserIdRef.current !== currentUserId;

    if (justOpened || userChangedWhileOpen) {
      if (isAuthenticated && user) {
        setNombre(user.nombreCompleto);
        if (user.telefono) setTelefono(user.telefono);
        if (user.email) setEmail(user.email);
        const resolvedAddress = user.direccion || currentAddress || "";
        if (resolvedAddress) setDireccion(resolvedAddress);

        const foundZone =
          findMatchingZone(activeZones, user.distrito) ||
          findMatchingZone(activeZones, resolvedAddress);
        if (foundZone) setZonaId(foundZone.id);
      } else {
        if (currentAddress) setDireccion(currentAddress);
        const foundZone = findMatchingZone(activeZones, currentAddress);
        if (foundZone) setZonaId(foundZone.id);
      }
    }

    wasOpenRef.current = true;
    lastAuthUserIdRef.current = currentUserId;
  }, [isOpen, isAuthenticated, user, currentAddress, activeZones]);

  const currentZone =
    activeZones.find((z) => z.id === effectiveZonaId) ||
    activeZones[0] || {
      id: "0",
      nombre: "San Miguel",
      tarifa: 4.0,
      tiempoEstimado: "30 - 45 min",
      pedidoMinimo: 20.0,
      activa: true
    };

  const availablePoints = user?.puntosAcumulados ?? 0;
  const maxRedeemablePoints = Math.min(
    availablePoints,
    Math.max(0, Math.floor(subtotal - promoDiscount))
  );
  const appliedPoints = redeemPoints ? maxRedeemablePoints : 0;
  const pointsDiscount = Number(appliedPoints.toFixed(2));

  const isFreeDelivery = freeDeliveryThreshold > 0 && subtotal >= freeDeliveryThreshold;
  const costoEnvio = isFreeDelivery ? 0 : currentZone.tarifa;
  const grandTotal = Math.max(
    0,
    Number((subtotal - promoDiscount - pointsDiscount + costoEnvio).toFixed(2))
  );
  const isMinOrderMet = subtotal >= currentZone.pedidoMinimo;

  const quickUpsellDishes = useMemo(() => {
    if (isMinOrderMet) return [];
    const inCartIds = new Set(cart.map((c) => c.product.idProducto));
    return [...products]
      .filter((p) => p.disponible && !inCartIds.has(p.idProducto))
      .sort((a, b) => (parseFloat(a.precio) || 0) - (parseFloat(b.precio) || 0))
      .slice(0, 3);
  }, [isMinOrderMet, products, cart]);

  useEffect(() => {
    if (!isOpen) {
      trackedCheckoutOpenRef.current = false;
      return;
    }
    if (!trackedCheckoutOpenRef.current && cart.length > 0) {
      trackedCheckoutOpenRef.current = true;
      void trackFunnelEventApi({
        tipoEvento: "ABRIO_CHECKOUT",
        detalle: `${cart.length} platos en carrito (${currentZone.nombre})`,
        distrito: currentZone.nombre,
        monto: grandTotal
      });
      if (!isStoreOpen) {
        void trackFunnelEventApi({
          tipoEvento: "FRICCION_TIENDA_PAUSA",
          detalle: `Tienda en pausa operativa al abrir checkout`,
          distrito: currentZone.nombre,
          monto: grandTotal
        });
      } else if (!isMinOrderMet) {
        void trackFunnelEventApi({
          tipoEvento: "FRICCION_MINIMO",
          detalle: `Subtotal S/ ${subtotal.toFixed(2)} debajo del mínimo S/ ${currentZone.pedidoMinimo.toFixed(2)} en ${currentZone.nombre}`,
          distrito: currentZone.nombre,
          monto: subtotal
        });
      }
    }
  }, [isOpen, cart.length, currentZone.nombre, currentZone.pedidoMinimo, grandTotal, isStoreOpen, isMinOrderMet, subtotal]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStoreOpen) {
      alert(`En este momento Four Seas está en pausa operativa:\n\n"${closedReason}"`);
      return;
    }
    if (!isMinOrderMet) {
      alert(
        `El pedido mínimo para envíos a ${currentZone.nombre} es de S/ ${currentZone.pedidoMinimo.toFixed(2)}. Tu subtotal actual es de S/ ${subtotal.toFixed(2)}.`
      );
      return;
    }
    if (!nombre.trim() || !telefono.trim() || !direccion.trim()) {
      alert("Por favor completa los campos obligatorios: Nombre, Teléfono y Dirección.");
      return;
    }

    setIsSubmitting(true);

    setTimeout(async () => {
      const ownerId =
        isAuthenticated && user ? user.id : `guest_${Date.now()}`;
      const ownerUsername =
        isAuthenticated && user
          ? user.nombreUsuario.trim().toLowerCase()
          : ownerId;

      try {
        // Registrar el pedido en el OrderContext centralizado vinculado al cliente
        const created = await createOrder({
          clienteId: ownerId,
          clienteUsuario: ownerUsername,
          cliente: {
            nombre: nombre.trim(),
            telefono: telefono.trim(),
            email: email.trim() || undefined,
            direccion: direccion.trim(),
            referencia: referencia.trim() || undefined,
            distrito: currentZone.nombre
          },
          items: cart.map((item) => ({
            idProducto: item.product.idProducto,
            nombre: item.product.nombre,
            precio: parseFloat(item.product.precio) || 0,
            cantidad: item.quantity,
            observaciones: item.notes
          })),
          subtotal,
          costoEnvio,
          descuento: promoDiscount > 0 ? promoDiscount : undefined,
          codigoPromocion: appliedPromo?.codigo,
          puntosCanjeados: appliedPoints > 0 ? appliedPoints : undefined,
          descuentoPuntos: pointsDiscount > 0 ? pointsDiscount : undefined,
          total: grandTotal,
          metodoPago,
          montoEfectivo: metodoPago === "EFECTIVO" ? montoEfectivo : undefined,
          comentarios: comentarios.trim() || undefined
        });

        if (appliedPoints > 0) {
          adjustUserPointsLocal(-appliedPoints);
          setRedeemPoints(false);
        }

        void trackFunnelEventApi({
          tipoEvento: "COMPRA_EXITOSA",
          detalle: `Pedido #${created.idPedido} confirmado (${currentZone.nombre})${
            appliedPromo ? ` con promo ${appliedPromo.codigo}` : ""
          }`,
          distrito: currentZone.nombre,
          monto: created.total
        });

        setConfirmedId(created.idPedido);
        setConfirmedTotal(created.total);
        clearCart();

        if (onOrderCreated) {
          onOrderCreated(created.idPedido);
        }
      } catch {
        alert("No se pudo registrar tu pedido en el servidor. Inténtalo nuevamente.");
      } finally {
        setIsSubmitting(false);
      }
    }, 600);
  };

  const handleCloseModal = () => {
    if (!confirmedId && cart.length > 0) {
      void trackFunnelEventApi({
        tipoEvento: "ABANDONO_CHECKOUT",
        detalle: !isMinOrderMet
          ? `Abandonó checkout por pedido mínimo (S/ ${subtotal.toFixed(2)} < S/ ${currentZone.pedidoMinimo.toFixed(2)})`
          : `Cerró checkout antes de confirmar (${cart.length} platos)`,
        distrito: currentZone.nombre,
        monto: grandTotal
      });
    }
    setConfirmedId(null);
    setConfirmedTotal(null);
    onClose();
  };

  const handleGoToTracking = () => {
    const id = confirmedId;
    setConfirmedId(null);
    setConfirmedTotal(null);
    onClose();
    if (onOrderCreated && id) {
      onOrderCreated(id);
    }
  };

  return (
    <div className="modal-overlay" onClick={handleCloseModal}>
      <div className="checkout-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{confirmedId ? "🎉 ¡Pedido Recibido con Éxito!" : "🛵 Confirmar Entrega Four Seas"}</h2>
          <button className="modal-close-btn" onClick={handleCloseModal}>
            ✕
          </button>
        </div>

        {confirmedId ? (
          <div className="order-success-view">
            <div className="success-badge-icon">✅</div>
            <h3>¡Tu pedido #{confirmedId} ya está en marcha!</h3>
            <p className="success-tagline">
              El restaurante Four Seas International House ha recibido tu orden y ya está encendiendo los woks.
            </p>

            <div className="order-ticket">
              <div className="ticket-header">
                <strong>Pedido #{confirmedId}</strong>
                <span>Entrega en aprox. {currentZone.tiempoEstimado}</span>
              </div>
              <div className="ticket-divider"></div>
              <div className="ticket-row">
                <span>Destino:</span>
                <span>{direccion} ({currentZone.nombre})</span>
              </div>
              <div className="ticket-row">
                <span>Método de pago:</span>
                <span>{metodoPago}</span>
              </div>
              <div className="ticket-row highlight">
                <span>Total a pagar:</span>
                <span>S/ {(confirmedTotal ?? grandTotal).toFixed(2)}</span>
              </div>
            </div>

            <div className="success-actions-row">
              <button className="track-order-btn" onClick={handleGoToTracking}>
                📦 Ver Historial y Seguimiento en Tiempo Real
              </button>
              <button
                className="success-done-btn"
                onClick={handleCloseModal}
              >
                Cerrar
              </button>
            </div>
          </div>
        ) : (
          <form className="checkout-form" onSubmit={handleSubmit}>
            {!isAuthenticated && (
              <div className="checkout-auth-hint">
                <span>💡 ¿Tienes cuenta en Four Seas / PedidosYa?</span>
                <button
                  type="button"
                  className="hint-login-btn"
                  onClick={() => setIsAuthModalOpen(true)}
                >
                  Iniciar sesión para autocompletar
                </button>
              </div>
            )}

            <div className="form-sections-grid">
              {/* Sección Datos Cliente */}
              <div className="form-section">
                <h4 className="section-title">1. Datos de Contacto</h4>
                <div className="input-group">
                  <label htmlFor="chk_nombre">Nombre completo *</label>
                  <input
                    id="chk_nombre"
                    type="text"
                    required
                    placeholder="Ej. Juan Pérez"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                  />
                </div>

                <div className="input-group">
                  <label htmlFor="chk_telefono">Teléfono celular para el repartidor *</label>
                  <input
                    id="chk_telefono"
                    type="tel"
                    required
                    placeholder="Ej. 987 654 321"
                    value={telefono}
                    onChange={(e) => setTelefono(e.target.value)}
                  />
                </div>

                <div className="input-group">
                  <label htmlFor="chk_email">Correo / Gmail (para enviarte la boleta)</label>
                  <input
                    id="chk_email"
                    type="email"
                    placeholder="Ej. tu_nombre@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <h4 className="section-title" style={{ marginTop: "1rem" }}>
                  2. Dirección de Entrega
                </h4>
                <div className="input-group">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.35rem" }}>
                    <label htmlFor="chk_zona" style={{ margin: 0 }}>Distrito / Zona de cobertura *</label>
                    <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--primary)" }}>
                      ⏱️ {currentZone.tiempoEstimado}
                    </span>
                  </div>
                  <select
                    id="chk_zona"
                    value={effectiveZonaId}
                    onChange={(e) => setZonaId(e.target.value)}
                  >
                    {activeZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.nombre} · {isFreeDelivery ? "Envío Gratis 🎉" : `S/ ${z.tarifa.toFixed(2)}`} · ⏱️ {z.tiempoEstimado}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="input-group">
                  <label htmlFor="chk_direccion">Dirección exacta *</label>
                  <input
                    id="chk_direccion"
                    type="text"
                    required
                    placeholder="Av. / Calle / Jr. y número"
                    value={direccion}
                    onChange={(e) => setDireccion(e.target.value)}
                  />
                </div>

                <div className="input-group">
                  <label htmlFor="chk_referencia">Referencia / Dpto</label>
                  <input
                    id="chk_referencia"
                    type="text"
                    placeholder="Ej. Dpto 402, timbre blanco, frente al parque"
                    value={referencia}
                    onChange={(e) => setReferencia(e.target.value)}
                  />
                </div>
              </div>

              {/* Sección Pago y Resumen */}
              <div className="form-section">
                <h4 className="section-title">3. Forma de Pago</h4>
                <div className="payment-options">
                  <label
                    className={`payment-card ${metodoPago === "YAPE" ? "selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="pago"
                      value="YAPE"
                      checked={metodoPago === "YAPE"}
                      onChange={() => setMetodoPago("YAPE")}
                    />
                    <span className="pay-name">📱 Yape / Plin</span>
                  </label>

                  <label
                    className={`payment-card ${metodoPago === "EFECTIVO" ? "selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="pago"
                      value="EFECTIVO"
                      checked={metodoPago === "EFECTIVO"}
                      onChange={() => setMetodoPago("EFECTIVO")}
                    />
                    <span className="pay-name">💵 Efectivo al entregar</span>
                  </label>

                  <label
                    className={`payment-card ${metodoPago === "TARJETA" ? "selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="pago"
                      value="TARJETA"
                      checked={metodoPago === "TARJETA"}
                      onChange={() => setMetodoPago("TARJETA")}
                    />
                    <span className="pay-name">💳 Tarjeta (POS inalámbrico)</span>
                  </label>
                </div>

                {metodoPago === "EFECTIVO" && (
                  <div className="input-group" style={{ marginTop: "0.5rem" }}>
                    <label htmlFor="chk_monto">¿Con cuánto pagarás? (para llevarte vuelto)</label>
                    <input
                      id="chk_monto"
                      type="text"
                      placeholder="Ej. S/ 50.00"
                      value={montoEfectivo}
                      onChange={(e) => setMontoEfectivo(e.target.value)}
                    />
                  </div>
                )}

                <div className="input-group" style={{ marginTop: "0.8rem" }}>
                  <label htmlFor="chk_comentarios">Instrucciones de entrega</label>
                  <textarea
                    id="chk_comentarios"
                    rows={2}
                    placeholder="Sin cubiertos, salsa de tamarindo extra, dejar en recepción..."
                    value={comentarios}
                    onChange={(e) => setComentarios(e.target.value)}
                  />
                </div>

                {/* Cupón / Promoción */}
                <div className="checkout-promo-card">
                  {appliedPromo ? (
                    <div className="checkout-promo-active">
                      <div>
                        <strong>🎁 {appliedPromo.codigo}</strong>
                        <span>{promoDetail || appliedPromo.titulo}</span>
                      </div>
                      <button type="button" onClick={() => removePromo()}>
                        Quitar
                      </button>
                    </div>
                  ) : (
                    <div className="checkout-promo-row">
                      <input
                        type="text"
                        placeholder="¿Tienes cupón? Ej. TAYPA18"
                        value={promoCodeInput}
                        onChange={(e) => setPromoCodeInput(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await applyPromoCode(promoCodeInput);
                          setPromoStatusMsg({ ok: res.success, text: res.message });
                          if (res.success) setPromoCodeInput("");
                        }}
                      >
                        Aplicar
                      </button>
                    </div>
                  )}
                  {promoStatusMsg && (
                    <small className={promoStatusMsg.ok ? "promo-ok" : "promo-err"}>
                      {promoStatusMsg.text}
                    </small>
                  )}
                </div>

                {/* Billetera de Puntos de Fidelidad */}
                {availablePoints > 0 && (
                  <label className={`checkout-points-card ${redeemPoints ? "is-checked" : ""}`}>
                    <input
                      type="checkbox"
                      checked={redeemPoints}
                      onChange={(e) => setRedeemPoints(e.target.checked)}
                      disabled={maxRedeemablePoints <= 0}
                    />
                    <div className="checkout-points-info">
                      <strong>
                        ⭐ Billetera Four Seas: {availablePoints} puntos (= S/ {availablePoints.toFixed(2)})
                      </strong>
                      <small>
                        {maxRedeemablePoints > 0
                          ? `Canjear ${maxRedeemablePoints} punto(s) para descontar S/ ${maxRedeemablePoints.toFixed(2)} ahora`
                          : "El subtotal ya está cubierto por otra promoción"}
                      </small>
                    </div>
                  </label>
                )}

                {/* Resumen del Pedido */}
                <div className="checkout-summary-box">
                  <div className="summary-title">Resumen del Pedido</div>
                  <div className="checkout-items-mini">
                    {cart.map((item) => (
                      <div key={item.product.idProducto} className="mini-item">
                        <span>{item.quantity}x {item.product.nombre}</span>
                        <span>
                          S/ {(parseFloat(item.product.precio) * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="checkout-calc-row">
                    <span>Subtotal:</span>
                    <span>S/ {subtotal.toFixed(2)}</span>
                  </div>
                  {promoDiscount > 0 && (
                    <div className="checkout-calc-row" style={{ color: "#15803d", fontWeight: 700 }}>
                      <span>Descuento ({appliedPromo?.codigo}):</span>
                      <span>-S/ {promoDiscount.toFixed(2)}</span>
                    </div>
                  )}
                  {pointsDiscount > 0 && (
                    <div className="checkout-calc-row" style={{ color: "#b45309", fontWeight: 700 }}>
                      <span>Canje de puntos ({appliedPoints} pts):</span>
                      <span>-S/ {pointsDiscount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="checkout-calc-row">
                    <span>Delivery ({currentZone.nombre}):</span>
                    {isFreeDelivery ? (
                      <span style={{ color: "#16a34a", fontWeight: 800 }}>
                        S/ 0.00 (¡Envío Gratis! 🎉)
                      </span>
                    ) : (
                      <span>S/ {costoEnvio.toFixed(2)}</span>
                    )}
                  </div>
                  <div className="checkout-calc-row grand-total">
                    <span>Total a pagar:</span>
                    <span>S/ {grandTotal.toFixed(2)}</span>
                  </div>
                  <div style={{ marginTop: "0.5rem", fontSize: "0.8rem", color: "var(--gray-500)", textAlign: "center" }}>
                    ⏱️ Tiempo de llegada estimado: <strong>{currentZone.tiempoEstimado}</strong>
                  </div>
                </div>

                {!isStoreOpen && (
                  <div className="alert alert-error" style={{ marginBottom: "1rem" }}>
                    🏮 <strong>Restaurante en Pausa Operativa:</strong> {closedReason}
                  </div>
                )}

                {!isMinOrderMet && (
                  <div className="alert alert-warning checkout-upsell-alert" style={{ marginBottom: "1rem" }}>
                    <div>
                      ⚠️ <strong>Pedido mínimo:</strong> El monto mínimo para envíos a {currentZone.nombre} es de <strong>S/ {currentZone.pedidoMinimo.toFixed(2)}</strong>. Te faltan <strong>S/ {(currentZone.pedidoMinimo - subtotal).toFixed(2)}</strong>.
                    </div>
                    {quickUpsellDishes.length > 0 && (
                      <div className="checkout-upsell-actions">
                        <small>Complétalo en 1 clic:</small>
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
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || cart.length === 0 || !isStoreOpen || !isMinOrderMet}
                  className="submit-order-btn"
                >
                  {!isStoreOpen
                    ? "🏮 Restaurante en Pausa Operativa"
                    : !isMinOrderMet
                    ? `⚠️ Pedido mínimo S/ ${currentZone.pedidoMinimo.toFixed(2)}`
                    : isSubmitting
                    ? "Confirmando pedido..."
                    : `Hacer Pedido · S/ ${grandTotal.toFixed(2)}`}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
