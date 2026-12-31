import React, { useState, useEffect, useMemo } from "react";
import { Users, Hash, MoreHorizontal, Pin, VolumeX, Volume2, Eraser } from "lucide-react";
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
  convPrefs = {},
  onUpdateConvPref,
  onClearChatRequest,
}) {
  const [localTick, setLocalTick] = useState(0);
  const [contextMenu, setContextMenu] = useState(null);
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
      if (convPrefs[canonicalKey]?.pinned) continue;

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
  }, [recentKey, userObj, orgId, dmList, grpList, chList, contactsLoading, localTick, convPrefs]);

  const pinnedItems = useMemo(() => {
    const entries = Object.values(convPrefs || {}).filter((p) => p?.pinned);
    if (entries.length === 0) return [];
    entries.sort(
      (a, b) => new Date(b.pinnedAt || 0).getTime() - new Date(a.pinnedAt || 0).getTime()
    );
    const out = [];
    for (const p of entries) {
      const cid = String(p.conversationId || "").trim();
      const t = p.conversationType;
      if (!cid || !t) continue;
      if (t === "dm") {
        const contact = dmList.find((c) => String(c?._id || "") === cid);
        if (contact) out.push({ key: `dm:${cid}`, type: "dm", item: contact });
      } else if (t === "group") {
        const group = grpList.find((g) => String(g?._id || "") === cid);
        if (group) out.push({ key: `group:${cid}`, type: "group", item: group });
      } else if (t === "channel") {
        const ch = chList.find((c) => String(c?._id || "") === cid);
        if (ch) out.push({ key: `channel:${cid}`, type: "channel", item: ch });
      }
    }
    return out;
  }, [convPrefs, dmList, grpList, chList]);

  const openContextMenu = (e, type, item) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(window.innerWidth - 200, Math.max(8, e.clientX || 120));
    const y = Math.min(window.innerHeight - 230, Math.max(8, e.clientY || 120));
    setContextMenu({ type, item, x, y });
  };

  const activeType = currentChat
    ? currentChat.isGroupChat
      ? "group"
      : currentChat.isChannel
      ? "channel"
      : "dm"
    : null;
  const activeId = currentChat?._id ? String(currentChat._id).trim() : null;

  const renderRow = ({ type, item }) => {
    const itemId = item?._id ? String(item._id).trim() : null;
    const isActive = Boolean(
      activeId && itemId && activeType === type && activeId === itemId
    );
    const pref = itemId ? convPrefs[`${type}:${itemId}`] : null;
    const isPinned = Boolean(pref?.pinned);
    const isMuted = Boolean(
      pref?.mutedUntil && new Date(pref.mutedUntil).getTime() > Date.now()
    );

    if (type === "group") {
      const isTyping = Object.keys(typingByConv[`group:${item._id}`] || {}).length > 0;
      return (
        <SidebarItem
          key={`group-${item._id}`}
          icon={Users}
          label={item.chatName}
          trailing={
            <span className="flex items-center gap-1">
              {isTyping ? (
                <span className="text-[11px] font-medium text-rq-accent animate-pulse truncate">
                  typing...
                </span>
              ) : null}
              {isMuted ? <VolumeX size={12} className="text-rq-muted shrink-0" /> : null}
              {isPinned ? <Pin size={12} className="text-rq-muted shrink-0 rotate-45" /> : null}
            </span>
          }
          menuSlot={
            <button
              type="button"
              onClick={(e) => openContextMenu(e, "group", item)}
              title="Chat options"
              aria-label="Chat options"
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
            >
              <MoreHorizontal size={14} />
            </button>
          }
          onContextMenu={(e) => openContextMenu(e, "group", item)}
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
            <span className="flex items-center gap-1">
              {isTyping ? (
                <span className="text-[11px] font-medium text-rq-accent animate-pulse truncate">
                  typing...
                </span>
              ) : null}
              {isMuted ? <VolumeX size={12} className="text-rq-muted shrink-0" /> : null}
              {isPinned ? <Pin size={12} className="text-rq-muted shrink-0 rotate-45" /> : null}
            </span>
          }
          menuSlot={
            <button
              type="button"
              onClick={(e) => openContextMenu(e, "channel", item)}
              title="Chat options"
              aria-label="Chat options"
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
            >
              <MoreHorizontal size={14} />
            </button>
          }
          onContextMenu={(e) => openContextMenu(e, "channel", item)}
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
          <span className="flex items-center gap-1">
            {isTyping ? (
              <span className="text-[11px] font-medium text-rq-accent animate-pulse truncate max-w-[80px] min-w-0">
                typing...
              </span>
            ) : null}
            {isMuted ? <VolumeX size={12} className="text-rq-muted shrink-0" /> : null}
            {isPinned ? <Pin size={12} className="text-rq-muted shrink-0 rotate-45" /> : null}
          </span>
        }
        badge={unreadCount}
        menuSlot={
          <button
            type="button"
            onClick={(e) => openContextMenu(e, "dm", item)}
            title="Chat options"
            aria-label="Chat options"
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
          >
            <MoreHorizontal size={14} />
          </button>
        }
        onContextMenu={(e) => openContextMenu(e, "dm", item)}
        active={isActive}
        onClick={() => changeChat?.(item)}
      />
    );
  };

  return (
    <div className="px-2 pt-1 pb-0.5 space-y-1">
      {pinnedItems.length > 0 && (
        <SidebarSection
          title="Pinned"
          count={pinnedItems.length}
          defaultOpen={true}
        >
          {pinnedItems.map(renderRow)}
        </SidebarSection>
      )}

      <SidebarSection
        title="Recent"
        count={recentItems.length}
        defaultOpen={true}
      >
        {recentItems.length > 0 ? (
          recentItems.map(renderRow)
        ) : (
          <p className="px-3 py-2 text-xs text-rq-faint">No recent chats yet</p>
        )}
      </SidebarSection>

      {contextMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setContextMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            style={{ top: contextMenu.y, left: contextMenu.x }}
            onClick={(e) => e.stopPropagation()}
            className="fixed w-48 rounded-xl border border-rq-line bg-rq-panel shadow-xl py-1 text-xs"
          >
            {(() => {
              const cid = String(contextMenu.item?._id || "");
              const pref = convPrefs[`${contextMenu.type}:${cid}`];
              const isPinned = Boolean(pref?.pinned);
              const isMuted = Boolean(
                pref?.mutedUntil && new Date(pref.mutedUntil).getTime() > Date.now()
              );
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      onUpdateConvPref?.({
                        conversationType: contextMenu.type,
                        conversationId: cid,
                        pinned: !isPinned,
                      });
                    }}
                    className="w-full px-3 py-2 text-left text-rq-text hover:bg-rq-hover flex items-center gap-2"
                  >
                    <Pin size={14} />
                    <span>{isPinned ? "Unpin chat" : "Pin chat"}</span>
                  </button>
                  {isMuted ? (
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        onUpdateConvPref?.({
                          conversationType: contextMenu.type,
                          conversationId: cid,
                          muteDuration: "off",
                        });
                      }}
                      className="w-full px-3 py-2 text-left text-rq-text hover:bg-rq-hover flex items-center gap-2"
                    >
                      <Volume2 size={14} />
                      <span>Unmute notifications</span>
                    </button>
                  ) : (
                    [
                      { id: "8h", label: "Mute for 8 hours" },
                      { id: "1w", label: "Mute for 1 week" },
                      { id: "always", label: "Mute always" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setContextMenu(null);
                          onUpdateConvPref?.({
                            conversationType: contextMenu.type,
                            conversationId: cid,
                            muteDuration: opt.id,
                          });
                        }}
                        className="w-full px-3 py-2 text-left text-rq-text hover:bg-rq-hover flex items-center gap-2"
                      >
                        <VolumeX size={14} />
                        <span>{opt.label}</span>
                      </button>
                    ))
                  )}
                  {onClearChatRequest && (
                    <button
                      type="button"
                      onClick={() => {
                        const t = contextMenu.type;
                        const it = contextMenu.item;
                        setContextMenu(null);
                        onClearChatRequest(t, it);
                      }}
                      className="w-full px-3 py-2 text-left text-red-500 hover:bg-rq-hover flex items-center gap-2 border-t border-rq-line mt-1 pt-2"
                    >
                      <Eraser size={14} />
                      <span>Clear chat</span>
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
