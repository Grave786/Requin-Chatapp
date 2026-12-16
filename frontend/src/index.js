import React from "react";
import ReactDOM from "react-dom/client";
import axios from "axios";
import { host } from "./utilis/APIRoutes";
import { getStoredToken, clearAuthSession } from "./utilis/authStorage";
import { initTheme } from "./utilis/theme";
import "./index.css";
import App from "./App";

axios.defaults.timeout = 20000;

axios.interceptors.request.use(
  (config) => {
    try {
      const token = getStoredToken();
      if (token && config.url && config.url.startsWith(host)) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (e) {
      // Ignore storage access errors
    }
    return config;
  },
  (error) => Promise.reject(error)
);

axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response?.status === 401 &&
      !error.config?.url?.includes("/api/auth/login")
    ) {
      clearAuthSession();
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

initTheme();

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
