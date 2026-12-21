export const RECENT_LIMIT = 5;

function resolveUserIdAndOrg(userOrId, explicitOrgId = "") {
  if (userOrId && typeof userOrId === "object") {
    const uid = String(
      userOrId._id || userOrId.id || userOrId.userId || userOrId.hrmsId || ""
    ).trim();
    const rawOrg =
      userOrId.orgId ??
      userOrId.organizationId ??
      userOrId.org_id ??
      userOrId.organization?._id ??
      explicitOrgId ??
      "";
    const oidStr = String(rawOrg ?? "").trim();
    const oid =
      !oidStr || oidStr === "undefined" || oidStr === "null" ? "default" : oidStr;
    return { uid, oid };
  }
  const uid = String(userOrId || "").trim();
  const oidStr = String(explicitOrgId ?? "").trim();
  const oid =
    !oidStr || oidStr === "undefined" || oidStr === "null" ? "default" : oidStr;
  return { uid, oid };
}

export function getRecentKey(userOrId, explicitOrgId = "") {
  const { uid, oid } = resolveUserIdAndOrg(userOrId, explicitOrgId);
  if (!uid || uid === "undefined" || uid === "null") return "";
  return `requin:recent:${oid}:${uid}`;
}

export function normalizeRecentId(raw) {
  if (!raw || typeof raw !== "object") {
    const s = String(raw ?? "").trim();
    return s === "undefined" || s === "null" ? "" : s;
  }
  const val = String(
    raw.otherUser?._id ||
      raw.userId ||
      raw.hrmsId ||
      raw._id ||
      raw.id ||
      raw.employeeId ||
      ""
  ).trim();
  return val === "undefined" || val === "null" ? "" : val;
}

function parseList(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const byKey = new Map();
    const sorted = [...parsed].sort(
      (a, b) => (Number(b?.ts) || 0) - (Number(a?.ts) || 0)
    );
    for (const item of sorted) {
      if (!item || !item.type) continue;
      const type = String(item.type).trim();
      const id = normalizeRecentId(item);
      if (!type || !id) continue;
      const key = `${type}:${id}`;
      if (byKey.has(key)) continue;
      byKey.set(key, {
        key,
        type,
        id,
        ts: Number(item.ts) || Date.now(),
        name: item.name ? String(item.name) : "",
        avatar: item.avatar ? String(item.avatar) : "",
      });
    }
    return Array.from(byKey.values())
      .sort((a, b) => b.ts - a.ts)
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

function migrateLegacyEntries(canonicalKey, uid) {
  const legacyKeys = [
    `requin:recent:undefined:${uid}`,
    `requin:recent:null:${uid}`,
    `requin:recent:default:${uid}`,
    `rq-recent-${uid}`,
  ].filter((k) => k !== canonicalKey);

  const collected = [];
  for (const lk of legacyKeys) {
    try {
      const raw = localStorage.getItem(lk);
      if (raw) {
        collected.push(...parseList(raw));
      }
    } catch {
      // ignore storage read error
    }
  }
  if (collected.length === 0) return [];

  const deduped = parseList(JSON.stringify(collected));
  if (deduped.length > 0) {
    try {
      localStorage.setItem(canonicalKey, JSON.stringify(deduped));
    } catch {
      // ignore storage write error
    }
  }
  return deduped;
}

export function loadRecent(userOrId, explicitOrgId = "") {
  const canonicalKey = getRecentKey(userOrId, explicitOrgId);
  if (!canonicalKey) return [];
  const { uid } = resolveUserIdAndOrg(userOrId, explicitOrgId);
  try {
    const raw = localStorage.getItem(canonicalKey);
    if (raw) {
      const list = parseList(raw);
      if (list.length > 0) return list;
    }
    return migrateLegacyEntries(canonicalKey, uid);
  } catch {
    return [];
  }
}

export function touchRecent(
  userOrId,
  { type, id, name = "", avatar = "", orgId = "" } = {}
) {
  const canonicalKey = getRecentKey(userOrId, orgId);
  const cleanId = normalizeRecentId(id);
  const cleanType = String(type || "").trim();
  if (!canonicalKey || !cleanType || !cleanId) return;

  try {
    const key = `${cleanType}:${cleanId}`;
    const now = Date.now();
    const prev = loadRecent(userOrId, orgId);
    const existing = prev.find(
      (item) => item.key === key || (item.type === cleanType && item.id === cleanId)
    );
    const filtered = prev.filter(
      (item) => item.key !== key && !(item.type === cleanType && item.id === cleanId)
    );
    const updated = [
      {
        key,
        type: cleanType,
        id: cleanId,
        ts: now,
        name: String(name || "").trim() || existing?.name || "",
        avatar: String(avatar || "") || existing?.avatar || "",
      },
      ...filtered,
    ].slice(0, RECENT_LIMIT);

    localStorage.setItem(canonicalKey, JSON.stringify(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("rq-recent-changed"));
    }
  } catch {
    // Ignore storage errors
  }
}
