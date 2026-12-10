import React, { createContext, useContext, useEffect, useState } from "react";
import type { Product, CreateProductInput } from "../services/product.service";
import type { Category } from "../services/category.service";
import {
  getProducts,
  createProduct as createProductApi,
  updateProduct as updateProductApi
} from "../services/product.service";
import { getCategories } from "../services/category.service";
import { useAuth } from "./AuthContext";
import {
  getDeliveryZonesApi,
  createDeliveryZoneApi,
  updateDeliveryZoneApi,
  deleteDeliveryZoneApi,
  getDeliveryConfigApi,
  updateDeliveryConfigApi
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
  toggleProductAvailability: (idProducto: string) => Promise<void>;
  resetAllProductsAvailability: () => Promise<void>;
  updateProductPrice: (idProducto: string, newPrice: string) => Promise<void>;
  addProduct: (input: CreateProductInput) => Promise<Product>;
  updateProductDetails: (
    idProducto: string,
    updates: Partial<Pick<Product, "nombre" | "precio" | "descripcion" | "imagen" | "disponible" | "idCategoria" | "categoria">>
  ) => Promise<void>;
  deleteProduct: (idProducto: string) => Promise<void>;
  refreshCatalog: () => Promise<void>;
  outOfStockCount: number;

  // Zonas de Cobertura y Tarifas de Delivery
  deliveryZones: DeliveryZone[];
  deliveryZonesLoading: boolean;
  freeDeliveryThreshold: number;
  setFreeDeliveryThreshold: (amount: number) => Promise<void>;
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
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isLiveApi, setIsLiveApi] = useState<boolean>(false);

  // 3. Zonas de cobertura: PostgreSQL es la fuente de verdad.
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [deliveryZonesLoading, setDeliveryZonesLoading] = useState(true);
  const [freeDeliveryThreshold, setFreeDeliveryThresholdState] = useState<number>(80.0);

  const setFreeDeliveryThreshold = async (amount: number) => {
    const saved = await updateDeliveryConfigApi(amount);
    setFreeDeliveryThresholdState(saved.umbralEnvioGratis);
  };

  const refreshDeliveryZones = async () => {
    setDeliveryZonesLoading(true);
    try {
      const zones = await getDeliveryZonesApi();
      setDeliveryZones(zones);
    } finally {
      setDeliveryZonesLoading(false);
    }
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
    // El catálogo del servidor es la única fuente de verdad.
    // No aplicar precios, stock ni productos locales obsoletos encima de PostgreSQL.
    setCategories(baseCats);
    setProducts(baseProds);
  };

  const loadCatalog = async (showLoading: boolean) => {
    if (showLoading) setLoading(true);
    try {
      const [catsData, prodsData] = await Promise.all([
        getCategories(),
        getProducts(undefined, Boolean(user && ["ADMINISTRADOR", "RECEPCION", "COCINA"].includes(user.rol)))
      ]);

      if (Array.isArray(catsData) && Array.isArray(prodsData)) {
        mergeCatalogWithLocalOverrides(catsData, prodsData);
        setIsLiveApi(true);
      } else {
        throw new Error("Respuesta vacía");
      }
    } catch (error) {
      console.error("No se pudo cargar el catálogo desde el servidor:", error);
      // No sustituir datos reales por un catálogo de demostración.
      setCategories([]);
      setProducts([]);
      setIsLiveApi(false);
    } finally {
      setLoading(false);
    }
  };

  const refreshCatalog = () => loadCatalog(true);

  useEffect(() => {
    void loadCatalog(false);
    void refreshDeliveryZones().catch((error) => {
      console.error("No se pudieron cargar las zonas de delivery:", error);
    });
    void getDeliveryConfigApi()
      .then((config) => setFreeDeliveryThresholdState(config.umbralEnvioGratis))
      .catch((error) => {
        console.error("No se pudo cargar la configuración de delivery:", error);
      });
  }, [user?.id, user?.rol]);

  // Mantener cobertura y tarifas sincronizadas entre el panel administrativo y el checkout.
  useEffect(() => {
    const refreshDeliverySettings = () => {
      if (document.visibilityState !== "visible") return;
      void getDeliveryZonesApi()
        .then(setDeliveryZones)
        .catch((error) => console.error("No se pudieron sincronizar las zonas de delivery:", error));
      void getDeliveryConfigApi()
        .then((config) => setFreeDeliveryThresholdState(config.umbralEnvioGratis))
        .catch((error) => console.error("No se pudo sincronizar la configuración de delivery:", error));
    };

    const interval = window.setInterval(refreshDeliverySettings, 30000);
    document.addEventListener("visibilitychange", refreshDeliverySettings);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshDeliverySettings);
    };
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

  const toggleProductAvailability = async (idProducto: string): Promise<void> => {
    const product = products.find((item) => item.idProducto === idProducto);
    if (!product || !/^\\d+$/.test(idProducto)) {
      throw new Error("El producto no está sincronizado con el catálogo del servidor");
    }
    const updated = await updateProductApi(idProducto, { disponible: !product.disponible });
    setProducts((prev) => prev.map((item) => item.idProducto === idProducto ? updated : item));
  };

  const resetAllProductsAvailability = async (): Promise<void> => {
    const unavailable = products.filter((item) => !item.disponible && /^\\d+$/.test(item.idProducto));
    const updated = await Promise.all(unavailable.map((item) =>
      updateProductApi(item.idProducto, { disponible: true })
    ));
    setProducts((prev) => prev.map((item) =>
      updated.find((saved) => saved.idProducto === item.idProducto) || item
    ));
  };

  const updateProductPrice = async (idProducto: string, newPrice: string): Promise<void> => {
    if (!/^\\d+$/.test(idProducto)) throw new Error("ID de producto inválido");
    const updated = await updateProductApi(idProducto, { precio: newPrice });
    setProducts((prev) => prev.map((item) => item.idProducto === idProducto ? updated : item));
  };

  const addProduct = async (input: CreateProductInput): Promise<Product> => {
    if (!isLiveApi) throw new Error("El catálogo no está conectado al servidor. No se puede guardar el plato.");
    const created = await createProductApi({
      ...input,
      nombre: input.nombre.trim(),
      precio: Number(input.precio).toFixed(2),
      nuevaCategoria: input.nuevaCategoria?.trim() || undefined
    });
    await refreshCatalog();
    return created;
  };

  const updateProductDetails = async (
    idProducto: string,
    updates: Partial<Pick<Product, "nombre" | "precio" | "descripcion" | "imagen" | "disponible" | "idCategoria" | "categoria">>
  ): Promise<void> => {
    if (!/^\\d+$/.test(idProducto)) throw new Error("ID de producto inválido");
    const updated = await updateProductApi(idProducto, updates);
    setProducts((prev) => prev.map((item) => item.idProducto === idProducto ? updated : item));
  };

  // Retirar un producto equivale a marcarlo no disponible; se conserva la fila
  // para no romper detalles de pedidos históricos ni claves foráneas.
  const deleteProduct = async (idProducto: string): Promise<void> => {
    if (!/^\\d+$/.test(idProducto)) throw new Error("ID de producto inválido");
    const updated = await updateProductApi(idProducto, { disponible: false });
    setProducts((prev) => prev.map((item) => item.idProducto === idProducto ? updated : item));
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
        deliveryZonesLoading,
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
