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
import {
  getDeliveryZonesApi,
  createDeliveryZoneApi,
  updateDeliveryZoneApi,
  deleteDeliveryZoneApi
} from "../services/delivery-zone.service";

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
  refreshDeliveryZones: () => Promise<void>;
  updateZoneTarifa: (id: string, tarifa: number) => Promise<void>;
  updateZoneDetails: (zone: DeliveryZone) => Promise<void>;
  toggleZoneActive: (id: string) => Promise<void>;
  addDeliveryZone: (newZone: Omit<DeliveryZone, "id">) => Promise<void>;
  deleteDeliveryZone: (id: string) => Promise<void>;
  resetDefaultZones: () => Promise<void>;
}

const STORE_OPEN_KEY = "four_seas_store_open_status_v1";
const STORE_REASON_KEY = "four_seas_store_closed_reason_v1";
const STORE_PRODUCTS_KEY = "four_seas_products_stock_v1";
const STORE_PRICES_KEY = "four_seas_products_prices_v1";
const STORE_CUSTOM_PRODUCTS_KEY = "four_seas_custom_products_v1";
const STORE_CUSTOM_CATEGORIES_KEY = "four_seas_custom_categories_v1";
const STORE_DELETED_PRODUCTS_KEY = "four_seas_deleted_products_v1";
const STORE_FREE_DELIVERY_KEY = "four_seas_free_delivery_v1";

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
}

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

  // 3. Zonas de cobertura: PostgreSQL es la fuente de verdad.
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [freeDeliveryThreshold, setFreeDeliveryThresholdState] = useState<number>(() => {
    const saved = localStorage.getItem(STORE_FREE_DELIVERY_KEY);
    return saved !== null ? parseFloat(saved) : 80.0;
  });

  const setFreeDeliveryThreshold = (amount: number) => {
    setFreeDeliveryThresholdState(amount);
    localStorage.setItem(STORE_FREE_DELIVERY_KEY, amount.toString());
  };

  const refreshDeliveryZones = async () => {
    const zones = await getDeliveryZonesApi();
    setDeliveryZones(zones);
  };

  const updateZoneTarifa = async (id: string, tarifa: number) => {
    const updated = await updateDeliveryZoneApi(id, { tarifa });
    setDeliveryZones((prev) => prev.map((zone) => zone.id === id ? updated : zone));
  };

  const updateZoneDetails = async (zone: DeliveryZone) => {
    const updated = await updateDeliveryZoneApi(zone.id, zone);
    setDeliveryZones((prev) => prev.map((item) => item.id === zone.id ? updated : item));
  };

  const toggleZoneActive = async (id: string) => {
    const current = deliveryZones.find((zone) => zone.id === id);
    if (!current) throw new Error("Zona no encontrada");
    const updated = await updateDeliveryZoneApi(id, { activa: !current.activa });
    setDeliveryZones((prev) => prev.map((zone) => zone.id === id ? updated : zone));
  };

  const addDeliveryZone = async (newZone: Omit<DeliveryZone, "id">) => {
    const created = await createDeliveryZoneApi(newZone);
    setDeliveryZones((prev) => [...prev, created]);
  };

  const deleteDeliveryZone = async (id: string) => {
    await deleteDeliveryZoneApi(id);
    setDeliveryZones((prev) => prev.filter((zone) => zone.id !== id));
  };

  // La opción antigua "restaurar predeterminadas" ya no inserta datos demo.
  // Solo vuelve a consultar la configuración real guardada en PostgreSQL.
  const resetDefaultZones = refreshDeliveryZones;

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
  };

  useEffect(() => {
    void refreshCatalog();
    void refreshDeliveryZones().catch((error) => {
      console.error("No se pudieron cargar las zonas de delivery:", error);
    });
  }, []);

  const toggleStoreOpen = (forceState?: boolean) => {
    setIsStoreOpen((prev) => {
      const next = forceState !== undefined ? forceState : !prev;
      localStorage.setItem(STORE_OPEN_KEY, JSON.stringify(next));
      return next;
    });
  };

  const setClosedReason = (reason: string) => {
    setClosedReasonState(reason);
    localStorage.setItem(STORE_REASON_KEY, reason);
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
        refreshDeliveryZones,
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
