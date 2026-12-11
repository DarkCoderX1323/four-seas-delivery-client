import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  HAS_REMOTE_API,
  describeApiError,
  extractApiErrorMessage,
  getStoredAuthToken,
  isBackendUnavailableError,
  setStoredAuthToken
} from "../services/api";
import {
  getClientsAnalyticsApi,
  loginAccountApi,
  mapBackendProfileToAuthUser,
  pingSessionApi,
  registerClientApi,
  updateMyProfileApi
} from "../services/auth.service";

export type UserRole = "CLIENTE" | "ADMINISTRADOR" | "RECEPCION" | "COCINA" | "MOTORIZADO";
export type AuthProviderKind = "LOCAL" | "GMAIL";

export interface AuthUser {
  id: string;
  nombreUsuario: string;
  nombreCompleto: string;
  email?: string;
  authProvider?: AuthProviderKind;
  telefono?: string;
  direccion?: string;
  distrito?: string;
  puntosAcumulados?: number;
  codigoReferido?: string;
  rol: UserRole;
  createdAt?: string;
  lastLoginAt?: string;
  lastSeenAt?: string;
}

export interface ActiveSessionInfo {
  sessionId: string;
  userId: string;
  nombreUsuario: string;
  nombreCompleto: string;
  rol: UserRole;
  lastPing: number;
}

export interface AuthToast {
  type: "login" | "register";
  message: string;
}

export interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLiveAuthApi: boolean;
  authApiNotice: string | null;
  registeredClients: AuthUser[];
  activeSessions: ActiveSessionInfo[];
  refreshTraceability: () => void;
  login: (usuarioOCorreo: string, pass: string) => Promise<{ success: boolean; message?: string }>;
  register: (data: {
    nombreCompleto: string;
    nombreUsuario?: string;
    email: string;
    password: string;
    telefono?: string;
    direccion?: string;
    distrito?: string;
    authProvider?: AuthProviderKind;
    codigoReferido?: string;
  }) => Promise<{ success: boolean; message?: string }>;
  updateProfile: (data: {
    nombreCompleto: string;
    email?: string;
    telefono?: string;
    direccion?: string;
    distrito?: string;
  }) => Promise<{ success: boolean; message?: string }>;
  adjustUserPointsLocal: (deltaPoints: number) => void;
  logout: () => void;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  completeAuthModalFlow: () => void;
  authModalTab: "login" | "register";
  setAuthModalTab: (tab: "login" | "register") => void;
  authModalReason: string | null;
  setAuthModalReason: (reason: string | null) => void;
  authToast: AuthToast | null;
  clearAuthToast: () => void;
  requireAuth: (reason: string, onSuccess: () => void) => boolean;
  currentAddress: string;
  setCurrentAddress: (address: string) => void;
}

const AUTH_STORAGE_KEY = "four_seas_auth_user_v2";
const ADDRESS_STORAGE_KEY = "four_seas_address_v2";
const CLIENT_ACCOUNTS_KEY = "four_seas_client_accounts_v1";
const ACTIVE_SESSIONS_KEY = "four_seas_active_sessions_v1";
const SESSION_TTL_MS = 45000;

interface StoredClientAccount extends AuthUser {
  password?: string;
}

async function withColdStartRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      return await fn();
    }
    throw err;
  }
}

function getTabSessionId(): string {
  try {
    const existing = sessionStorage.getItem("four_seas_tab_session_id");
    if (existing) return existing;
    const next = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem("four_seas_tab_session_id", next);
    return next;
  } catch {
    return `tab_${Date.now()}`;
  }
}

function loadActiveSessions(): ActiveSessionInfo[] {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ActiveSessionInfo[];
    const now = Date.now();
    return Array.isArray(parsed)
      ? parsed.filter((s) => now - s.lastPing <= SESSION_TTL_MS)
      : [];
  } catch {
    return [];
  }
}

