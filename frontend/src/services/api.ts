import axios from "axios";

export const AUTH_TOKEN_KEY = "four_seas_auth_token_v1";
export const HAS_REMOTE_API = Boolean(import.meta.env.VITE_API_URL?.trim());

export function getStoredAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function isBackendUnavailableError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  if (!error.response) return true;
  return error.response.status >= 502;
}

export function extractApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const serverMessage = (error.response?.data as { message?: string } | undefined)?.message;
    if (serverMessage && typeof serverMessage === "string") {
      return serverMessage;
    }
  }
  return fallback;
}

export function describeApiError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (error.response) {
      const serverMsg = (error.response.data as { message?: string } | undefined)?.message;
      const url = error.config?.url || "";
      if (error.response.status === 404) {
        return `El servidor backend respondió HTTP 404 en ${url}. Verifica que el backend esté redesplegado con el último commit.`;
      }
      return serverMsg
        ? `Error del servidor (HTTP ${error.response.status}): ${serverMsg}`
        : `Error del servidor (HTTP ${error.response.status}) en ${url}.`;
    }
    return `No se pudo conectar con el backend (${error.message || "Error de red / CORS"}).`;
  }
  return "No se pudo establecer conexión con el backend.";
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json"
  }
});

api.interceptors.request.use((config) => {
  const token = getStoredAuthToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
