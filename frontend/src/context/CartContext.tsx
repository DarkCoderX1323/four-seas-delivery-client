import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Product } from "../services/product.service";
import { trackFunnelEventApi } from "../services/analytics.service";
import {
  calculatePromoDiscount,
  DEFAULT_LOCAL_PROMOS,
  validatePromoCodeApi
} from "../services/promo.service";
import type { PromoCampaign } from "../services/promo.service";
import { extractApiErrorMessage, isBackendUnavailableError } from "../services/api";

export interface CartItem {
  product: Product;
  quantity: number;
  notes?: string;
}

export interface CartContextType {
  cart: CartItem[];
  addToCart: (product: Product, quantity?: number, notes?: string) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  updateNotes: (productId: string, notes: string) => void;
  clearCart: () => void;
  totalItems: number;
  subtotal: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  appliedPromo: PromoCampaign | null;
  promoDiscount: number;
  promoDetail: string;
  applyPromoCode: (code: string) => Promise<{ success: boolean; message: string }>;
  removePromo: () => void;
}

const CART_STORAGE_KEY = "four_seas_cart_v1";
const PROMO_STORAGE_KEY = "four_seas_applied_promo_v1";

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [appliedPromo, setAppliedPromo] = useState<PromoCampaign | null>(() => {
    try {
      const saved = localStorage.getItem(PROMO_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [isCartOpen, setIsCartOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignorar errores de quota de localStorage
    }
  }, [cart]);

  useEffect(() => {
    try {
      if (appliedPromo) {
        localStorage.setItem(PROMO_STORAGE_KEY, JSON.stringify(appliedPromo));
      } else {
        localStorage.removeItem(PROMO_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [appliedPromo]);

  const addToCart = (product: Product, quantity = 1, notes?: string) => {
    const wasEmpty = cart.length === 0;
    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (item) => item.product.idProducto === product.idProducto
      );

      if (existingIndex > -1) {
        const updated = [...prev];
        const current = updated[existingIndex];
        updated[existingIndex] = {
          ...current,
          quantity: current.quantity + quantity,
          notes: notes !== undefined ? notes : current.notes
        };
        return updated;
      }

      return [...prev, { product, quantity, notes }];
    });
    if (wasEmpty) {
      void trackFunnelEventApi({
        tipoEvento: "AGREGO_CARRITO",
        detalle: `Agregó ${product.nombre} (S/ ${product.precio})`,
        monto: parseFloat(product.precio) || 0
      });
    }
    setIsCartOpen(true);
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.idProducto !== productId));
  };

  const updateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart((prev) =>
      prev.map((item) =>
        item.product.idProducto === productId ? { ...item, quantity } : item
      )
    );
  };

  const updateNotes = (productId: string, notes: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.product.idProducto === productId ? { ...item, notes } : item
      )
    );
  };

  const clearCart = () => {
    setCart([]);
    setAppliedPromo(null);
  };

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const subtotal = cart.reduce((sum, item) => {
    const priceNum = parseFloat(item.product.precio) || 0;
    return sum + priceNum * item.quantity;
  }, 0);

  const { discount: promoDiscount, detail: promoDetail } = useMemo(
    () => calculatePromoDiscount(appliedPromo, cart, subtotal),
    [appliedPromo, cart, subtotal]
  );

  const applyPromoCode = useCallback(
    async (rawCode: string): Promise<{ success: boolean; message: string }> => {
      const clean = rawCode.trim().toUpperCase();
      if (!clean) {
        return { success: false, message: "Ingresa un código promocional (ej. TAYPA18)." };
      }

      try {
        const promo = await validatePromoCodeApi(clean);
        setAppliedPromo(promo);
        void trackFunnelEventApi({
          tipoEvento: "CANJE_PROMO",
          detalle: `Aplicó promoción ${promo.codigo}: ${promo.titulo}`,
          monto: subtotal
        });
        return { success: true, message: `🎁 Promoción activada: ${promo.titulo}` };
      } catch (err) {
        if (!isBackendUnavailableError(err)) {
          return {
            success: false,
            message: extractApiErrorMessage(err, "Código promocional no válido o inactivo.")
          };
        }
        const localMatch = DEFAULT_LOCAL_PROMOS.find(
          (p) => p.codigo.toUpperCase() === clean && p.activa
        );
        if (!localMatch) {
          return {
            success: false,
            message: "Código promocional no encontrado."
          };
        }
        setAppliedPromo(localMatch);
        return { success: true, message: `🎁 Promoción activada: ${localMatch.titulo}` };
      }
    },
    [subtotal]
  );

  const removePromo = useCallback(() => {
    setAppliedPromo(null);
  }, []);

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        updateNotes,
        clearCart,
        totalItems,
        subtotal,
        isCartOpen,
        setIsCartOpen,
        appliedPromo,
        promoDiscount,
        promoDetail,
        applyPromoCode,
        removePromo
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = (): CartContextType => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart debe ser usado dentro de un CartProvider");
  }
  return context;
};
