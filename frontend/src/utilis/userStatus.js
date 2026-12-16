import axios from "axios";
import { userStatusRoute } from "./APIRoutes";

export const PRESENCE_OPTIONS = [
  { key: "online", label: "Online", color: "#22C55E" },
  { key: "away", label: "Away", color: "#F59E0B" },
  { key: "busy", label: "Busy", color: "#EF4444" },
  { key: "meeting", label: "In Meeting", color: "#3B82F6" },
  { key: "leave", label: "On Leave", color: "#94A3B8" },
  { key: "offline", label: "Offline", color: "#64748B" },
];

export const CLEAR_OPTIONS = [
  { key: "never", label: "Don't clear" },
  { key: "30m", label: "30 minutes" },
  { key: "1h", label: "1 hour" },
  { key: "4h", label: "4 hours" },
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
];

export const QUICK_PRESETS = [
  { emoji: "📅", text: "In a meeting", presence: "meeting" },
  { emoji: "💻", text: "Deep focus work", presence: "busy" },
  { emoji: "☕", text: "Coffee break", presence: "away" },
  { emoji: "🌴", text: "On leave", presence: "leave" },
];

export function computeClearAt(key) {
  const now = new Date();
  switch (key) {
    case "30m":
      return Date.now() + 30 * 60 * 1000;
    case "1h":
      return Date.now() + 60 * 60 * 1000;
    case "4h":
      return Date.now() + 4 * 60 * 60 * 1000;
    case "today": {
      const endOfDay = new Date(now);
      endOfDay.setHours(23, 59, 59, 999);
      return endOfDay.getTime();
    }
    case "week": {
      const endOfSunday = new Date(now);
      const day = endOfSunday.getDay();
      const daysUntilSunday = (7 - day) % 7;
      endOfSunday.setDate(endOfSunday.getDate() + daysUntilSunday);
      endOfSunday.setHours(23, 59, 59, 999);
      return endOfSunday.getTime();
    }
    case "never":
    default:
      return null;
  }
}

function getStatusKey(userId) {
  return `rq-status-${userId}`;
}

export function getPresenceMeta(presenceKey) {
  const key = String(presenceKey || "online").toLowerCase();
  return (
    PRESENCE_OPTIONS.find((opt) => opt.key === key) || PRESENCE_OPTIONS[0]
  );
}

export function formatCustomStatusText(source) {
  if (!source) return "";
  const cs = source.customStatus || source;
  const clearAt = cs?.clearAt ? new Date(cs.clearAt).getTime() : null;
  if (clearAt && Number.isFinite(clearAt) && Date.now() >= clearAt) {
    return "";
  }
  const txt = String(cs?.text || "").trim();
  if (!txt) return "";
  const emoji = String(cs?.emoji || "").trim();
  return emoji ? `${emoji} ${txt}` : txt;
}

export function inferClearKey(clearAt) {
  if (!clearAt) return "never";
  const ts = new Date(clearAt).getTime();
  if (!Number.isFinite(ts) || ts <= Date.now()) return "never";
  const diffMin = (ts - Date.now()) / 60000;
  if (diffMin <= 35) return "30m";
  if (diffMin <= 70) return "1h";
  if (diffMin <= 250) return "4h";
  if (diffMin <= 24 * 60) return "today";
  return "week";
}

export function formatClearAt(clearAt) {
  if (!clearAt) return "";
  const d = new Date(clearAt);
  if (isNaN(d.getTime()) || d.getTime() <= Date.now()) return "";
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) {
    return `Clears at ${d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })}`;
  }
  return `Clears ${d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })}`;
}

export function loadStatus(userId) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(getStatusKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.clearAt && Date.now() >= Number(parsed.clearAt)) {
      localStorage.removeItem(getStatusKey(userId));
      return null;
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

export function saveStatus(userId, status) {
  if (!userId) return;
  try {
    localStorage.setItem(getStatusKey(userId), JSON.stringify(status));
  } catch (e) {
    // Ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent("rq-status-changed", { detail: { userId, status } })
  );
}

export function clearStatus(userId) {
  if (!userId) return;
  try {
    localStorage.removeItem(getStatusKey(userId));
  } catch (e) {
    // Ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent("rq-status-changed", { detail: { userId, status: null } })
  );
}

export async function syncStatusToServer(userId, statusOrNull, socket) {
  if (!userId) return null;
  const presence = statusOrNull?.presence || "online";
  const customStatus = statusOrNull
    ? {
        emoji: statusOrNull.emoji || "💬",
        text: String(statusOrNull.text || "").trim(),
        clearAfter: statusOrNull.clearAfter || "never",
        clearAt: statusOrNull.clearAt || null,
      }
    : { emoji: "💬", text: "", clearAfter: "never", clearAt: null };

  try {
    await axios.put(`${userStatusRoute}/${userId}`, {
      presence,
      customStatus,
    });
  } catch {
    // non-blocking
  }
  if (socket?.current) {
    socket.current.emit("status-change", { presence, customStatus });
  }
  return { presence, customStatus };
}
