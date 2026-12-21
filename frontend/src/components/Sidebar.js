import React, { useEffect, useState, useMemo, Suspense } from 'react';
import lazyWithRetry from '../utilis/lazyWithRetry';
import {
  MessageSquareText,
  Bookmark,
  StickyNote,
  FolderOpen,
  Shield,
  ChevronRight,
  Hash,
  Users,
  MessageSquare,
} from "lucide-react";
import Logout from './Logout';
import { useNavigate } from 'react-router-dom';
import { Avatar, SidebarItem } from './ui';
import { loadStatus, PRESENCE_OPTIONS } from '../utilis/userStatus';
import { cleanValue, prettyRole, fullName, jobRole, isSuperAdmin } from '../utilis/format';
import { loadRecent, RECENT_LIMIT, resolveCanonicalId } from '../utilis/recentChats';
import logo_copy2 from '../utilis/Images/logo_copy2.png';
import { useTheme } from '../utilis/theme';

const SharedFiles = lazyWithRetry(() => import('./SharedFiles'));
const ProfilePanel = lazyWithRetry(() => import('./profile/ProfilePanel'));

const Sidebar = ({
  showChannel,
  setShowChat,
  setShowChannel,
  showChat,
  showNote,
  setShowNote,
  extraView,
  setExtraView,
  currentUser,
  contacts,
  userDetails,
  handleCloseChatContainer,
  groupChats,
  handleCloseChannelContainer,
  handleCloseNoteContainer,
  handleShowNote,
  channels = [],
  notifications = [],
  onlineUsers = [],
  currentChat,
  changeChat,
  changeChannel,
  sidebarCollapsed = false,
  onToggleSidebar,
  onExpandSidebar,
}) => {
  const theme = useTheme();
  const [recentItems, setRecentItems] = useState([]);

  const [role, setRole] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [userStatus, setUserStatus] = useState(null);

  useEffect(() => {
    if (userDetails && userDetails.role) {
      setRole(userDetails.role);
    }
  }, [userDetails]);

  useEffect(() => {
    const syncStatus = () => setUserStatus(loadStatus(userDetails?._id));
    syncStatus();
    window.addEventListener("rq-status-changed", syncStatus);
    const interval = setInterval(syncStatus, 60000);
    return () => {
      window.removeEventListener("rq-status-changed", syncStatus);
      clearInterval(interval);
    };
  }, [userDetails?._id]);

  useEffect(() => {
    const uid = userDetails?._id;
    const oid = userDetails?.orgId || "";
    const refreshRecent = () => {
      if (!uid) {
        setRecentItems([]);
        return;
      }
      setRecentItems(loadRecent(uid, oid).slice(0, RECENT_LIMIT));
    };
    refreshRecent();
    window.addEventListener("rq-recent-updated", refreshRecent);
    window.addEventListener("storage", refreshRecent);
    return () => {
      window.removeEventListener("rq-recent-updated", refreshRecent);
      window.removeEventListener("storage", refreshRecent);
    };
  }, [userDetails?._id, userDetails?.orgId]);

  const resolvedRecent = useMemo(() => {
    const contactList = Array.isArray(contacts?.users) ? contacts.users : [];
    const groupList = Array.isArray(groupChats) ? groupChats : [];
    const channelList = Array.isArray(channels) ? channels : [];
    return recentItems.map((entry) => {
      const cid = resolveCanonicalId(
        entry.type,
        entry.id,
        contactList,
        groupList,
        channelList
      );
      if (entry.type === "group") {
        const g = groupList.find((x) => String(x._id) === String(cid));
        return {
          ...entry,
          id: cid,
          name: g?.chatName || entry.name || "Group",
          avatar: g?.profilePic || entry.avatar || "",
          target: g || { _id: cid, chatName: entry.name || "Group", isGroupChat: true },
        };
      }
      if (entry.type === "channel") {
        const ch = channelList.find((x) => String(x._id) === String(cid));
        return {
          ...entry,
          id: cid,
          name: ch?.name || entry.name || "Channel",
          avatar: "",
          target: ch || { _id: cid, name: entry.name || "Channel", isChannel: true },
        };
      }
      const c = contactList.find((x) => String(x._id) === String(cid));
      return {
        ...entry,
        id: cid,
        name: fullName(c) || c?.username || entry.name || "Unknown member",
        avatar: c?.profilePicture || entry.avatar || "",
        target: c || {
          _id: cid,
          username: entry.name || "Unknown member",
          profilePicture: entry.avatar || "",
        },
      };
    });
  }, [recentItems, contacts, groupChats, channels]);

  const unreadCounts = useMemo(() => {
    let dmUnread = 0;
    let groupUnread = 0;
    let channelUnread = 0;
    const byConv = new Map();
    for (const n of notifications || []) {
      if (!n || n.isRead) continue;
      const cid = String(n.conversationId || "");
      if (cid) byConv.set(cid, (byConv.get(cid) || 0) + 1);
      if (n.type === "group" || n.type === "group_voice_call" || n.type === "group_video_call") {
        groupUnread += 1;
      } else if (n.type === "channel") {
        channelUnread += 1;
      } else {
        dmUnread += 1;
      }
    }
    return { dmUnread, groupUnread, channelUnread, byConv };
  }, [notifications]);

  const navigate = useNavigate();
  const handleShowChat = () => {
    setShowChat(true);
    setShowChannel(false);
  };

  const handleShowChannel = () => {
    setShowChat(false);
    setShowChannel(true);
  };

  const displayName = fullName(userDetails) || "User";
  const statusDisplay =
    userStatus && (userStatus.emoji || userStatus.text)
      ? [userStatus.emoji, userStatus.text].filter(Boolean).join(" ")
      : "";
  const presenceColor = userStatus
    ? PRESENCE_OPTIONS.find((p) => p.key === userStatus.presence)?.color
    : undefined;
  const subtitle =
    statusDisplay ||
    jobRole(userDetails) ||
    prettyRole(userDetails?.role);

  const showAdminPanel = isSuperAdmin(userDetails);

  const logoSrc =
    theme === "dark" ? `${process.env.PUBLIC_URL}/white-logo.png` : logo_copy2;

  if (sidebarCollapsed) {
    return (
      <>
        <div className='hidden md:flex flex-col items-center h-full w-full py-3 gap-2 select-none'>
          <img
            src={logoSrc}
            alt="Requin Chat"
            className='h-7 w-7 object-contain shrink-0'
          />

          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Expand sidebar"
            aria-expanded={false}
            title="Expand sidebar (Ctrl+\)"
            className='h-9 w-9 rounded-lg flex items-center justify-center text-rq-muted hover:bg-rq-hover hover:text-rq-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition'
          >
            <ChevronRight size={18} />
          </button>

          <button
            type="button"
            onClick={() => onExpandSidebar?.()}
            aria-label="Files"
            title="Files"
            className='h-9 w-9 rounded-lg flex items-center justify-center text-rq-muted hover:bg-rq-hover hover:text-rq-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition'
          >
            <FolderOpen size={17} />
          </button>

          <div className='w-8 border-t border-rq-line my-0.5' />

          <div className='flex flex-col items-center gap-2 overflow-y-auto rq-scroll py-0.5 w-full'>
            {resolvedRecent.map((item) => {
              const unread = unreadCounts.byConv.get(String(item.id)) || 0;
              const isActive =
                currentChat?._id && String(currentChat._id) === String(item.id);
              const isOnline =
                item.type === "dm" &&
                onlineUsers?.some((u) => u?.userId === item.target?.username);
              return (
                <button
                  key={`${item.type}:${item.id}`}
                  type="button"
                  onClick={() => {
                    if (item.type === "channel") changeChannel?.(item.target);
                    else changeChat?.(item.target);
                  }}
                  title={item.name}
                  aria-label={item.name}
                  className={`relative rounded-full p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition ${
                    isActive ? "ring-2 ring-rq-accent" : "hover:bg-rq-hover"
                  }`}
                >
                  <Avatar
                    src={item.avatar}
                    name={item.name}
                    size={36}
                    online={Boolean(isOnline)}
                  />
                  {unread > 0 && (
                    <span
                      className='absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rq-accent text-white text-[10px] font-bold flex items-center justify-center'
                    >
                      {unread > 99 ? "99+" : unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className='w-8 border-t border-rq-line my-0.5' />

          <div className='flex flex-col items-center gap-1'>
            {[
              {
                key: "channels",
                label: "Channels",
                icon: Hash,
                unread: unreadCounts.channelUnread,
              },
              {
                key: "groups",
                label: "Groups",
                icon: Users,
                unread: unreadCounts.groupUnread,
              },
              {
                key: "dms",
                label: "Direct Messages",
                icon: MessageSquare,
                unread: unreadCounts.dmUnread,
              },
            ].map((sec) => {
              const Icon = sec.icon;
              return (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => onExpandSidebar?.()}
                  aria-label={sec.label}
                  title={sec.label}
                  className='relative h-9 w-9 rounded-lg flex items-center justify-center text-rq-muted hover:bg-rq-hover hover:text-rq-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition'
                >
                  <Icon size={17} />
                  {sec.unread > 0 && (
                    <span className='absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rq-accent' />
                  )}
                </button>
              );
            })}
          </div>

          <div className='mt-auto pt-2 border-t border-rq-line w-full flex flex-col items-center'>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              aria-label={displayName}
              title={displayName}
              className='rounded-full p-0.5 hover:bg-rq-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition'
            >
              <Avatar
                src={userDetails?.profilePicture}
                name={displayName}
                size={34}
                online={true}
                dotColor={presenceColor}
              />
            </button>
          </div>
        </div>

        {profileOpen && (
          <Suspense fallback={null}>
            <ProfilePanel
              open={profileOpen}
              onClose={() => setProfileOpen(false)}
              user={userDetails}
            />
          </Suspense>
        )}
      </>
    );
  }

  return (
    <div className='contents'>
      <div className='w-full bg-rq-sidebar border-b border-rq-line px-2 py-2 flex flex-col gap-0.5 shrink-0'>
        <SidebarItem
          icon={MessageSquareText}
          label="Threads"
          active={!showNote && extraView === "threads"}
          onClick={() => {
            setExtraView?.((prev) => (prev === "threads" ? null : "threads"));
            setShowNote?.(false);
          }}
        />
        <SidebarItem
          icon={Bookmark}
          label="Saved items"
          active={!showNote && extraView === "saved"}
          onClick={() => {
            setExtraView?.((prev) => (prev === "saved" ? null : "saved"));
            setShowNote?.(false);
          }}
        />
        <SidebarItem
          icon={StickyNote}
          label="Notes"
          active={Boolean(showNote)}
          onClick={() => {
            handleShowNote?.();
            handleCloseNoteContainer?.();
          }}
        />
        <div className='relative overflow-hidden h-9 px-3 rounded-lg flex items-center gap-3 text-rq-muted hover:bg-rq-hover hover:text-rq-text transition duration-150 cursor-pointer'>
          <FolderOpen size={16} className='shrink-0' />
          <span className='text-sm flex-1 truncate'>Files</span>
          <div className='rq-files-trigger'>
            <Suspense fallback={null}>
              <SharedFiles currentUser={currentUser} userDetails={userDetails} contacts={contacts} />
            </Suspense>
          </div>
        </div>
        {showAdminPanel && (
          <SidebarItem
            icon={Shield}
            label="Admin panel"
            active={!showNote && extraView === "admin"}
            onClick={() => {
              setExtraView?.((prev) => (prev === "admin" ? null : "admin"));
              setShowNote?.(false);
            }}
          />
        )}
      </div>

      <div className='mt-auto order-last w-full bg-rq-sidebar border-t border-rq-line flex items-center gap-2.5 px-3 py-2.5 shrink-0'>
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          className='min-w-0 flex-1 flex items-center gap-2.5 rounded-lg p-1 -m-1 text-left hover:bg-rq-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition'
        >
          <Avatar
            src={userDetails?.profilePicture}
            name={displayName}
            size={34}
            online={true}
            dotColor={presenceColor}
          />
          <div className='min-w-0 flex-1'>
            <p className='text-sm font-medium text-rq-text truncate'>{displayName}</p>
            {subtitle && (
              <p className='text-xs text-rq-muted truncate'>{subtitle}</p>
            )}
          </div>
        </button>
        <div
          title="Logout"
          className='rq-logout-wrap ml-auto shrink-0 rounded-lg p-2 text-rq-muted hover:bg-rq-hover hover:text-rq-danger transition duration-150 flex items-center justify-center'
        >
          <Logout />
        </div>
      </div>

      {profileOpen && (
        <Suspense fallback={null}>
          <ProfilePanel
            open={profileOpen}
            onClose={() => setProfileOpen(false)}
            user={userDetails}
          />
        </Suspense>
      )}
    </div>
  );
};

export default React.memo(Sidebar);
