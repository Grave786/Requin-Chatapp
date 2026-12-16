// Stored in this browser; merged with server history in RecentSection.
export const RECENT_TTL_MS = 48 * 60 * 60 * 1000;
export const RECENT_MAX = 20;

function getStorageKey(userId) {
  return `rq-recent-${String(userId)}`;
}

function normalizeRecentId(raw) {
  if (!raw || typeof raw !== "object") return String(raw || "").trim();
  return String(
    raw.otherUser?._id || raw.userId || raw._id || raw.id || ""
  ).trim();
}

function normalizeNameKey(type, name) {
  const cleanName = String(name || "").trim().toLowerCase();
  return cleanName ? `${String(type)}:name:${cleanName}` : "";
}

export function loadRecent(userId) {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const cutoff = Date.now() - RECENT_TTL_MS;
    const byId = new Map();
    const seenNames = new Map();

    // Process newest first so canonical/latest entry wins on duplicate name+type
    const sorted = [...parsed].sort(
      (a, b) => (Number(b?.ts) || 0) - (Number(a?.ts) || 0)
    );

    for (const item of sorted) {
      if (!item || !item.type) continue;
      const id = normalizeRecentId(item);
      if (!id) continue;
      const ts = Number(item.ts) || 0;
      if (ts < cutoff) continue;

      const type = String(item.type);
      const name = item.name ? String(item.name) : "";
      const avatar = item.avatar ? String(item.avatar) : "";
      const idKey = `${type}:${id}`;
      const nameKey = normalizeNameKey(type, name);

      if (byId.has(idKey)) continue;
      if (nameKey && seenNames.has(nameKey)) continue;

      const normalized = { type, id, ts, name, avatar };
      byId.set(idKey, normalized);
      if (nameKey) seenNames.set(nameKey, idKey);
    }

    return Array.from(byId.values()).sort((a, b) => b.ts - a.ts);
  } catch (e) {
    return [];
  }
}

export function touchRecent(userId, { type, id, name = "", avatar = "" } = {}) {
  const cleanId = normalizeRecentId(id);
  if (!userId || !type || !cleanId) return;
  try {
    const now = Date.now();
    const cleanType = String(type);
    const cleanName = String(name || "").trim();
    const nameKey = normalizeNameKey(cleanType, cleanName);

    const prevList = loadRecent(userId);
    const prevEntry = prevList.find((item) => {
      if (item.type !== cleanType) return false;
      if (item.id === cleanId) return true;
      return Boolean(nameKey && normalizeNameKey(item.type, item.name) === nameKey);
    });

    const existing = prevList.filter((item) => {
      if (item.type !== cleanType) return true;
      if (item.id === cleanId) return false;
      if (nameKey && normalizeNameKey(item.type, item.name) === nameKey) return false;
      return true;
    });

    const updated = [
      {
        type: cleanType,
        id: cleanId,
        ts: now,
        name: cleanName || prevEntry?.name || "",
        avatar: avatar || prevEntry?.avatar || "",
      },
      ...existing,
    ].slice(0, RECENT_MAX);

    localStorage.setItem(getStorageKey(userId), JSON.stringify(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("rq-recent-changed"));
    }
  } catch (e) {
    // Ignore storage errors
  }
}
