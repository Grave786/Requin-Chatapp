import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import axios from "axios";
import { Users } from "lucide-react";
import { recentChatsRoute } from "../utilis/APIRoutes";
import { UnreadNotificationFunc } from "../utilis/UnreadNotification";
import { loadRecent, RECENT_TTL_MS } from "../utilis/recentChats";
import { getPresenceMeta, formatCustomStatusText } from "../utilis/userStatus";
import { SidebarSection, SidebarItem, Avatar } from "./ui";

const MAX_RECENT_ITEMS = 5;

export default function RecentSection({
  userId,
  contacts,
  groupChats = [],
  notifications = [],
  onlineUsers = [],
  currentChat,
  changeChat,
  refreshKey = 0,
}) {
  const [recentEntries, setRecentEntries] = useState([]);
  const [fetchError, setFetchError] = useState(false);
  const [localTick, setLocalTick] = useState(0);
  const prevContactsCountRef = useRef(0);

  const unreadNotifications = useMemo(
    () => UnreadNotificationFunc(notifications) || [],
    [notifications]
  );

  const fetchRecent = useCallback(async () => {
    try {
      const res = await axios.get(recentChatsRoute);
      if (res.data?.status && Array.isArray(res.data?.data)) {
        setRecentEntries(res.data.data);
        setFetchError(false);
      } else {
        setFetchError(true);
      }
    } catch (err) {
      console.error("Failed to fetch recent chats", err?.response?.status);
      setFetchError(true);
    }
  }, []);

  useEffect(() => {
    fetchRecent();
    const interval = setInterval(fetchRecent, 60000);
    return () => {
      clearInterval(interval);
    };
  }, [currentChat?._id, refreshKey, fetchRecent]);

  useEffect(() => {
    const handleRecentChanged = () => {
      setLocalTick((v) => v + 1);
    };
    window.addEventListener("rq-recent-changed", handleRecentChanged);
    return () => {
      window.removeEventListener("rq-recent-changed", handleRecentChanged);
    };
  }, []);

  useEffect(() => {
    const count = Array.isArray(contacts?.users) ? contacts.users.length : 0;
    if (prevContactsCountRef.current === 0 && count > 0) {
      setLocalTick((v) => v + 1);
    }
    prevContactsCountRef.current = count;
  }, [contacts?.users]);

  const recentItems = useMemo(() => {
    const dmList = Array.isArray(contacts?.users) ? contacts.users : [];
    const grpList = Array.isArray(groupChats) ? groupChats : [];
    const localEntries = loadRecent(userId ? String(userId) : "");

    const dmById = new Map();
    const dmByUsername = new Map();
    for (const c of dmList) {
      if (c?._id) dmById.set(String(c._id), c);
      const key = String(c?.username || "").trim().toLowerCase();
      if (key && !dmByUsername.has(key)) {
        dmByUsername.set(key, c);
      }
    }

    const groupById = new Map();
    for (const g of grpList) {
      if (g?._id) groupById.set(String(g._id), g);
    }

    const cutoff = Date.now() - RECENT_TTL_MS;
    const merged = new Map();
    const seenNameKeys = new Map();

    const getCanonicalId = (type, item) =>
      String(
        type === "dm"
          ? item?.otherUser?._id || item?.userId || item?._id || item?.id || ""
          : item?._id || item?.id || ""
      ).trim();

    const addEntry = (type, item, ts) => {
      const canonicalId = getCanonicalId(type, item);
      if (!canonicalId || !Number.isFinite(ts) || ts < cutoff) return;

      const label =
        type === "group"
          ? String(item?.chatName || "").trim().toLowerCase()
          : String(item?.username || item?.name || "").trim().toLowerCase();
      const nameKey = label ? `${type}:name:${label}` : "";
      const idKey = `${type}:${canonicalId}`;

      const existingKeyByName = nameKey ? seenNameKeys.get(nameKey) : null;
      const targetKey = existingKeyByName || idKey;
      const prev = merged.get(targetKey);

      if (!prev || ts > prev.ts) {
        merged.set(targetKey, { type, item: { ...item, _id: canonicalId }, ts });
      }
      if (nameKey && !seenNameKeys.has(nameKey)) {
        seenNameKeys.set(nameKey, targetKey);
      }
    };

    // (a) Local browser recent entries (DMs and groups)
    for (const entry of localEntries) {
      if (entry.type === "dm") {
        const entryNameKey = String(entry.name || "").trim().toLowerCase();
        const contact =
          dmById.get(String(entry.id)) ||
          (entryNameKey ? dmByUsername.get(entryNameKey) : null) ||
          (entry.name
            ? {
                _id: String(entry.id),
                username: entry.name,
                profilePicture: entry.avatar || "",
              }
            : null);
        if (contact) addEntry("dm", contact, Number(entry.ts) || 0);
      } else if (entry.type === "group") {
        const group =
          groupById.get(String(entry.id)) ||
          (entry.name
            ? {
                _id: String(entry.id),
                chatName: entry.name,
                isGroupChat: true,
              }
            : null);
        if (group) addEntry("group", group, Number(entry.ts) || 0);
      }
    }

    // (b) Server recent entries (DMs and groups within 48h)
    for (const entry of recentEntries) {
      const ts = Date.parse(entry?.lastMessageAt);
      if (entry?.type === "group" && entry?.chatId) {
        const group = groupById.get(String(entry.chatId));
        if (group) addEntry("group", group, ts);
      } else {
        const key = String(entry?.username || "").trim().toLowerCase();
        if (!key) continue;
        const contact = dmByUsername.get(key);
        if (contact) addEntry("dm", contact, ts);
      }
    }

    return Array.from(merged.values())
      .sort((a, b) => b.ts - a.ts)
      .slice(0, MAX_RECENT_ITEMS);
  }, [contacts, groupChats, userId, localTick, recentEntries]);

  // Schedule exact 48h expiry revalidation without polling
  useEffect(() => {
    if (recentItems.length === 0) return;
    const now = Date.now();
    let earliestExpiry = Infinity;
    for (const entry of recentItems) {
      const exp = entry.ts + RECENT_TTL_MS;
      if (exp < earliestExpiry) earliestExpiry = exp;
    }
    const delay = Math.max(50, Math.min(earliestExpiry - now + 50, 2147483647));
    const timer = setTimeout(() => {
      setLocalTick((v) => v + 1);
      fetchRecent();
    }, delay);
    return () => clearTimeout(timer);
  }, [recentItems, fetchRecent]);

  return (
    <div className="px-2 pt-1 pb-0.5">
      <SidebarSection
        title="Recent"
        count={recentItems.length}
        defaultOpen={true}
      >
        {recentItems.length > 0 ? (
          recentItems.map(({ type, item }) => {
            if (type === "group") {
              return (
                <SidebarItem
                  key={`group-${item._id}`}
                  icon={Users}
                  label={item.chatName}
                  active={currentChat?._id === item._id}
                  onClick={() => changeChat?.(item)}
                />
              );
            }

            const unreadCount = unreadNotifications.filter(
              (n) => n.senderName === item.username
            ).length;

            const isOnline = onlineUsers?.some(
              (user) => user?.userId === item.username
            );
            const presenceMeta = getPresenceMeta(item?.presence);
            const customText = formatCustomStatusText(item);

            return (
              <SidebarItem
                key={`dm-${item._id}`}
                avatar={
                  <Avatar
                    src={item?.profilePicture}
                    name={item.username}
                    size={28}
                    online={Boolean(isOnline)}
                    dotColor={isOnline ? presenceMeta.color : undefined}
                  />
                }
                label={item.username}
                trailing={
                  !unreadCount && customText ? (
                    <span className="text-[11px] text-rq-muted truncate max-w-[88px]">
                      {customText}
                    </span>
                  ) : null
                }
                badge={unreadCount}
                active={currentChat?._id === item._id}
                onClick={() => changeChat?.(item)}
              />
            );
          })
        ) : fetchError ? (
          <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs text-rq-muted">
            <span>Could not load recent chats</span>
            <button
              type="button"
              onClick={fetchRecent}
              className="text-rq-accent hover:underline font-medium shrink-0"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="px-3 py-2 text-xs text-rq-muted">
            No recent chats yet
          </div>
        )}
      </SidebarSection>
    </div>
  );
}
