import React, { createContext, useContext, useEffect, useState } from "react";
import type { Product, CreateProductInput } from "../services/product.service";
import type { Category } from "../services/category.service";
import {
  getProducts,
  createProduct as createProductApi,
  updateProduct as updateProductApi
} from "../services/product.service";
import { getCategories } from "../services/category.service";
import { MOCK_PRODUCTS, MOCK_CATEGORIES } from "../services/mockData";
import { getStoredAuthToken } from "../services/api";
import {
  createZoneApi,
  deleteZoneApi,
  getZonesAndSettingsApi,
  resetZonesApi,
  updateStoreSettingsApi,
  updateZoneApi
} from "../services/zone.service";

export interface DeliveryZone {
  id: string;
  nombre: string;
  tarifa: number;
  tiempoEstimado: string;
  pedidoMinimo: number;
  activa: boolean;
}

interface StoreContextType {
  // Estado general de la tienda
  isStoreOpen: boolean;
  toggleStoreOpen: (forceState?: boolean) => void;
  closedReason: string;
  setClosedReason: (reason: string) => void;
  estimatedDeliveryTime: string;
  setEstimatedDeliveryTime: (time: string) => void;

  // Catálogo y disponibilidad de platos
  products: Product[];
  categories: Category[];
  loading: boolean;
  isLiveApi: boolean;
  toggleProductAvailability: (idProducto: string) => void;
  resetAllProductsAvailability: () => void;
  updateProductPrice: (idProducto: string, newPrice: string) => void;
  addProduct: (input: CreateProductInput) => Promise<Product>;
  updateProductDetails: (
    idProducto: string,
    updates: Partial<Pick<Product, "nombre" | "precio" | "descripcion" | "imagen" | "disponible" | "idCategoria" | "categoria">>
  ) => void;
  deleteProduct: (idProducto: string) => void;
  refreshCatalog: () => Promise<void>;
  outOfStockCount: number;

  // Zonas de Cobertura y Tarifas de Delivery
  deliveryZones: DeliveryZone[];
  freeDeliveryThreshold: number;
  setFreeDeliveryThreshold: (amount: number) => void;
  updateZoneTarifa: (id: string, tarifa: number) => void;
  updateZoneDetails: (zone: DeliveryZone) => void;
  toggleZoneActive: (id: string) => void;
  addDeliveryZone: (newZone: Omit<DeliveryZone, "id">) => void;
  deleteDeliveryZone: (id: string) => void;
  resetDefaultZones: () => void;
}

