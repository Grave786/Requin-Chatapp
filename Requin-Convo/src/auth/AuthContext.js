import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import apiClient, {
  getFriendlyError,
  registerUnauthorizedHandler,
  resetUnauthorizedGuard,
  setInMemoryToken,
} from "../api/client";
import { useAlert } from "../components/AppAlert";
import { clearCache } from "../utils/cache";
import { clearMessageCache } from "../utils/messageCache";
import {
  clearAllForUser as clearPersistentUserCache,
  clearEverything as clearAllPersistentCache,
  hydrate as hydratePersistentCache,
} from "../utils/persistentCache";
import {
  deleteRememberedLogin,
  deleteStoredUserId,
  deleteStoredUserProfile,
  deleteToken,
  getRememberPref,
  getStoredUserId,
  getStoredUserProfile,
  getToken,
  setRememberedLogin,
  setRememberPref,
  setStoredUserId,
  setStoredUserProfile,
  setToken as persistToken,
} from "../storage/secureStore";
import {
  createSocket,
  disconnectSocket,
  ensureSocketConnected,
} from "../socket/socket";
import { PUSH_ENABLED } from "../config/features";
import { clearRegistrationState, unregisterDevice } from "../notifications/pushClient";
import { clearAllMessageNotifications } from "../notifications/messageNotifications";

const AuthContext = createContext({
  user: null,
  token: null,
  loading: true,
  isSuperAdmin: false,
  login: async () => {},
  logout: async () => {},
  updateUser: () => {},
});

function computeIsSuperAdmin(user) {
  if (!user || typeof user !== "object") return false;
  return (
    user.globalRole === "super_admin" ||
    user.appRole === "super_admin"
  );
}

function normalizeUser(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = raw._id ? String(raw._id) : raw.id ? String(raw.id) : "";
  return {
    ...raw,
    _id: id,
    id,
    orgId: raw.orgId ? String(raw.orgId) : "",
    employeeId: raw.employeeId ? String(raw.employeeId) : "",
  };
}

