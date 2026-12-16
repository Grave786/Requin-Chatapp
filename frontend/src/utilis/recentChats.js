// Stored in this browser; merged with server history in RecentSection.
export const RECENT_TTL_MS = 48 * 60 * 60 * 1000;
export const RECENT_MAX = 20;

function getStorageKey(userId) {
  return `rq-recent-${String(userId)}`;
}

export function loadRecent(userId) {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const cutoff = Date.now() - RECENT_TTL_MS;
    const deduped = new Map();

    for (const item of parsed) {
      if (!item || !item.type || !item.id) continue;
      const ts = Number(item.ts) || 0;
      if (ts < cutoff) continue;
      const key = `${item.type}:${String(item.id)}`;
      const existing = deduped.get(key);
      if (!existing || ts > existing.ts) {
        deduped.set(key, {
          type: String(item.type),
          id: String(item.id),
          ts,
          name: item.name ? String(item.name) : "",
          avatar: item.avatar ? String(item.avatar) : "",
        });
      }
    }

    return Array.from(deduped.values()).sort((a, b) => b.ts - a.ts);
  } catch (e) {
    return [];
  }
}

export function touchRecent(userId, { type, id, name = "", avatar = "" } = {}) {
  if (!userId || !type || !id) return;
  try {
    const now = Date.now();
    const prevList = loadRecent(userId);
    const prevEntry = prevList.find(
      (item) => item.type === String(type) && item.id === String(id)
    );
    const existing = prevList.filter(
      (item) => !(item.type === String(type) && item.id === String(id))
    );
    const updated = [
      {
        type: String(type),
        id: String(id),
        ts: now,
        name: name || prevEntry?.name || "",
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
