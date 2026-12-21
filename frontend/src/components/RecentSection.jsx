import React, { useState, useEffect, useMemo } from "react";
import { Users, Hash, MoreHorizontal } from "lucide-react";
import { UnreadNotificationFunc } from "../utilis/UnreadNotification";
import {
  RECENT_LIMIT,
  getRecentKey,
  canonicalizeAndSaveRecent,
  resolveCanonicalId,
} from "../utilis/recentChats";
import { getPresenceMeta, formatCustomStatusText } from "../utilis/userStatus";
import { SidebarSection, SidebarItem, Avatar } from "./ui";

export default function RecentSection({
  userDetails,
  userId,
  orgId = "",
  contacts,
  contactsLoading = false,
  groupChats = [],
  channels = [],
  notifications = [],
  onlineUsers = [],
  typingByConv = {},
  currentChat,
  changeChat,
  changeChannel,
  onClearChatRequest,
}) {
  const [localTick, setLocalTick] = useState(0);
  const userObj = userDetails || userId;
  const recentKey = useMemo(() => getRecentKey(userObj, orgId), [userObj, orgId]);

  const unreadNotifications = useMemo(
    () => UnreadNotificationFunc(notifications) || [],
    [notifications]
  );

  useEffect(() => {
    const handleRecentChanged = () => setLocalTick((v) => v + 1);
    const handleStorage = (e) => {
      if (!recentKey || e.key === recentKey) {
        setLocalTick((v) => v + 1);
      }
    };
    window.addEventListener("rq-recent-changed", handleRecentChanged);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("rq-recent-changed", handleRecentChanged);
      window.removeEventListener("storage", handleStorage);
    };
  }, [recentKey]);

  const dmList = useMemo(
    () => (Array.isArray(contacts?.users) ? contacts.users : []),
    [contacts?.users]
  );
  const grpList = useMemo(
    () => (Array.isArray(groupChats) ? groupChats : []),
    [groupChats]
  );
  const chList = useMemo(
    () => (Array.isArray(channels) ? channels : []),
    [channels]
  );

  const recentItems = useMemo(() => {
    if (!recentKey) return [];
    const stored = canonicalizeAndSaveRecent(userObj, {
      contacts: dmList,
      groups: grpList,
      channels: chList,
      orgId,
    });
    if (stored.length === 0) return [];

    const dmById = new Map();
    for (const c of dmList) {
      if (!c) continue;
      for (const candidate of [c._id, c.id, c.hrmsId, c.employeeId, c.userId]) {
        const s = candidate !== undefined && candidate !== null ? String(candidate).trim() : "";
        if (s && !dmById.has(s)) dmById.set(s, c);
      }
      if (c.username) {
        const unameLower = String(c.username).trim().toLowerCase();
        if (unameLower && !dmById.has(unameLower)) dmById.set(unameLower, c);
      }
    }
    const grpById = new Map(
      grpList
        .filter((g) => g?._id || g?.id)
        .map((g) => [String(g._id || g.id).trim(), g])
    );
    const chById = new Map();
    for (const ch of chList) {
      if (!ch) continue;
      for (const candidate of [ch._id, ch.id, ch.channelId]) {
        const s = candidate !== undefined && candidate !== null ? String(candidate).trim() : "";
        if (s && !chById.has(s)) chById.set(s, ch);
      }
    }

    const dedupedByCanonical = new Map();
    for (const entry of stored) {
      const can = resolveCanonicalId(
        entry.type,
        entry.id,
        dmList,
        grpList,
        chList,
        entry.name
      );
      const cid = can.canonicalId || entry.id;
      const canonicalKey = `${entry.type}:${cid}`;
      if (dedupedByCanonical.has(canonicalKey)) continue;

      if (entry.type === "dm") {
        const contact =
          can.matched ||
          dmById.get(cid) ||
          dmById.get(String(entry.name || "").trim().toLowerCase());
        dedupedByCanonical.set(canonicalKey, {
          key: canonicalKey,
          type: "dm",
          item: contact || {
            _id: cid,
            username: entry.name || (contactsLoading ? "Loading..." : "Unknown"),
            profilePicture: entry.avatar || "",
          },
          ts: entry.ts,
        });
      } else if (entry.type === "group") {
        const group = can.matched || grpById.get(cid);
        dedupedByCanonical.set(canonicalKey, {
          key: canonicalKey,
          type: "group",
          item: group || {
            _id: cid,
            chatName: entry.name || "Group",
            isGroupChat: true,
          },
          ts: entry.ts,
        });
      } else if (entry.type === "channel") {
        const ch = can.matched || chById.get(cid);
        dedupedByCanonical.set(canonicalKey, {
          key: canonicalKey,
          type: "channel",
          item: ch || {
            _id: cid,
            name: entry.name || "",
            isChannel: true,
          },
          ts: entry.ts,
        });
      }
    }

    return Array.from(dedupedByCanonical.values()).slice(0, RECENT_LIMIT);
  }, [recentKey, userObj, orgId, dmList, grpList, chList, contactsLoading, localTick]);

  const activeType = currentChat
    ? currentChat.isGroupChat
      ? "group"
      : currentChat.isChannel
      ? "channel"
      : "dm"
    : null;
  const activeId = currentChat?._id ? String(currentChat._id).trim() : null;

  return (
    <div className="px-2 pt-1 pb-0.5">
      <SidebarSection
        title="Recent"
        count={recentItems.length}
        defaultOpen={true}
      >
        {recentItems.length > 0 ? (
          recentItems.map(({ type, item }) => {
            const itemId = item?._id ? String(item._id).trim() : null;
            const isActive = Boolean(
              activeId && itemId && activeType === type && activeId === itemId
            );

            if (type === "group") {
              const isTyping = Object.keys(typingByConv[`group:${item._id}`] || {}).length > 0;
              return (
                <SidebarItem
                  key={`group-${item._id}`}
                  icon={Users}
                  label={item.chatName}
                  trailing={
                    isTyping ? (
                      <span className="text-[11px] font-medium text-rq-accent animate-pulse truncate">
                        typing...
                      </span>
                    ) : null
                  }
                  menuSlot={
                    onClearChatRequest && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearChatRequest("group", item);
                        }}
                        title="Clear chat"
                        aria-label="Clear chat"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
                      >
                        <MoreHorizontal size={14} />
                      </button>
                    )
                  }
                  onContextMenu={(e) => {
                    if (!onClearChatRequest) return;
                    e.preventDefault();
                    onClearChatRequest("group", item);
                  }}
                  active={isActive}
                  onClick={() => changeChat?.(item)}
                />
              );
            }

            if (type === "channel") {
              const isTyping = Object.keys(typingByConv[`channel:${item._id}`] || {}).length > 0;
              return (
                <SidebarItem
                  key={`channel-${item._id}`}
                  icon={Hash}
                  label={item.name || "Unnamed channel"}
                  trailing={
                    isTyping ? (
                      <span className="text-[11px] font-medium text-rq-accent animate-pulse truncate">
                        typing...
                      </span>
                    ) : null
                  }
                  menuSlot={
                    onClearChatRequest && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearChatRequest("channel", item);
                        }}
                        title="Clear chat"
                        aria-label="Clear chat"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
                      >
                        <MoreHorizontal size={14} />
                      </button>
                    )
                  }
                  onContextMenu={(e) => {
                    if (!onClearChatRequest) return;
                    e.preventDefault();
                    onClearChatRequest("channel", item);
                  }}
                  active={isActive}
                  onClick={() => (changeChannel ? changeChannel(item) : changeChat?.(item))}
                />
              );
            }

            const unreadCount = unreadNotifications.filter(
              (n) => n.senderName === item.username
            ).length;

            const isOnline = onlineUsers?.some(
              (user) => user?.userId === item.username
            );
            const isTyping = Object.keys(typingByConv[`dm:${item._id}`] || {}).length > 0;
            const presenceMeta = getPresenceMeta(item?.presence);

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
                  isTyping ? (
                    <span className="text-[11px] font-medium text-rq-accent animate-pulse truncate max-w-[80px] min-w-0">
                      typing...
                    </span>
                  ) : null
                }
                badge={unreadCount}
                menuSlot={
                  onClearChatRequest && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClearChatRequest("dm", item);
                      }}
                      title="Clear chat"
                      aria-label="Clear chat"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
                    >
                      <MoreHorizontal size={14} />
                    </button>
                  )
                }
                onContextMenu={(e) => {
                  if (!onClearChatRequest) return;
                  e.preventDefault();
                  onClearChatRequest("dm", item);
                }}
                active={isActive}
                onClick={() => changeChat?.(item)}
              />
            );
          })
        ) : (
          <p className="px-3 py-2 text-xs text-rq-faint">No recent chats yet</p>
        )}
      </SidebarSection>
    </div>
  );
}