const STORE_OPEN_KEY = "four_seas_store_open_status_v1";
const STORE_REASON_KEY = "four_seas_store_closed_reason_v1";
const STORE_PRODUCTS_KEY = "four_seas_products_stock_v1";
const STORE_PRICES_KEY = "four_seas_products_prices_v1";
const STORE_CUSTOM_PRODUCTS_KEY = "four_seas_custom_products_v1";
const STORE_CUSTOM_CATEGORIES_KEY = "four_seas_custom_categories_v1";
const STORE_DELETED_PRODUCTS_KEY = "four_seas_deleted_products_v1";
const STORE_ZONES_KEY = "four_seas_delivery_zones_v2";
const STORE_FREE_DELIVERY_KEY = "four_seas_free_delivery_v1";

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_ZONES: DeliveryZone[] = [
  { id: "1", nombre: "San Borja (Sede Principal)", tarifa: 4.0, tiempoEstimado: "25 - 35 min", pedidoMinimo: 20.0, activa: true },
  { id: "2", nombre: "Surquillo", tarifa: 5.0, tiempoEstimado: "25 - 35 min", pedidoMinimo: 25.0, activa: true },
  { id: "3", nombre: "San Isidro", tarifa: 5.5, tiempoEstimado: "30 - 40 min", pedidoMinimo: 25.0, activa: true },
  { id: "4", nombre: "Miraflores", tarifa: 5.5, tiempoEstimado: "30 - 45 min", pedidoMinimo: 30.0, activa: true },
  { id: "5", nombre: "Santiago de Surco", tarifa: 6.0, tiempoEstimado: "35 - 45 min", pedidoMinimo: 30.0, activa: true },
  { id: "6", nombre: "La Victoria", tarifa: 5.5, tiempoEstimado: "30 - 45 min", pedidoMinimo: 25.0, activa: true },
  { id: "7", nombre: "Lince", tarifa: 6.0, tiempoEstimado: "35 - 50 min", pedidoMinimo: 30.0, activa: true },
  { id: "8", nombre: "Jesús María", tarifa: 6.5, tiempoEstimado: "40 - 50 min", pedidoMinimo: 35.0, activa: true },
  { id: "9", nombre: "Magdalena del Mar", tarifa: 7.0, tiempoEstimado: "40 - 55 min", pedidoMinimo: 35.0, activa: true },
  { id: "10", nombre: "San Miguel", tarifa: 7.5, tiempoEstimado: "45 - 60 min", pedidoMinimo: 40.0, activa: true }
];

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Estado de apertura del restaurante
  const [isStoreOpen, setIsStoreOpen] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORE_OPEN_KEY);
    return saved !== null ? JSON.parse(saved) : true;
  });

  const [closedReason, setClosedReasonState] = useState<string>(() => {
    return (
      localStorage.getItem(STORE_REASON_KEY) ||
      "Cocina en pausa operativa por alta demanda de pedidos. Reanudamos la atención en breve."
    );
  });

  const [estimatedDeliveryTime, setEstimatedDeliveryTime] = useState<string>("35 - 50 min");

  // 2. Catálogo de productos y categorías
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isLiveApi, setIsLiveApi] = useState<boolean>(false);

  // 3. Zonas de Cobertura y Delivery
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>(() => {
    const saved = localStorage.getItem(STORE_ZONES_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {
        // Fallback si JSON está corrupto
      }
    }
    return DEFAULT_ZONES;
  });

  const [freeDeliveryThreshold, setFreeDeliveryThresholdState] = useState<number>(() => {
    const saved = localStorage.getItem(STORE_FREE_DELIVERY_KEY);
    return saved !== null ? parseFloat(saved) : 80.0;
  });

  const setFreeDeliveryThreshold = (amount: number) => {
    setFreeDeliveryThresholdState(amount);
    localStorage.setItem(STORE_FREE_DELIVERY_KEY, amount.toString());
    if (getStoredAuthToken()) {
      void updateStoreSettingsApi({ freeDeliveryThreshold: amount }).catch(() => {
        // Respaldo local ya guardado
      });
    }
  };

  const saveZones = (zones: DeliveryZone[]) => {
    setDeliveryZones(zones);
    localStorage.setItem(STORE_ZONES_KEY, JSON.stringify(zones));
  };

  const updateZoneTarifa = (id: string, tarifa: number) => {
    const updated = deliveryZones.map((z) => (z.id === id ? { ...z, tarifa } : z));
    saveZones(updated);
    if (getStoredAuthToken() && /^\d+$/.test(id)) {
      void updateZoneApi(id, { tarifa }).catch(() => {});
    }
  };

  const updateZoneDetails = (zone: DeliveryZone) => {
    const updated = deliveryZones.map((z) => (z.id === zone.id ? zone : z));
    saveZones(updated);
    if (getStoredAuthToken() && /^\d+$/.test(zone.id)) {
      void updateZoneApi(zone.id, {
        nombre: zone.nombre,
        tarifa: zone.tarifa,
        tiempoEstimado: zone.tiempoEstimado,
        pedidoMinimo: zone.pedidoMinimo,
        activa: zone.activa
      }).catch(() => {});
    }
  };

  const toggleZoneActive = (id: string) => {
    const target = deliveryZones.find((z) => z.id === id);
    const updated = deliveryZones.map((z) => (z.id === id ? { ...z, activa: !z.activa } : z));
    saveZones(updated);
    if (target && getStoredAuthToken() && /^\d+$/.test(id)) {
      void updateZoneApi(id, { activa: !target.activa }).catch(() => {});
    }
  };

  const addDeliveryZone = (newZone: Omit<DeliveryZone, "id">) => {
    const tempId = Date.now().toString();
    const created: DeliveryZone = { ...newZone, id: tempId };
    saveZones([...deliveryZones, created]);
    if (getStoredAuthToken()) {
      void createZoneApi(newZone)
        .then((remote) => {
          setDeliveryZones((prev) => {
            const next = prev.map((z) => (z.id === tempId ? remote : z));
            localStorage.setItem(STORE_ZONES_KEY, JSON.stringify(next));
            return next;
          });
        })
        .catch(() => {});
    }
  };

  const deleteDeliveryZone = (id: string) => {
    const updated = deliveryZones.filter((z) => z.id !== id);
    saveZones(updated);
    if (getStoredAuthToken() && /^\d+$/.test(id)) {
      void deleteZoneApi(id).catch(() => {});
    }
  };

  const resetDefaultZones = () => {
    saveZones(DEFAULT_ZONES);
    if (getStoredAuthToken()) {
      void resetZonesApi()
        .then((remoteZones) => {
          if (Array.isArray(remoteZones) && remoteZones.length > 0) {
            saveZones(remoteZones);
          }
        })
        .catch(() => {});
    }
  };

  const mergeCatalogWithLocalOverrides = (
    baseCats: Category[],
    baseProds: Product[]
  ) => {
    const customCats = readJsonStorage<Category[]>(STORE_CUSTOM_CATEGORIES_KEY, []);
    const mergedCats = [...baseCats];
    for (const c of customCats) {
      if (!mergedCats.some((existing) => existing.nombre.toLowerCase() === c.nombre.toLowerCase())) {
        mergedCats.push(c);
      }
    }

    const customProds = readJsonStorage<Product[]>(STORE_CUSTOM_PRODUCTS_KEY, []);
    const stockMap = readJsonStorage<Record<string, boolean>>(STORE_PRODUCTS_KEY, {});
    const priceMap = readJsonStorage<Record<string, string>>(STORE_PRICES_KEY, {});
    const deletedIds = new Set(readJsonStorage<string[]>(STORE_DELETED_PRODUCTS_KEY, []));

    const combined = [...baseProds, ...customProds]
      .filter((p) => !deletedIds.has(p.idProducto))
      .map((p) => ({
        ...p,
        disponible:
          stockMap[p.idProducto] !== undefined ? stockMap[p.idProducto] : p.disponible,
        precio: priceMap[p.idProducto] !== undefined ? priceMap[p.idProducto] : p.precio
      }));

    setCategories(mergedCats);
    setProducts(combined);
  };

  const refreshCatalog = async () => {
    setLoading(true);
    try {
      const [catsData, prodsData] = await Promise.all([
        getCategories(),
        getProducts()
      ]);

      if (Array.isArray(catsData) && Array.isArray(prodsData) && prodsData.length > 0) {
        mergeCatalogWithLocalOverrides(catsData, prodsData);
        setIsLiveApi(true);
      } else {
        throw new Error("Respuesta vacía");
      }
    } catch {
      mergeCatalogWithLocalOverrides(MOCK_CATEGORIES, MOCK_PRODUCTS);
      setIsLiveApi(false);
    } finally {
      setLoading(false);
    }

    try {
      const zonePayload = await getZonesAndSettingsApi();
      if (Array.isArray(zonePayload.zones) && zonePayload.zones.length > 0) {
        saveZones(zonePayload.zones);
      }
      if (typeof zonePayload.freeDeliveryThreshold === "number") {
        setFreeDeliveryThresholdState(zonePayload.freeDeliveryThreshold);
        localStorage.setItem(
          STORE_FREE_DELIVERY_KEY,
          zonePayload.freeDeliveryThreshold.toString()
        );
      }
      if (typeof zonePayload.isStoreOpen === "boolean") {
        setIsStoreOpen(zonePayload.isStoreOpen);
        localStorage.setItem(STORE_OPEN_KEY, JSON.stringify(zonePayload.isStoreOpen));
      }
      if (typeof zonePayload.closedReason === "string") {
        setClosedReasonState(zonePayload.closedReason);
        localStorage.setItem(STORE_REASON_KEY, zonePayload.closedReason);
      }
    } catch {
      // Mantener configuración local si /api/zones no está disponible
    }
  };

  useEffect(() => {
    refreshCatalog();
  }, []);

  const toggleStoreOpen = (forceState?: boolean) => {
    setIsStoreOpen((prev) => {
      const next = forceState !== undefined ? forceState : !prev;
      localStorage.setItem(STORE_OPEN_KEY, JSON.stringify(next));
      if (getStoredAuthToken()) {
        void updateStoreSettingsApi({ isStoreOpen: next }).catch(() => {});
      }
      return next;
    });
  };

  const setClosedReason = (reason: string) => {
    setClosedReasonState(reason);
    localStorage.setItem(STORE_REASON_KEY, reason);
    if (getStoredAuthToken()) {
      void updateStoreSettingsApi({ closedReason: reason }).catch(() => {});
    }
  };

  const saveStockMap = (updatedProducts: Product[]) => {
    const stockMap: Record<string, boolean> = {};
    updatedProducts.forEach((p) => {
      stockMap[p.idProducto] = p.disponible;
    });
    localStorage.setItem(STORE_PRODUCTS_KEY, JSON.stringify(stockMap));
  };

  const toggleProductAvailability = (idProducto: string) => {
    setProducts((prev) => {
      const updated = prev.map((p) =>
        p.idProducto === idProducto ? { ...p, disponible: !p.disponible } : p
      );
      saveStockMap(updated);
      return updated;
    });
  };

  const resetAllProductsAvailability = () => {
    setProducts((prev) => {
      const updated = prev.map((p) => ({ ...p, disponible: true }));
      saveStockMap(updated);
      return updated;
    });
  };

  const updateProductPrice = (idProducto: string, newPrice: string) => {
    const priceMap = readJsonStorage<Record<string, string>>(STORE_PRICES_KEY, {});
    priceMap[idProducto] = newPrice;
    localStorage.setItem(STORE_PRICES_KEY, JSON.stringify(priceMap));

    const customProds = readJsonStorage<Product[]>(STORE_CUSTOM_PRODUCTS_KEY, []);
    const customUpdated = customProds.map((p) =>
      p.idProducto === idProducto ? { ...p, precio: newPrice } : p
    );
    localStorage.setItem(STORE_CUSTOM_PRODUCTS_KEY, JSON.stringify(customUpdated));

    setProducts((prev) =>
      prev.map((p) => (p.idProducto === idProducto ? { ...p, precio: newPrice } : p))
    );

    if (isLiveApi && /^\d+$/.test(idProducto)) {
      updateProductApi(idProducto, { precio: newPrice }).catch(() => {
        // Fallback local ya persistido
      });
    }
  };

  const addProduct = async (input: CreateProductInput): Promise<Product> => {
    const cleanName = input.nombre.trim();
    const formattedPrice = Number(input.precio).toFixed(2);
    const nuevaCatNombre = input.nuevaCategoria?.trim();

    let resolvedCategoryId = input.idCategoria || categories[0]?.idCategoria || "1";
    let resolvedCategoryName =
      categories.find((c) => c.idCategoria === resolvedCategoryId)?.nombre || "Platos de fondo";

    if (nuevaCatNombre) {
      const existingCat = categories.find(
        (c) => c.nombre.toLowerCase() === nuevaCatNombre.toLowerCase()
      );
      if (existingCat) {
        resolvedCategoryId = existingCat.idCategoria;
        resolvedCategoryName = existingCat.nombre;
      } else {
        const newCat: Category = {
          idCategoria: `cat_${Date.now()}`,
          nombre: nuevaCatNombre
        };
        resolvedCategoryId = newCat.idCategoria;
        resolvedCategoryName = newCat.nombre;

        const customCats = readJsonStorage<Category[]>(STORE_CUSTOM_CATEGORIES_KEY, []);
        customCats.push(newCat);
        localStorage.setItem(STORE_CUSTOM_CATEGORIES_KEY, JSON.stringify(customCats));
        setCategories((prev) => [...prev, newCat]);
      }
    }

    if (isLiveApi) {
      try {
        const createdFromApi = await createProductApi({
          ...input,
          nombre: cleanName,
          precio: formattedPrice,
          idCategoria: nuevaCatNombre ? undefined : resolvedCategoryId,
          nuevaCategoria: nuevaCatNombre
        });
        await refreshCatalog();
        return createdFromApi;
      } catch {
        // Fallback a guardado local si API falla
      }
    }

    const newProduct: Product = {
      idProducto: `custom_${Date.now()}`,
      idCategoria: resolvedCategoryId,
      categoria: resolvedCategoryName,
      nombre: cleanName,
      precio: formattedPrice,
      disponible: input.disponible !== false,
      imagen: input.imagen?.trim() || undefined,
      descripcion: input.descripcion?.trim() || undefined
    };

    const customProds = readJsonStorage<Product[]>(STORE_CUSTOM_PRODUCTS_KEY, []);
    customProds.unshift(newProduct);
    localStorage.setItem(STORE_CUSTOM_PRODUCTS_KEY, JSON.stringify(customProds));

    setProducts((prev) => {
      const next = [newProduct, ...prev];
      saveStockMap(next);
      return next;
    });

    return newProduct;
  };

  const updateProductDetails = (
    idProducto: string,
    updates: Partial<
      Pick<
        Product,
        "nombre" | "precio" | "descripcion" | "imagen" | "disponible" | "idCategoria" | "categoria"
      >
    >
  ) => {
    const customProds = readJsonStorage<Product[]>(STORE_CUSTOM_PRODUCTS_KEY, []);
    const updatedCustom = customProds.map((p) =>
      p.idProducto === idProducto ? { ...p, ...updates } : p
    );
    localStorage.setItem(STORE_CUSTOM_PRODUCTS_KEY, JSON.stringify(updatedCustom));

    if (updates.precio !== undefined) {
      const priceMap = readJsonStorage<Record<string, string>>(STORE_PRICES_KEY, {});
      priceMap[idProducto] = updates.precio;
      localStorage.setItem(STORE_PRICES_KEY, JSON.stringify(priceMap));
    }

    setProducts((prev) => {
      const next = prev.map((p) =>
        p.idProducto === idProducto ? { ...p, ...updates } : p
      );
      saveStockMap(next);
      return next;
    });

    if (isLiveApi && /^\d+$/.test(idProducto)) {
      updateProductApi(idProducto, updates).catch(() => {
        // Fallback local ya persistido
      });
    }
  };

  const deleteProduct = (idProducto: string) => {
    const customProds = readJsonStorage<Product[]>(STORE_CUSTOM_PRODUCTS_KEY, []);
    const filteredCustom = customProds.filter((p) => p.idProducto !== idProducto);
    localStorage.setItem(STORE_CUSTOM_PRODUCTS_KEY, JSON.stringify(filteredCustom));

    if (!idProducto.startsWith("custom_")) {
      const deletedIds = readJsonStorage<string[]>(STORE_DELETED_PRODUCTS_KEY, []);
      if (!deletedIds.includes(idProducto)) {
        deletedIds.push(idProducto);
        localStorage.setItem(STORE_DELETED_PRODUCTS_KEY, JSON.stringify(deletedIds));
      }
    }

    setProducts((prev) => prev.filter((p) => p.idProducto !== idProducto));
  };

  const outOfStockCount = products.filter((p) => !p.disponible).length;

  return (
    <StoreContext.Provider
      value={{
        isStoreOpen,
        toggleStoreOpen,
        closedReason,
        setClosedReason,
        estimatedDeliveryTime,
        setEstimatedDeliveryTime,
        products,
        categories,
        loading,
        isLiveApi,
        toggleProductAvailability,
        resetAllProductsAvailability,
        updateProductPrice,
        addProduct,
        updateProductDetails,
        deleteProduct,
        refreshCatalog,
        outOfStockCount,
        deliveryZones,
        freeDeliveryThreshold,
        setFreeDeliveryThreshold,
        updateZoneTarifa,
        updateZoneDetails,
        toggleZoneActive,
        addDeliveryZone,
        deleteDeliveryZone,
        resetDefaultZones
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = (): StoreContextType => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error("useStore debe usarse dentro de un StoreProvider");
  }
  return context;
};
