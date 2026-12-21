import { io } from "socket.io-client";
import { API_URL } from "../config/env";

let activeSocket = null;

export function createSocket(token, username = "") {
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
  }
  if (!API_URL || !token) return null;

  const sock = io(API_URL, {
    auth: { token },
    transports: ["websocket"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  if (username) {
    sock.on("connect", () => {
      sock.emit("add-user", username);
    });
  }

  activeSocket = sock;
  return sock;
}

export function getSocket() {
  return activeSocket;
}

export function ensureSocketConnected(token, username = "") {
  if (!activeSocket) {
    return createSocket(token, username);
  }
  if (!activeSocket.connected) {
    if (token) {
      activeSocket.auth = { token };
    }
    activeSocket.connect();
  } else if (username) {
    activeSocket.emit("add-user", username);
  }
  return activeSocket;
}

export function disconnectSocket() {
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
  }
}
