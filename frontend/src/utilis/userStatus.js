// Temporary: status is stored in this browser only; it will move to the backend later.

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
  window.dispatchEvent(new Event("rq-status-changed"));
}

export function clearStatus(userId) {
  if (!userId) return;
  try {
    localStorage.removeItem(getStatusKey(userId));
  } catch (e) {
    // Ignore storage errors
  }
  window.dispatchEvent(new Event("rq-status-changed"));
}
