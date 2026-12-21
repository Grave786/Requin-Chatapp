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
      const incomingAliases = Array.from(
        new Set(
          [
            id,
            ...(Array.isArray(item.aliasIds) ? item.aliasIds : []),
            item.name ? String(item.name).trim() : "",
          ]
            .map((a) => String(a || "").trim())
            .filter(Boolean)
        )
      );

      let matchedKey = byKey.has(key) ? key : null;
      if (!matchedKey) {
        for (const [k, existing] of byKey.entries()) {
          if (existing.type !== type) continue;
          const existingSet = new Set(
            (existing.aliasIds || [existing.id]).map((a) => String(a).toLowerCase())
          );
          if (incomingAliases.some((a) => existingSet.has(a.toLowerCase()))) {
            matchedKey = k;
            break;
          }
        }
      }

      if (matchedKey) {
        const existing = byKey.get(matchedKey);
        const mergedAliases = Array.from(
          new Set([...(existing.aliasIds || [existing.id]), ...incomingAliases])
        );
        existing.aliasIds = mergedAliases;
        if (!existing.name && item.name) existing.name = String(item.name);
        if (!existing.avatar && item.avatar) existing.avatar = String(item.avatar);
        continue;
      }

      byKey.set(key, {
        key,
        type,
        id,
        ts: Number(item.ts) || Date.now(),
        name: item.name ? String(item.name) : "",
        avatar: item.avatar ? String(item.avatar) : "",
        aliasIds: incomingAliases,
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

export function resolveCanonicalId(
  type,
  rawId,
  contacts = [],
  groups = [],
  channels = [],
  rawName = ""
) {
  const cleanType = String(type || "").trim();
  const idStr = normalizeRecentId(rawId);
  const nameStr = String(rawName || "").trim();
  const candidates = [idStr, nameStr].filter(Boolean);
  const lowerCandidates = new Set(candidates.map((c) => c.toLowerCase()));

  if (cleanType === "dm") {
    const dmList = Array.isArray(contacts)
      ? contacts
      : Array.isArray(contacts?.users)
      ? contacts.users
      : [];
    const matched = dmList.find((c) => {
      if (!c) return false;
      const fields = [
        c._id,
        c.id,
        c.hrmsId,
        c.employeeId,
        c.userId,
        c.username,
      ]
        .map((v) => (v !== undefined && v !== null ? String(v).trim() : ""))
        .filter(Boolean);
      return fields.some((f) => lowerCandidates.has(f.toLowerCase()));
    });
    if (matched) {
      const canonicalId = normalizeRecentId(matched._id || matched.id || idStr);
      const aliasIds = Array.from(
        new Set(
          [
            matched._id,
            matched.id,
            matched.hrmsId,
            matched.employeeId,
            matched.userId,
            matched.username,
            ...candidates,
          ]
            .map((v) => (v !== undefined && v !== null ? String(v).trim() : ""))
            .filter(Boolean)
        )
      );
      return {
        canonicalId,
        aliasIds,
        name: matched.username || nameStr,
        avatar: matched.profilePicture || "",
        matched,
      };
    }
  } else if (cleanType === "group") {
    const grpList = Array.isArray(groups) ? groups : [];
    const matched = grpList.find((g) => {
      if (!g) return false;
      const fields = [g._id, g.id, g.chatId]
        .map((v) => (v !== undefined && v !== null ? String(v).trim() : ""))
        .filter(Boolean);
      return fields.some((f) => lowerCandidates.has(f.toLowerCase()));
    });
    if (matched) {
      const canonicalId = normalizeRecentId(matched._id || matched.id || idStr);
      const aliasIds = Array.from(
        new Set(
          [matched._id, matched.id, matched.chatId, ...candidates]
            .map((v) => (v !== undefined && v !== null ? String(v).trim() : ""))
            .filter(Boolean)
        )
      );
      return {
        canonicalId,
        aliasIds,
        name: matched.chatName || nameStr,
        avatar: "",
        matched,
      };
    }
  } else if (cleanType === "channel") {
    const chList = Array.isArray(channels) ? channels : [];
    const matched = chList.find((ch) => {
      if (!ch) return false;
      const fields = [ch._id, ch.id, ch.channelId]
        .map((v) => (v !== undefined && v !== null ? String(v).trim() : ""))
        .filter(Boolean);
      return fields.some((f) => lowerCandidates.has(f.toLowerCase()));
    });
    if (matched) {
      const canonicalId = normalizeRecentId(matched._id || matched.id || idStr);
      const aliasIds = Array.from(
        new Set(
          [matched._id, matched.id, matched.channelId, ...candidates]
            .map((v) => (v !== undefined && v !== null ? String(v).trim() : ""))
            .filter(Boolean)
        )
      );
      return {
        canonicalId,
        aliasIds,
        name: matched.name || nameStr,
        avatar: "",
        matched,
      };
    }
  }

  return {
    canonicalId: idStr,
    aliasIds: Array.from(new Set(candidates)),
    name: nameStr,
    avatar: "",
    matched: null,
  };
}

export function canonicalizeAndSaveRecent(
  userOrId,
  { contacts = [], groups = [], channels = [], orgId = "" } = {}
) {
  const canonicalKey = getRecentKey(userOrId, orgId);
  if (!canonicalKey) return [];
  const prev = loadRecent(userOrId, orgId);
  if (prev.length === 0) return prev;

  const byKey = new Map();
  let changed = false;

  for (const entry of prev) {
    const resolved = resolveCanonicalId(
      entry.type,
      entry.id,
      contacts,
      groups,
      channels,
      entry.name
    );
    const cid = resolved.canonicalId || entry.id;
    const key = `${entry.type}:${cid}`;
    if (key !== entry.key || cid !== entry.id) changed = true;

    const mergedAliases = Array.from(
      new Set([...(entry.aliasIds || [entry.id]), ...(resolved.aliasIds || []), cid])
    );
    const existing = byKey.get(key);
    if (existing) {
      changed = true;
      existing.ts = Math.max(existing.ts, Number(entry.ts) || 0);
      existing.aliasIds = Array.from(
        new Set([...(existing.aliasIds || []), ...mergedAliases])
      );
      if (!existing.name) existing.name = resolved.name || entry.name || "";
      if (!existing.avatar) existing.avatar = resolved.avatar || entry.avatar || "";
    } else {
      byKey.set(key, {
        key,
        type: entry.type,
        id: cid,
        ts: Number(entry.ts) || Date.now(),
        name: resolved.name || entry.name || "",
        avatar: resolved.avatar || entry.avatar || "",
        aliasIds: mergedAliases,
      });
    }
  }

  const cleaned = Array.from(byKey.values())
    .sort((a, b) => b.ts - a.ts)
    .slice(0, RECENT_LIMIT);

  if (changed && cleaned.length > 0) {
    try {
      localStorage.setItem(canonicalKey, JSON.stringify(cleaned));
    } catch {
      // ignore storage write error
    }
  }
  return cleaned;
}

export function touchRecent(
  userOrId,
  {
    type,
    id,
    name = "",
    avatar = "",
    orgId = "",
    aliasIds = [],
    contacts = [],
    groups = [],
    channels = [],
  } = {}
) {
  const canonicalKey = getRecentKey(userOrId, orgId);
  const cleanType = String(type || "").trim();
  const resolved = resolveCanonicalId(
    cleanType,
    id,
    contacts,
    groups,
    channels,
    name
  );
  const cleanId = resolved.canonicalId || normalizeRecentId(id);
  if (!canonicalKey || !cleanType || !cleanId) return;

  try {
    const key = `${cleanType}:${cleanId}`;
    const now = Date.now();
    const prev = loadRecent(userOrId, orgId);
    const incomingAliases = Array.from(
      new Set(
        [
          cleanId,
          normalizeRecentId(id),
          ...(Array.isArray(aliasIds) ? aliasIds : []),
          ...(resolved.aliasIds || []),
          name ? String(name).trim() : "",
        ]
          .map((a) => String(a || "").trim())
          .filter(Boolean)
      )
    );
    const incomingLower = new Set(incomingAliases.map((a) => a.toLowerCase()));

    const matchingEntries = prev.filter((item) => {
      if (item.type !== cleanType) return false;
      if (item.key === key || item.id === cleanId) return true;
      const itemAliases = [item.id, ...(item.aliasIds || []), item.name].filter(Boolean);
      return itemAliases.some((a) => incomingLower.has(String(a).trim().toLowerCase()));
    });

    const filtered = prev.filter((item) => !matchingEntries.includes(item));
    const mergedAliases = Array.from(
      new Set([
        ...incomingAliases,
        ...matchingEntries.flatMap((m) => m.aliasIds || [m.id]),
      ])
    );
    const fallbackName =
      resolved.name ||
      String(name || "").trim() ||
      matchingEntries.find((m) => m.name)?.name ||
      "";
    const fallbackAvatar =
      resolved.avatar ||
      String(avatar || "") ||
      matchingEntries.find((m) => m.avatar)?.avatar ||
      "";

    const updated = [
      {
        key,
        type: cleanType,
        id: cleanId,
        ts: now,
        name: fallbackName,
        avatar: fallbackAvatar,
        aliasIds: mergedAliases,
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
