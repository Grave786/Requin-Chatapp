import { AppState } from "react-native";
import { io } from "socket.io-client";
import { API_URL } from "../config/env";
import { markDelivered } from "../api/messages";
import { getDeviceId } from "../notifications/pushClient";

let activeSocket = null;
let registeredUsername = "";
let callListenersReady = false;
let pendingAddUserTimer = null;
const socketListeners = new Set();

function emitAddUserIfReady(sock) {
  if (!sock?.connected || !registeredUsername) return;
  sock.emit("add-user", registeredUsername);
  emitAppState(AppState.currentState === "active");
}

export function markCallListenersReady() {
  callListenersReady = true;
  if (pendingAddUserTimer) {
    clearTimeout(pendingAddUserTimer);
    pendingAddUserTimer = null;
  }
  if (activeSocket?.connected && registeredUsername) {
    emitAddUserIfReady(activeSocket);
  }
}

export function reRegisterSocketUser() {
  if (activeSocket?.connected && registeredUsername) {
    emitAddUserIfReady(activeSocket);
    return true;
  }
  return false;
}

function notifySocketListeners() {
  for (const fn of socketListeners) {
    try {
      fn(activeSocket);
    } catch {
      // ignore
    }
  }
}

export function onSocketChange(fn) {
  if (typeof fn !== "function") return () => {};
  socketListeners.add(fn);
  return () => {
    socketListeners.delete(fn);
  };
}

export async function emitAppState(foreground) {
  const sock = activeSocket;
  if (!sock?.connected) return;
  try {
    const deviceId = await getDeviceId();
    sock.emit("app-state", {
      deviceId,
      foreground: Boolean(foreground),
    });
  } catch {
    // ignore
  }
}

export function createSocket(token, username = "") {
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
    notifySocketListeners();
  }
  if (username) {
    registeredUsername = String(username).trim();
  }
  if (!API_URL || !token) return null;

  const sock = io(API_URL, {
    auth: { token },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  sock.on("connect", () => {
    markDelivered().catch(() => {});
    if (pendingAddUserTimer) {
      clearTimeout(pendingAddUserTimer);
      pendingAddUserTimer = null;
    }
    if (callListenersReady) {
      emitAddUserIfReady(sock);
    } else {
      pendingAddUserTimer = setTimeout(() => {
        pendingAddUserTimer = null;
        emitAddUserIfReady(sock);
      }, 150);
    }
  });

  activeSocket = sock;
  notifySocketListeners();
  return sock;
}

export function getSocket() {
  return activeSocket;
}

export function ensureSocketConnected(token, username = "") {
  if (username) {
    registeredUsername = String(username).trim();
  }
  if (!activeSocket) {
    return createSocket(token, registeredUsername);
  }
  if (!activeSocket.connected) {
    if (token) {
      activeSocket.auth = { token };
    }
    activeSocket.connect();
  } else {
    if (registeredUsername) {
      activeSocket.emit("add-user", registeredUsername);
    }
    emitAppState(AppState.currentState === "active");
  }
  return activeSocket;
}

export function waitForSocketConnected(timeoutMs = 3000) {
  const sock = activeSocket;
  if (!sock) {
    return Promise.reject(new Error("Socket not initialized"));
  }
  if (sock.connected) {
    return Promise.resolve(sock);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      sock.off("connect", onConnect);
      reject(new Error("Socket connect timeout"));
    }, timeoutMs);

    const onConnect = () => {
      clearTimeout(timer);
      resolve(sock);
    };

    sock.once("connect", onConnect);
  });
}

export function disconnectSocket() {
  registeredUsername = "";
  callListenersReady = false;
  if (pendingAddUserTimer) {
    clearTimeout(pendingAddUserTimer);
    pendingAddUserTimer = null;
  }
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
    notifySocketListeners();
  }
}