export function AuthProvider({ children }) {
  const { showAlert } = useAlert();
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  const retryTimerRef = useRef(null);
  const sessionExpiredShownRef = useRef(false);

  const clearSession = useCallback(async ({ preserveRemembered = true } = {}) => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    disconnectSocket();
    clearCache();
    clearMessageCache();
    await clearPersistentUserCache().catch(() => {});
    await clearAllMessageNotifications().catch(() => {});
    setInMemoryToken(null);
    await Promise.all([
      deleteToken(),
      deleteStoredUserId(),
      deleteStoredUserProfile(),
      ...(preserveRemembered ? [] : [deleteRememberedLogin()]),
    ]);
    setToken(null);
    setUser(null);
  }, []);

  const handleUnauthorized = useCallback(async () => {
    await clearSession({ preserveRemembered: true });
    if (!sessionExpiredShownRef.current) {
      sessionExpiredShownRef.current = true;
      showAlert({
        type: "danger",
        title: "Session expired",
        message: "Session expired, please log in again",
      });
    }
  }, [clearSession, showAlert]);

  const logout = useCallback(async () => {
    const uid = user?._id;
    const rememberPref = await getRememberPref();
    try {
      if (PUSH_ENABLED) {
        await unregisterDevice(uid).catch(() => {});
      } else {
        await clearRegistrationState(uid).catch(() => {});
      }
      if (uid) {
        await apiClient.get(`/api/auth/logoutRoute/${uid}`).catch(() => {});
      }
    } finally {
      await clearSession({ preserveRemembered: rememberPref });
    }
  }, [user?._id, clearSession]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      handleUnauthorized();
    });
    return () => registerUnauthorizedHandler(null);
  }, [handleUnauthorized]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && token && user?.username) {
        ensureSocketConnected(token, user.username);
      }
    });
    return () => sub?.remove?.();
  }, [token, user?.username]);

  const validateSessionInBackground = useCallback(
    async (userId, activeToken, attempt = 0, isCancelled = () => false) => {
      if (isCancelled() || !userId || !activeToken) return;
      try {
        const res = await apiClient.get(
          `/api/auth/fetchingCurrentUserDetails/${userId}`
        );
        if (isCancelled()) return;
        const normalized = normalizeUser(res.data?.user);
        if (normalized?._id) {
          setUser(normalized);
          setStoredUserProfile(normalized);
          ensureSocketConnected(activeToken, normalized.username || "");
        }
      } catch (err) {
        if (isCancelled()) return;
        const status = err?.response?.status;
        if (status === 401) {
          await handleUnauthorized();
          return;
        }
        // Network error, timeout, or 5xx (e.g. cold start): keep session and retry
        if (attempt < 3) {
          const delayMs = (attempt + 1) * 8000;
          retryTimerRef.current = setTimeout(() => {
            validateSessionInBackground(userId, activeToken, attempt + 1, isCancelled);
          }, delayMs);
        }
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [storedToken, storedUserId, storedProfile] = await Promise.all([
          getToken(),
          getStoredUserId(),
          getStoredUserProfile(),
        ]);
        if (cancelled) return;

        if (!storedToken || !storedUserId) {
          return;
        }

        resetUnauthorizedGuard();
        sessionExpiredShownRef.current = false;
        setInMemoryToken(storedToken);

        const initialUser =
          normalizeUser(storedProfile) || { _id: storedUserId, id: storedUserId };
        await hydratePersistentCache(storedUserId, initialUser.orgId).catch(
          () => {}
        );
        if (cancelled) return;
        setToken(storedToken);
        setUser(initialUser);
        createSocket(storedToken, initialUser.username || "");

        validateSessionInBackground(
          storedUserId,
          storedToken,
          0,
          () => cancelled
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      disconnectSocket();
    };
  }, [validateSessionInBackground]);

  const login = useCallback(async ({ username, password, rememberMe = true }) => {
    const trimmed = String(username || "").trim();
    try {
      const { data } = await apiClient.post("/api/auth/login", {
        email: trimmed,
        username: trimmed,
        password,
      });

      if (data?.status === 400) {
        return { ok: false, error: data.msg || "Invalid credentials" };
      }
      if (data?.status !== 200 || !data?.token || !data?.data?._id) {
        return { ok: false, error: data?.msg || "Login failed. Please try again." };
      }

      const userId = String(data.data._id);
      const prevUserId = user?._id ? String(user._id) : "";
      if (prevUserId && prevUserId !== userId) {
        clearCache();
        clearMessageCache();
        await clearAllPersistentCache().catch(() => {});
      }
      resetUnauthorizedGuard();
      sessionExpiredShownRef.current = false;
      setInMemoryToken(data.token);

      let normalized = normalizeUser(data.data);
      try {
        const meRes = await apiClient.get(
          `/api/auth/fetchingCurrentUserDetails/${userId}`
        );
        if (meRes.data?.user) {
          normalized = normalizeUser(meRes.data.user);
        }
      } catch {
        // fallback to login user payload
      }

      await setRememberPref(Boolean(rememberMe));
      if (rememberMe) {
        await Promise.all([
          persistToken(data.token),
          setStoredUserId(userId),
          setStoredUserProfile(normalized),
          setRememberedLogin(trimmed),
        ]);
      } else {
        await Promise.all([
          deleteToken(),
          deleteStoredUserId(),
          deleteStoredUserProfile(),
          deleteRememberedLogin(),
        ]);
      }

      await hydratePersistentCache(userId, normalized?.orgId).catch(() => {});
      setToken(data.token);
      setUser(normalized);
      createSocket(data.token, normalized?.username || "");
      return { ok: true, user: normalized };
    } catch (error) {
      return { ok: false, error: getFriendlyError(error) };
    }
  }, [user?._id]);

  const updateUser = useCallback((partial) => {
    if (!partial || typeof partial !== "object") return;
    setUser((prev) => {
      const next = prev ? normalizeUser({ ...prev, ...partial }) : normalizeUser(partial);
      getToken().then((t) => {
        if (t && next) setStoredUserProfile(next);
      });
      return next;
    });
  }, []);

  const isSuperAdmin = !loading && Boolean(token) && computeIsSuperAdmin(user);

  return (
    <AuthContext.Provider
      value={{ user, token, loading, isSuperAdmin, login, logout, updateUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
