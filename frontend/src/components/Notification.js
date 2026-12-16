import React, { useState, useMemo } from 'react';
import { Bell, BellRing, BellOff, Volume2, VolumeX } from "lucide-react";
import moment from "moment";
import { Avatar, EmptyState, ModalShell, Spinner } from './ui';
import {
  isPushSupported,
  getPermissionStatus,
  isPushUserEnabled,
  subscribeToWebPush,
  unsubscribeFromWebPush,
} from '../utilis/pushNotifications';
import {
  isSoundEnabled,
  setSoundEnabled,
  unlockNotificationAudio,
} from '../utilis/notificationSound';

const Notification = ({
  notifications = [],
  markAllNotificationsAsRead,
  onSelectNotification,
}) => {
  const [modal, setModal] = useState(false);
  const [permStatus, setPermStatus] = useState(() => getPermissionStatus());
  const [pushEnabled, setPushEnabled] = useState(() => isPushUserEnabled());
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [togglingPush, setTogglingPush] = useState(false);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) {
      unlockNotificationAudio();
    }
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const handleTogglePush = async () => {
    if (togglingPush) return;
    setTogglingPush(true);
    try {
      if (permStatus === "granted" && pushEnabled) {
        await unsubscribeFromWebPush();
        setPushEnabled(false);
      } else {
        const res = await subscribeToWebPush();
        setPermStatus(getPermissionStatus());
        if (res.ok) {
          setPushEnabled(true);
        }
      }
    } finally {
      setTogglingPush(false);
    }
  };

  const handleNotificationClick = (n) => {
    onSelectNotification?.(n);
    setModal(false);
  };

  return (
    <>
      <button
        type="button"
        className='relative inline-flex items-center justify-center rounded-lg p-2 text-rq-muted hover:bg-rq-hover hover:text-rq-text transition duration-150'
        onClick={() => {
          setPermStatus(getPermissionStatus());
          setPushEnabled(isPushUserEnabled());
          setSoundOn(isSoundEnabled());
          setModal(true);
        }}
        aria-label="Notifications"
        title="Notifications"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 bg-rq-danger text-white text-[10px] font-semibold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      <ModalShell
        open={modal}
        onClose={() => setModal(false)}
        title="Notifications"
        width="max-w-md"
        footer={
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              {isPushSupported() ? (
                permStatus === "denied" ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-rq-muted">
                    <BellOff size={13} />
                    <span>Browser notifications blocked</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={togglingPush}
                    onClick={handleTogglePush}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-rq-muted hover:text-rq-text transition disabled:opacity-50"
                  >
                    {togglingPush ? (
                      <Spinner size={12} />
                    ) : permStatus === "granted" && pushEnabled ? (
                      <BellRing size={13} className="text-rq-accent" />
                    ) : (
                      <Bell size={13} />
                    )}
                    <span>
                      {permStatus === "granted" && pushEnabled
                        ? "Push alerts on"
                        : "Enable push alerts"}
                    </span>
                  </button>
                )
              ) : null}

              <button
                type="button"
                onClick={handleToggleSound}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-rq-muted hover:text-rq-text transition"
                title={soundOn ? "Mute notification sound" : "Unmute notification sound"}
              >
                {soundOn ? (
                  <Volume2 size={13} className="text-rq-accent" />
                ) : (
                  <VolumeX size={13} />
                )}
                <span>{soundOn ? "Sound on" : "Sound muted"}</span>
              </button>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                className="text-xs font-medium text-rq-accent hover:underline cursor-pointer"
                onClick={() => markAllNotificationsAsRead?.(notifications)}
              >
                Mark all as read
              </button>
            )}
          </div>
        }
      >
        {notifications.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="You're all caught up"
            hint="No notifications yet"
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            {notifications.map((n, i) => {
              const preview =
                n.preview || (n.msg === "undefined" ? "File received" : n.msg) || "New notification";
              const timestamp = n.createdAt || n.date;
              const contextLabel =
                n.type === "group" ||
                n.type === "group_voice_call" ||
                n.type === "group_video_call"
                  ? `in ${n.conversationName || "group"}`
                  : n.type === "channel"
                  ? `in #${n.conversationName || "channel"}`
                  : "";

              return (
                <button
                  type="button"
                  key={n._id || i}
                  onClick={() => handleNotificationClick(n)}
                  className={`w-full text-left rounded-lg p-2.5 hover:bg-rq-hover flex items-start gap-3 transition ${
                    !n.isRead ? "bg-rq-elevated" : ""
                  }`}
                >
                  <Avatar
                    src={n.senderAvatar}
                    name={n.senderName || ""}
                    size={32}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-rq-text leading-snug">
                      <span className="font-semibold">{n.senderName}</span>
                      {contextLabel && (
                        <span className="text-rq-muted"> {contextLabel}</span>
                      )}
                      {": "}
                      <span className={n.isRead ? "text-rq-muted" : "text-rq-text"}>
                        {preview}
                      </span>
                    </div>
                    <span className="text-[11px] text-rq-faint">
                      {timestamp ? moment(timestamp).calendar() : ""}
                    </span>
                  </div>
                  {!n.isRead && (
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rq-accent"
                      aria-label="Unread"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </ModalShell>
    </>
  );
};

export default Notification;
