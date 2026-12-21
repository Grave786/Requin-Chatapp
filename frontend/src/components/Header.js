import React from 'react';
import { RefreshCw, ChevronLeft } from 'lucide-react';
import Notification from './Notification';
import Search from './Search';
import Profile from '../pages/Profile';
import logo_copy2 from "../utilis/Images/logo_copy2.png";
import { useTheme } from '../utilis/theme';
import { ThemeToggle, IconButton } from './ui';

const Header = ({
  currentChat,
  socket,
  contacts,
  currentUser,
  userDetails,
  changeChat,
  notifications = [],
  onMarkAllAsRead,
  onSelectNotification,
  onRefresh,
  isRefreshing,
  onToggleSidebar,
  sidebarCollapsed = false,
}) => {
  const theme = useTheme();
  const logoSrc =
    theme === "dark" ? `${process.env.PUBLIC_URL}/white-logo.png` : logo_copy2;

  return (
    <div className='w-full bg-rq-sidebar border-b border-rq-line px-3 py-3 flex flex-col gap-2.5 z-40'>
      {/* Row 1: Logo + Actions */}
      <div className='flex items-center justify-between gap-2'>
        <img src={logoSrc} alt="Logo" className='h-8 w-auto object-contain' />
        <div className='flex items-center gap-1'>
          {onRefresh && (
            <IconButton
              icon={RefreshCw}
              label="Refresh chats"
              onClick={onRefresh}
              disabled={isRefreshing}
              className={isRefreshing ? "animate-spin text-rq-accent" : ""}
            />
          )}
          <Notification
            notifications={notifications}
            markAllNotificationsAsRead={onMarkAllAsRead}
            onSelectNotification={onSelectNotification}
            contacts={contacts}
            currentUser={currentUser}
          />
          <ThemeToggle />
          <Profile currentUser={currentUser} userDetails={userDetails} />
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!sidebarCollapsed}
              title="Collapse sidebar (Ctrl+\)"
              className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-lg text-rq-muted hover:bg-rq-hover hover:text-rq-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition"
            >
              <ChevronLeft size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Search */}
      <div className='w-full'>
        <Search contacts={contacts} changeChat={changeChat} currentUser={currentUser} />
      </div>
    </div>
  );
}

export default React.memo(Header);
