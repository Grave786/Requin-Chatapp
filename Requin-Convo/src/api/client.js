import axios from "axios";
import { API_URL, isApiConfigured } from "../config/env";
import { getToken } from "../storage/secureStore";

let unauthorizedHandler = null;
let inMemoryToken = null;
let isHandlingUnauthorized = false;

export function setInMemoryToken(token) {
  inMemoryToken = token ? String(token) : null;
}

export function resetUnauthorizedGuard() {
  isHandlingUnauthorized = false;
}

export function registerUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === "function" ? fn : null;
}

export function getFriendlyError(error) {
  if (!isApiConfigured) {
    return "App is not configured: API URL is missing. Set EXPO_PUBLIC_API_URL in .env and restart Expo.";
  }
  if (
    error?.code === "ECONNABORTED" ||
    String(error?.message || "").toLowerCase().includes("timeout")
  ) {
    return "Server is taking too long to respond. It may be waking up, please try again in a few seconds.";
  }
  if (!error?.response) {
    return "Unable to reach server. Check your internet connection or API URL.";
  }
  return (
    error?.response?.data?.msg ||
    error?.response?.data?.message ||
    "An error occurred. Please try again."
  );
}

const apiClient = axios.create({
  baseURL: API_URL,
  timeout: 30000,
});

apiClient.interceptors.request.use(
  async (config) => {
    try {
      const token = inMemoryToken || (await getToken());
      if (token) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
      }
      if (
        config.data &&
        typeof FormData !== "undefined" &&
        (config.data instanceof FormData || typeof config.data.append === "function")
      ) {
        config.headers = config.headers || {};
        if (typeof config.headers.delete === "function") {
          config.headers.delete("Content-Type");
        } else {
          delete config.headers["Content-Type"];
          delete config.headers["content-type"];
        }
        config.transformRequest = [(data) => data];
      }
    } catch {
      // ignore storage read errors
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = String(error?.config?.url || "");
    const isAuthEndpoint =
      url.includes("/api/auth/login") || url.includes("/api/auth/logoutRoute");
    if (status === 401 && !isAuthEndpoint && !isHandlingUnauthorized) {
      isHandlingUnauthorized = true;
      unauthorizedHandler?.();
    }
    return Promise.reject(error);
  }
);

export default apiClient;
