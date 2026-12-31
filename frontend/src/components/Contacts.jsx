import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Users, MessageSquare, MoreHorizontal, Pin, VolumeX, Volume2, Eraser } from "lucide-react";
import { allGroupRoute } from "../utilis/APIRoutes";
import { UnreadNotificationFunc } from "../utilis/UnreadNotification";
import { getPresenceMeta, formatCustomStatusText } from "../utilis/userStatus";
import axios from "axios";
import GroupChatModal from "./GroupChatModal";
import { SidebarSection, SidebarItem, Avatar, EmptyState, SidebarListSkeleton, Spinner } from "./ui";
import { readSidebarCache } from "../utilis/sidebarCache";

const Contacts = ({
  contacts,
  showChannel,
  currentUser,
  currentChat,
  userDetails,
  changeChat,
  onlineUsers,
  typingByConv = {},
  notifications,
  showChat,
  handleShowChat,
  markThisNotificationAsRead,
  contactsLoading = false,
  contactsLoadingMore = false,
  contactsHasMore = false,
  onLoadMoreContacts,
  refreshKey = 0,
  onGroupsLoaded,
  convPrefs = {},
  onUpdateConvPref,
  onClearChatRequest,
}) => {
  const [currentSelected, setCurrentSelected] = useState(null);
  const [currentSelectedGroup, setCurrentSelectedGroup] = useState(null);
  const [contextMenu, setContextMenu] = useState(null); // { type, item, x, y }
  const UnreadNotifications = useMemo(
    () => UnreadNotificationFunc(notifications) || [],
    [notifications]
  );
  const [groupChats, setGroupChats] = useState(() => {
    const cached = readSidebarCache(userDetails?.orgId, currentUser);
    return Array.isArray(cached?.groups) ? cached.groups : [];
  });
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [loadingMoreGroups, setLoadingMoreGroups] = useState(false);
  const [groupsPage, setGroupsPage] = useState(1);
  const [hasMoreGroups, setHasMoreGroups] = useState(false);
  const groupsInFlight = useRef(false);
  const dmSentinelRef = useRef(null);

  const sortedContacts = useMemo(() => {
    const list = Array.isArray(contacts?.users) ? contacts.users : [];
    if (list.length === 0) return [];

    const latestBySender = new Map();
    for (const n of UnreadNotifications) {
      const ts = new Date(n?.date || 0).getTime();
      const prev = latestBySender.get(n.senderName) || 0;
      if (ts > prev) latestBySender.set(n.senderName, ts);
    }

    return list.slice().sort((a, b) => {
      const pA = convPrefs[`dm:${String(a._id)}`];
      const pB = convPrefs[`dm:${String(b._id)}`];
      if (Boolean(pA?.pinned) !== Boolean(pB?.pinned)) {
        return pA?.pinned ? -1 : 1;
      }
      if (pA?.pinned && pB?.pinned) {
        return new Date(pB.pinnedAt || 0) - new Date(pA.pinnedAt || 0);
      }
      const ta = latestBySender.get(a.username) || 0;
      const tb = latestBySender.get(b.username) || 0;
      return tb - ta;
    });
  }, [contacts?.users, UnreadNotifications, convPrefs]);

  const handleChangeCurrentChat = (index, contact) => {
    setCurrentSelected(index);
    setCurrentSelectedGroup("");
    changeChat(contact);
  };

  const handleChangeGroupChat = (index, group) => {
    setCurrentSelectedGroup(index);
    setCurrentSelected("");
    changeChat(group);
    handleShowChat();
  };

  const fetchGroups = useCallback(
    async (pageNum = 1, { append = false, background = false } = {}) => {
      if (!currentUser || groupsInFlight.current) return;
      groupsInFlight.current = true;
      if (!background) {
        if (append) setLoadingMoreGroups(true);
        else setLoadingGroups(true);
      }
      try {
        const response = await axios.get(`${allGroupRoute}/${currentUser}`, {
          params: { page: pageNum, limit: 20 },
        });
        const rawList = Array.isArray(response.data?.chat) ? response.data.chat : [];
        const userGroups = rawList
          .filter(
            (group) =>
              group.chatName &&
              group.users?.some((u) => String(u.userId?._id || u.userId) === String(currentUser))
          )
          .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));

        setGroupChats((prev) => {
          if (!append) {
            const sig = (arr) =>
              arr
                .map((g) => `${String(g?._id || "")}:${String(g?.chatName || "")}:${String(g?.updatedAt || "")}`)
                .join("|");
            return sig(prev) === sig(userGroups) ? prev : userGroups;
          }
          const seen = new Set(prev.map((g) => String(g._id)));
          const merged = [...prev];
          for (const g of userGroups) {
            if (!seen.has(String(g._id))) {
              seen.add(String(g._id));
              merged.push(g);
            }
          }
          return merged;
        });
        setGroupsPage(pageNum);
        setHasMoreGroups(Boolean(response.data?.hasMore));
      } catch (error) {
        console.error("Error fetching groups:", error);
      } finally {
        groupsInFlight.current = false;
        setLoadingGroups(false);
        setLoadingMoreGroups(false);
      }
    },
    [currentUser]
  );

  useEffect(() => {
    onGroupsLoaded?.(groupChats);
  }, [groupChats, onGroupsLoaded]);

  useEffect(() => {
    if (!currentUser) return;
    fetchGroups(1, { append: false, background: groupChats.length > 0 });
    const interval = setInterval(() => {
      fetchGroups(1, { append: false, background: true });
    }, 60000);
    return () => clearInterval(interval);
  }, [currentUser, refreshKey, fetchGroups]);

  useEffect(() => {
    const el = dmSentinelRef.current;
    if (!el || !contactsHasMore || !onLoadMoreContacts) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMoreContacts();
        }
      },
      { rootMargin: "120px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [contactsHasMore, onLoadMoreContacts, sortedContacts.length]);


  const sortedGroups = useMemo(() => {
    return (groupChats || []).slice().sort((a, b) => {
      const pA = convPrefs[`group:${String(a._id)}`];
      const pB = convPrefs[`group:${String(b._id)}`];
      if (Boolean(pA?.pinned) !== Boolean(pB?.pinned)) {
        return pA?.pinned ? -1 : 1;
      }
      if (pA?.pinned && pB?.pinned) {
        return new Date(pB.pinnedAt || 0) - new Date(pA.pinnedAt || 0);
      }
      return 0;
    });
  }, [groupChats, convPrefs]);

  const canCreateGroup = useMemo(() => {
    if (!userDetails || typeof userDetails !== "object") return false;
    if (
      userDetails.globalRole === "super_admin" ||
      userDetails.appRole === "super_admin" ||
      userDetails.appRole === "admin"
    ) {
      return true;
    }
    const perms = Array.isArray(userDetails.permissions)
      ? userDetails.permissions
      : [];
    return perms.includes("*") || perms.includes("chat:group:create");
  }, [userDetails]);

  const openItemContextMenu = (e, type, item) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(window.innerWidth - 200, Math.max(8, e.clientX || 120));
    const y = Math.min(window.innerHeight - 220, Math.max(8, e.clientY || 120));
    setContextMenu({ type, item, x, y });
  };

  return (
    <div className="px-2 py-1 space-y-2">
      {/* Groups Section */}
      <SidebarSection
        title="Groups"
        count={groupChats?.length || 0}
      >
        {canCreateGroup && (
          <div className="px-2 pb-1 flex items-center justify-between text-xs text-rq-muted">
            <span>New group</span>
            <GroupChatModal userDetails={userDetails} />
          </div>
        )}
        {loadingGroups && groupChats.length === 0 ? (
          <SidebarListSkeleton count={4} avatarShape="square" />
        ) : groupChats?.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No groups yet"
            hint={
              canCreateGroup
                ? "Create a group using the button above"
                : "You are not in any groups yet"
            }
          />
        ) : (
          <>
            {sortedGroups?.map((group, index) => {
              const isTyping = Object.keys(typingByConv[`group:${group._id}`] || {}).length > 0;
              const pref = convPrefs[`group:${String(group._id)}`];
              const isPinned = Boolean(pref?.pinned);
              const isMuted = Boolean(
                pref?.mutedUntil && new Date(pref.mutedUntil).getTime() > Date.now()
              );
              return (
                <SidebarItem
                  key={group._id}
                  icon={Users}
                  label={group.chatName}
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
                  active={currentChat?._id === group._id || index === currentSelectedGroup}
                  menuSlot={
                    <button
                      type="button"
                      onClick={(e) => openItemContextMenu(e, "group", group)}
                      title="Chat options"
                      aria-label="Chat options"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
                    >
                      <MoreHorizontal size={14} />
                    </button>
                  }
                  onContextMenu={(e) => openItemContextMenu(e, "group", group)}
                  onClick={() => {
                    setCurrentSelectedGroup(index);
                    handleChangeGroupChat(index, group);
                  }}
                />
              );
            })}
            {hasMoreGroups && (
              <button
                type="button"
                disabled={loadingMoreGroups}
                onClick={() => fetchGroups(groupsPage + 1, { append: true })}
                className="w-full py-1.5 text-xs font-medium text-rq-accent hover:bg-rq-hover rounded-lg transition flex items-center justify-center gap-1.5"
              >
                {loadingMoreGroups ? (
                  <>
                    <Spinner size={12} />
                    <span>Loading groups...</span>
                  </>
                ) : (
                  <span>Load more groups</span>
                )}
              </button>
            )}
          </>
        )}
      </SidebarSection>

      {/* Direct Messages Section */}
      <SidebarSection
        title="Direct Messages"
        count={contacts?.total || sortedContacts?.length || 0}
      >
        {contactsLoading && sortedContacts.length === 0 ? (
          <SidebarListSkeleton count={6} avatarShape="circle" />
        ) : !sortedContacts || sortedContacts.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="No direct messages"
            hint="Contacts will appear here"
          />
        ) : (
          <>
            {sortedContacts.map((contact, index) => {
              const thisUserNotifications = UnreadNotifications?.filter(
                (n) => n.senderName === contact.username
              );
              const isOnline = onlineUsers?.some(
                (user) => user?.userId === contact.username
              );
              const isTyping = Object.keys(typingByConv[`dm:${contact._id}`] || {}).length > 0;
              const presenceMeta = getPresenceMeta(contact?.presence);
              const pref = convPrefs[`dm:${String(contact._id)}`];
              const isPinned = Boolean(pref?.pinned);
              const isMuted = Boolean(
                pref?.mutedUntil && new Date(pref.mutedUntil).getTime() > Date.now()
              );

              return (
                <SidebarItem
                  key={contact._id}
                  avatar={
                    <Avatar
                      src={contact?.profilePicture}
                      name={contact.username}
                      size={28}
                      online={Boolean(isOnline)}
                      dotColor={isOnline ? presenceMeta.color : undefined}
                    />
                  }
                  label={contact.username}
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
                  badge={thisUserNotifications?.length || 0}
                  menuSlot={
                    <button
                      type="button"
                      onClick={(e) => openItemContextMenu(e, "dm", contact)}
                      title="Chat options"
                      aria-label="Chat options"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
                    >
                      <MoreHorizontal size={14} />
                    </button>
                  }
                  onContextMenu={(e) => openItemContextMenu(e, "dm", contact)}
                  active={currentChat?._id === contact._id || index === currentSelected}
                  onClick={() => {
                    if (thisUserNotifications?.length !== 0) {
                      markThisNotificationAsRead(thisUserNotifications, notifications);
                    }
                    setCurrentSelected(index);
                    handleChangeCurrentChat(index, contact);
                    handleShowChat();
                  }}
                />
              );
            })}
            {contactsHasMore && (
              <div ref={dmSentinelRef} className="py-2 flex items-center justify-center">
                {contactsLoadingMore ? (
                  <div className="flex items-center gap-2 text-xs text-rq-muted">
                    <Spinner size={14} />
                    <span>Loading more chats...</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onLoadMoreContacts}
                    className="text-xs text-rq-accent hover:underline"
                  >
                    Load more
                  </button>
                )}
              </div>
            )}
          </>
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
                    <>
                      {[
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
                      ))}
                    </>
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
};

export default Contacts;
