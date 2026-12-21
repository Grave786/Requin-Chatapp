import React, { useEffect, useState, Suspense } from 'react';
import lazyWithRetry from '../utilis/lazyWithRetry';
import { MessageSquareText, Bookmark, StickyNote, FolderOpen, Shield } from "lucide-react";
import Logout from './Logout';
import { useNavigate } from 'react-router-dom';
import { Avatar, SidebarItem } from './ui';
import { loadStatus, PRESENCE_OPTIONS } from '../utilis/userStatus';
import { cleanValue, prettyRole, fullName, jobRole } from '../utilis/format';

const SharedFiles = lazyWithRetry(() => import('./SharedFiles'));
const ProfilePanel = lazyWithRetry(() => import('./profile/ProfilePanel'));

const Sidebar = ({ showChannel, setShowChat, setShowChannel, showChat, showNote, setShowNote, extraView, setExtraView, currentUser, contacts, userDetails, handleCloseChatContainer, groupChats, handleCloseChannelContainer, handleCloseNoteContainer, handleShowNote }) => {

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
    const perms = Array.isArray(userDetails?.permissions) ? userDetails.permissions : [];
  const canOpenAdminPanel =
    role === "admin" ||
    userDetails?.role === "admin" ||
    userDetails?.appRole === "admin" ||
    userDetails?.appRole === "super_admin" ||
    userDetails?.globalRole === "super_admin" ||
    perms.includes("*") ||
    perms.includes("chat:users:view");

  return () => {
      window.removeEventListener("rq-status-changed", syncStatus);
      clearInterval(interval);
    };
  }, [userDetails?._id]);

  const handleShowChat = () => {
    setShowChat(true)
    setShowChannel(false)
  }

  const handleShowChannel = () => {
    setShowChat(false)
    setShowChannel(true)
  }
  const navigate = useNavigate()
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

  const perms = Array.isArray(userDetails?.permissions) ? userDetails.permissions : [];
  const canOpenAdminPanel =
    role === "admin" ||
    userDetails?.role === "admin" ||
    userDetails?.appRole === "admin" ||
    userDetails?.appRole === "super_admin" ||
    userDetails?.globalRole === "super_admin" ||
    perms.includes("*") ||
    perms.includes("chat:users:view");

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
        {canOpenAdminPanel && (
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