function writeActiveSessions(sessions: ActiveSessionInfo[]) {
  try {
    localStorage.setItem(ACTIVE_SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    // Ignore storage errors
  }
}

function loadClientAccounts(): Record<string, StoredClientAccount> {
  try {
    const saved = localStorage.getItem(CLIENT_ACCOUNTS_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
}

function readRegisteredClientsList(): AuthUser[] {
  const accounts = loadClientAccounts();
  return Object.values(accounts).map(({ password: _pwd, ...safe }) => safe);
}

function findClientAccountByIdentifier(identifier: string): StoredClientAccount | undefined {
  const clean = identifier.trim().toLowerCase();
  if (!clean) return undefined;
  const accounts = loadClientAccounts();
  if (accounts[clean]) return accounts[clean];
  return Object.values(accounts).find(
    (acc) =>
      acc.nombreUsuario.toLowerCase() === clean ||
      (acc.email && acc.email.toLowerCase() === clean)
  );
}

function saveClientAccount(account: StoredClientAccount) {
  if (account.rol !== "CLIENTE") return;
  try {
    const accounts = loadClientAccounts();
    const key = account.nombreUsuario.trim().toLowerCase();
    const previous = accounts[key];
    accounts[key] = {
      ...previous,
      ...account,
      createdAt: account.createdAt || previous?.createdAt || new Date().toISOString(),
      password: account.password ?? previous?.password
    };
    localStorage.setItem(CLIENT_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage errors
  }
}

function buildStableClientId(username: string): string {
  const normalized = username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_");
  return `cli_${normalized || "cliente"}`;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [currentAddress, setCurrentAddress] = useState<string>(() => {
    try {
      return localStorage.getItem(ADDRESS_STORAGE_KEY) || "Av. Conquistadores 450, San Isidro";
    } catch {
      return "San Isidro, Lima";
    }
  });

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<"login" | "register">("login");
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);
  const [authToast, setAuthToast] = useState<AuthToast | null>(null);
  const [pendingSuccessCallback, setPendingSuccessCallback] = useState<(() => void) | null>(null);
  const [isLiveAuthApi, setIsLiveAuthApi] = useState<boolean>(false);
  const [authApiNotice, setAuthApiNotice] = useState<string | null>(null);
  const [registeredClients, setRegisteredClients] = useState<AuthUser[]>(() =>
    readRegisteredClientsList()
  );
  const [activeSessions, setActiveSessions] = useState<ActiveSessionInfo[]>(() =>
    loadActiveSessions()
  );

  const syncRemoteTraceability = useCallback(async () => {
    const token = getStoredAuthToken();
    if (!user || user.rol !== "ADMINISTRADOR") {
      setRegisteredClients(readRegisteredClientsList());
      setActiveSessions(loadActiveSessions());
      return;
    }

    if (!token) {
      setIsLiveAuthApi(false);
      setAuthApiNotice(
        "Sesión iniciada en modo local sin token JWT de servidor. Cierra sesión e inicia sesión como Administrador contra PostgreSQL."
      );
      setRegisteredClients(readRegisteredClientsList());
      setActiveSessions(loadActiveSessions());
      return;
    }

    try {
      const records = await getClientsAnalyticsApi();
      const mappedClients: AuthUser[] = records.map((r) => ({
        id: String(r.idUsuario),
        nombreUsuario: r.nombreUsuario,
        nombreCompleto: r.nombreCompleto,
        email: r.email || undefined,
        telefono: r.telefono || undefined,
        distrito: r.distrito || undefined,
        puntosAcumulados: r.puntosAcumulados ?? 0,
        codigoReferido: r.codigoReferido || undefined,
        rol: "CLIENTE",
        createdAt: r.fechaRegistro,
        lastLoginAt: r.ultimoAcceso || undefined,
        lastSeenAt: r.ultimaActividad || undefined
      }));

      const remoteOnline: ActiveSessionInfo[] = records
        .filter((r) => r.isOnline)
        .map((r) => ({
          sessionId: `db_user_${r.idUsuario}`,
          userId: String(r.idUsuario),
          nombreUsuario: r.nombreUsuario,
          nombreCompleto: r.nombreCompleto,
          rol: "CLIENTE",
          lastPing: r.ultimaActividad ? new Date(r.ultimaActividad).getTime() : Date.now()
        }));

      const localSessions = loadActiveSessions();
      const remoteIds = new Set(remoteOnline.map((s) => s.userId));
      const mergedSessions = [
        ...remoteOnline,
        ...localSessions.filter((s) => s.rol !== "CLIENTE" || !remoteIds.has(s.userId))
      ];

      setIsLiveAuthApi(true);
      setAuthApiNotice(null);
      setRegisteredClients(mappedClients);
      setActiveSessions(mergedSessions);
    } catch (error) {
      setIsLiveAuthApi(false);
      setAuthApiNotice(describeApiError(error));
      setRegisteredClients(readRegisteredClientsList());
      setActiveSessions(loadActiveSessions());
    }
  }, [user]);

  const refreshTraceability = useCallback(() => {
    void syncRemoteTraceability();
  }, [syncRemoteTraceability]);

  // Heartbeat de sesión activa (local + backend PostgreSQL)
  useEffect(() => {
    const tabSessionId = getTabSessionId();

    const syncPresence = async () => {
      const currentSessions = loadActiveSessions().filter(
        (s) => s.sessionId !== tabSessionId
      );
      if (user) {
        currentSessions.push({
          sessionId: tabSessionId,
          userId: user.id,
          nombreUsuario: user.nombreUsuario,
          nombreCompleto: user.nombreCompleto,
          rol: user.rol,
          lastPing: Date.now()
        });
      }
      writeActiveSessions(currentSessions);

      const token = getStoredAuthToken();
      if (user && token) {
        try {
          await pingSessionApi();
        } catch {
          // Ignorar error de red en heartbeat
        }
      }

      if (user?.rol === "ADMINISTRADOR") {
        await syncRemoteTraceability();
      } else {
        setActiveSessions(currentSessions);
        setRegisteredClients(readRegisteredClientsList());
      }
    };

    void syncPresence();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncPresence();
      }
    }, 25000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void syncPresence();
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === ACTIVE_SESSIONS_KEY || e.key === CLIENT_ACCOUNTS_KEY) {
        setActiveSessions(loadActiveSessions());
        setRegisteredClients(readRegisteredClientsList());
      }
    };

    const handleBeforeUnload = () => {
      const remaining = loadActiveSessions().filter((s) => s.sessionId !== tabSessionId);
      writeActiveSessions(remaining);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [user, syncRemoteTraceability]);

  useEffect(() => {
    if (!authToast) return;
    const timer = setTimeout(() => setAuthToast(null), 5000);
    return () => clearTimeout(timer);
  }, [authToast]);

  const clearAuthToast = () => setAuthToast(null);

  const completeAuthModalFlow = () => {
    setIsAuthModalOpen(false);
    setAuthModalReason(null);
    if (pendingSuccessCallback) {
      pendingSuccessCallback();
      setPendingSuccessCallback(null);
    }
  };

  useEffect(() => {
    try {
      if (user) {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [user]);

  useEffect(() => {
    try {
      localStorage.setItem(ADDRESS_STORAGE_KEY, currentAddress);
    } catch {
      // Ignore storage errors
    }
  }, [currentAddress]);

  const requireAuth = (reason: string, onSuccess: () => void): boolean => {
    if (user) {
      onSuccess();
      return true;
    }
    setAuthModalReason(reason);
    setPendingSuccessCallback(() => onSuccess);
    setAuthModalTab("login");
    setIsAuthModalOpen(true);
    return false;
  };

  const login = async (
    usuarioOCorreo: string,
    pass: string
  ): Promise<{ success: boolean; message?: string }> => {
    const cleanId = usuarioOCorreo.trim().toLowerCase();

    if (!cleanId || !pass) {
      return { success: false, message: "Por favor ingresa tu usuario o correo y tu contraseña." };
    }

    // 1. Intentar autenticación real contra el backend PostgreSQL
    try {
      const response = await withColdStartRetry(() =>
        loginAccountApi({
          nombreUsuario: cleanId,
          password: pass
        })
      );
      setStoredAuthToken(response.token);
      setIsLiveAuthApi(true);
      setAuthApiNotice(null);

      const nowIso = new Date().toISOString();
      const mapped = {
        ...mapBackendProfileToAuthUser(response.user),
        lastLoginAt: nowIso,
        lastSeenAt: nowIso
      };
      setUser(mapped);
      if (mapped.rol === "CLIENTE") {
        saveClientAccount(mapped);
        if (mapped.direccion) {
          setCurrentAddress(mapped.direccion);
        }
      }
      const msg =
        response.message ||
        `✅ ¡Inicio de sesión exitoso! Bienvenido(a), ${mapped.nombreCompleto}.`;
      setAuthToast({ type: "login", message: msg });
      return { success: true, message: msg };
    } catch (error) {
      if (HAS_REMOTE_API || !isBackendUnavailableError(error)) {
        return {
          success: false,
          message:
            !isBackendUnavailableError(error)
              ? extractApiErrorMessage(
                  error,
                  describeApiError(error)
                )
              : describeApiError(error)
        };
      }
    }

    // 2. Respaldo local únicamente en entorno local sin VITE_API_URL y backend apagado
    setStoredAuthToken(null);
    setIsLiveAuthApi(false);
    let authenticatedUser: AuthUser;

    if (cleanId === "admin" || cleanId === "admin@fourseas.pe") {
      authenticatedUser = {
        id: "1",
        nombreUsuario: "admin",
        nombreCompleto: "Administrador General",
        email: "admin@fourseas.pe",
        rol: "ADMINISTRADOR",
        telefono: "987654321",
        direccion: "Local Principal Four Seas",
        distrito: "San Isidro"
      };
    } else if (cleanId === "recepcion" || cleanId === "recepcion@fourseas.pe") {
      authenticatedUser = {
        id: "2",
        nombreUsuario: "recepcion",
        nombreCompleto: "Mariana Wong",
        email: "recepcion@fourseas.pe",
        rol: "RECEPCION",
        telefono: "987111222",
        direccion: "Local Four Seas",
        distrito: "San Isidro"
      };
    } else if (cleanId === "cocina" || cleanId === "cocina@fourseas.pe") {
      authenticatedUser = {
        id: "3",
        nombreUsuario: "cocina",
        nombreCompleto: "Chef Kenji Lau",
        email: "cocina@fourseas.pe",
        rol: "COCINA",
        telefono: "987333444",
        direccion: "Estación Central de Wok",
        distrito: "San Isidro"
      };
    } else if (cleanId === "motorizado" || cleanId === "motorizado@fourseas.pe") {
      authenticatedUser = {
        id: "4",
        nombreUsuario: "motorizado",
        nombreCompleto: "Pedro Quispe",
        email: "motorizado@fourseas.pe",
        rol: "MOTORIZADO",
        telefono: "987555666",
        direccion: "Flota de Reparto",
        distrito: "San Isidro"
      };
    } else {
      const existingClient = findClientAccountByIdentifier(cleanId);
      if (existingClient) {
        if (existingClient.password && existingClient.password !== pass) {
          return {
            success: false,
            message: "Contraseña incorrecta. Verifica tus credenciales e inténtalo nuevamente."
          };
        }
        const nowIso = new Date().toISOString();
        const { password: _pwd, ...safeProfile } = existingClient;
        const fallbackRefCode = `FS-${safeProfile.nombreUsuario.replace(/[^a-z0-9]/gi, "").slice(0, 4).toUpperCase() || "CLI"}`;
        authenticatedUser = {
          ...safeProfile,
          puntosAcumulados:
            safeProfile.puntosAcumulados ?? (cleanId === "cliente_frecuente" ? 5 : 0),
          codigoReferido: safeProfile.codigoReferido || fallbackRefCode,
          lastLoginAt: nowIso,
          lastSeenAt: nowIso
        };
        saveClientAccount(authenticatedUser);
      } else if (cleanId === "cliente_frecuente") {
        const nowIso = new Date().toISOString();
        authenticatedUser = {
          id: buildStableClientId("cliente_frecuente"),
          nombreUsuario: "cliente_frecuente",
          nombreCompleto: "Cliente_frecuente",
          email: "cliente_frecuente@gmail.com",
          authProvider: "LOCAL",
          rol: "CLIENTE",
          telefono: "999888777",
          direccion: currentAddress,
          distrito: "San Isidro",
          puntosAcumulados: 5,
          codigoReferido: "FS-CLI-FRE",
          createdAt: nowIso,
          lastLoginAt: nowIso,
          lastSeenAt: nowIso
        };
        saveClientAccount({ ...authenticatedUser, password: pass });
      } else {
        return {
          success: false,
          message:
            "No encontramos una cuenta registrada con ese usuario o correo. Crea tu cuenta primero en la pestaña 'Crear cuenta'."
        };
      }
    }

    setUser(authenticatedUser);
    if (authenticatedUser.rol === "CLIENTE" && authenticatedUser.direccion) {
      setCurrentAddress(authenticatedUser.direccion);
    }

    const msg = `✅ ¡Inicio de sesión exitoso! Bienvenido(a), ${authenticatedUser.nombreCompleto}.`;
    setAuthToast({ type: "login", message: msg });
    return { success: true, message: msg };
  };

  const register = async (data: {
    nombreCompleto: string;
    nombreUsuario?: string;
    email: string;
    password: string;
    telefono?: string;
    direccion?: string;
    distrito?: string;
    authProvider?: AuthProviderKind;
    codigoReferido?: string;
  }): Promise<{ success: boolean; message?: string }> => {
    const cleanName = data.nombreCompleto.trim();
    const cleanEmail = data.email.trim().toLowerCase();
    const provider: AuthProviderKind =
      data.authProvider || (cleanEmail.endsWith("@gmail.com") ? "GMAIL" : "LOCAL");
    const derivedUsername =
      data.nombreUsuario?.trim() ||
      cleanEmail.split("@")[0]?.replace(/[^a-z0-9_-]/gi, "_") ||
      "";
    const cleanUsername = derivedUsername.toLowerCase();

    if (!cleanName || !cleanUsername || !cleanEmail || !data.password) {
      return { success: false, message: "Todos los campos obligatorios deben llenarse." };
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, message: "Ingresa un correo electrónico válido." };
    }

    if (data.password.length < 6) {
      return { success: false, message: "La contraseña debe tener al menos 6 caracteres." };
    }

    // 1. Registrar en PostgreSQL mediante /api/auth/register
    try {
      const response = await withColdStartRetry(() =>
        registerClientApi({
          nombreCompleto: cleanName,
          nombreUsuario: cleanUsername,
          email: cleanEmail,
          authProvider: provider,
          password: data.password,
          telefono: data.telefono?.trim() || "987654321",
          direccion: data.direccion?.trim() || currentAddress,
          distrito: data.distrito || "San Isidro",
          codigoReferido: data.codigoReferido?.trim() || undefined
        })
      );

      setStoredAuthToken(response.token);
      setIsLiveAuthApi(true);
      setAuthApiNotice(null);

      const nowIso = new Date().toISOString();
      const createdUser: AuthUser = {
        ...mapBackendProfileToAuthUser(response.user),
        createdAt: nowIso,
        lastLoginAt: nowIso,
        lastSeenAt: nowIso
      };

      saveClientAccount(createdUser);
      setRegisteredClients(readRegisteredClientsList());

      if (createdUser.direccion) {
        setCurrentAddress(createdUser.direccion);
      }

      setUser(createdUser);
      const msg =
        response.message ||
        `✅ ¡Registro con éxito! Bienvenido(a), ${createdUser.nombreCompleto} (${cleanEmail}).`;
      setAuthToast({ type: "register", message: msg });
      return { success: true, message: msg };
    } catch (error) {
      if (HAS_REMOTE_API || !isBackendUnavailableError(error)) {
        return {
          success: false,
          message: !isBackendUnavailableError(error)
            ? extractApiErrorMessage(error, describeApiError(error))
            : describeApiError(error)
        };
      }
    }

    // 2. Respaldo local únicamente en entorno local sin VITE_API_URL y backend apagado
    const existingByUser = findClientAccountByIdentifier(cleanUsername);
    const existingByEmail = findClientAccountByIdentifier(cleanEmail);
    if (existingByUser || existingByEmail) {
      return {
        success: false,
        message: "Ese nombre de usuario o correo ya está registrado. Inicia sesión con tus credenciales."
      };
    }

    const nowIso = new Date().toISOString();
    const newUser: AuthUser = {
      id: buildStableClientId(cleanUsername),
      nombreUsuario: cleanUsername,
      nombreCompleto: cleanName,
      email: cleanEmail,
      authProvider: provider,
      telefono: data.telefono?.trim() || "987654321",
      direccion: data.direccion?.trim() || currentAddress,
      distrito: data.distrito || "San Isidro",
      puntosAcumulados: data.codigoReferido?.trim() ? 5 : 0,
      codigoReferido: `FS-${cleanUsername.replace(/[^a-z0-9]/gi, "").slice(0, 4).toUpperCase() || "USR"}`,
      rol: "CLIENTE",
      createdAt: nowIso,
      lastLoginAt: nowIso,
      lastSeenAt: nowIso
    };

    setStoredAuthToken(null);
    setIsLiveAuthApi(false);
    saveClientAccount({ ...newUser, password: data.password });
    setRegisteredClients(readRegisteredClientsList());

    if (newUser.direccion) {
      setCurrentAddress(newUser.direccion);
    }

    setUser(newUser);

    const msg = `✅ ¡Registro con éxito! Bienvenido(a), ${newUser.nombreCompleto} (${cleanEmail}).`;
    setAuthToast({ type: "register", message: msg });
    return { success: true, message: msg };
  };

  const updateProfile = async (data: {
    nombreCompleto: string;
    email?: string;
    telefono?: string;
    direccion?: string;
    distrito?: string;
  }): Promise<{ success: boolean; message?: string }> => {
    if (!user) {
      return { success: false, message: "Debes iniciar sesión primero." };
    }
    if (!data.nombreCompleto.trim()) {
      return { success: false, message: "El nombre completo es obligatorio." };
    }

    const cleanEmail = data.email?.trim().toLowerCase();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, message: "El correo electrónico ingresado no es válido." };
    }

    const token = getStoredAuthToken();
    if (token) {
      try {
        const updatedRemote = await updateMyProfileApi({
          nombreCompleto: data.nombreCompleto.trim(),
          email: cleanEmail,
          telefono: data.telefono?.trim(),
          direccion: data.direccion?.trim(),
          distrito: data.distrito?.trim()
        });
        const merged: AuthUser = {
          ...user,
          ...updatedRemote
        };
        saveClientAccount(merged);
        if (merged.direccion) {
          setCurrentAddress(merged.direccion);
        }
        setUser(merged);
        return { success: true };
      } catch (error) {
        if (HAS_REMOTE_API || !isBackendUnavailableError(error)) {
          return {
            success: false,
            message: extractApiErrorMessage(error, describeApiError(error))
          };
        }
      }
    }

    const updatedUser: AuthUser = {
      ...user,
      nombreCompleto: data.nombreCompleto.trim(),
      email: cleanEmail !== undefined ? cleanEmail || undefined : user.email,
      telefono: data.telefono?.trim() || undefined,
      direccion: data.direccion?.trim() || undefined,
      distrito: data.distrito?.trim() || user.distrito
    };

    saveClientAccount(updatedUser);
    setRegisteredClients(readRegisteredClientsList());

    if (updatedUser.direccion) {
      setCurrentAddress(updatedUser.direccion);
    }

    setUser(updatedUser);
    return { success: true };
  };

  const adjustUserPointsLocal = useCallback((deltaPoints: number) => {
    setUser((prev) => {
      if (!prev) return prev;
      const nextPts = Math.max(0, (prev.puntosAcumulados ?? 0) + Math.trunc(deltaPoints));
      const updated = { ...prev, puntosAcumulados: nextPts };
      saveClientAccount(updated);
      setRegisteredClients(readRegisteredClientsList());
      return updated;
    });
  }, []);

  const logout = () => {
    setStoredAuthToken(null);
    setIsLiveAuthApi(false);
    setAuthApiNotice(null);
    setUser(null);
    setPendingSuccessCallback(null);
    setAuthModalReason(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLiveAuthApi,
        authApiNotice,
        registeredClients,
        activeSessions,
        refreshTraceability,
        login,
        register,
        updateProfile,
        adjustUserPointsLocal,
        logout,
        isAuthModalOpen,
        setIsAuthModalOpen,
        completeAuthModalFlow,
        authModalTab,
        setAuthModalTab,
        authModalReason,
        setAuthModalReason,
        authToast,
        clearAuthToast,
        requireAuth,
        currentAddress,
        setCurrentAddress
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth debe ser usado dentro de un AuthProvider");
  }
  return context;
};
