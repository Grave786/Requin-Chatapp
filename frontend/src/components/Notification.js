import React, { useState, useMemo, useEffect } from 'react';
import { Bell, BellRing, BellOff, Volume2, VolumeX, Trash2, X } from "lucide-react";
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
  currentUser,
}) => {
  const [modal, setModal] = useState(false);
  const [permStatus, setPermStatus] = useState(() => getPermissionStatus());
  const [pushEnabled, setPushEnabled] = useState(() => isPushUserEnabled());
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [togglingPush, setTogglingPush] = useState(false);

  const storageSuffix = currentUser ? String(currentUser) : "default";
  const clearedAtKey = `rq-notif-cleared-at-${storageSuffix}`;
  const clearedIdsKey = `rq-notif-cleared-ids-${storageSuffix}`;

  const [clearedAt, setClearedAt] = useState(() => {
    try {
      return Number(localStorage.getItem(clearedAtKey)) || 0;
    } catch {
      return 0;
    }
  });
  const [clearedIds, setClearedIds] = useState(() => {
    try {
      const raw = localStorage.getItem(clearedIdsKey);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.map(String) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      setClearedAt(Number(localStorage.getItem(clearedAtKey)) || 0);
      const raw = localStorage.getItem(clearedIdsKey);
      const arr = raw ? JSON.parse(raw) : [];
      setClearedIds(Array.isArray(arr) ? arr.map(String) : []);
    } catch {
      setClearedAt(0);
      setClearedIds([]);
    }
  }, [clearedAtKey, clearedIdsKey]);

  const clearedIdSet = useMemo(() => new Set(clearedIds), [clearedIds]);

  const visibleNotifications = useMemo(() => {
    return notifications.filter((n) => {
      const nid = String(n._id || "");
      if (nid && clearedIdSet.has(nid)) return false;
      const ts = new Date(n.createdAt || n.date || 0).getTime();
      if (clearedAt && Number.isFinite(ts) && ts > 0 && ts <= clearedAt) {
        return false;
      }
      return true;
    });
  }, [notifications, clearedAt, clearedIdSet]);

  const handleClearAll = () => {
    const now = Date.now();
    const ids = notifications.map((n) => String(n._id || "")).filter(Boolean);
    setClearedAt(now);
    setClearedIds((prev) => {
      const merged = Array.from(new Set([...prev, ...ids])).slice(-200);
      try {
        localStorage.setItem(clearedIdsKey, JSON.stringify(merged));
      } catch {
        // ignore storage errors
      }
      return merged;
    });
    try {
      localStorage.setItem(clearedAtKey, String(now));
    } catch {
      // ignore storage errors
    }
    markAllNotificationsAsRead?.(visibleNotifications);
  };

  const handleDismissOne = (e, notifId) => {
    e.stopPropagation();
    const idStr = String(notifId || "");
    if (!idStr) return;
    setClearedIds((prev) => {
      const next = Array.from(new Set([...prev, idStr])).slice(-200);
      try {
        localStorage.setItem(clearedIdsKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) {
      unlockNotificationAudio();
    }
  };

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !n.isRead).length,
    [visibleNotifications]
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
                onClick={() => markAllNotificationsAsRead?.(visibleNotifications)}
              >
                Mark all as read
              </button>
            )}
          </div>
        }
      >
        {visibleNotifications.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="You're all caught up"
            hint="No new notifications"
          />
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-1 pb-1 border-b border-rq-line">
              <span className="text-xs text-rq-muted">
                {visibleNotifications.length}{" "}
                {visibleNotifications.length === 1 ? "notification" : "notifications"}
              </span>
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-rq-muted hover:text-rq-danger transition cursor-pointer"
              >
                <Trash2 size={12} />
                <span>Clear all</span>
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              {visibleNotifications.map((n, i) => {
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
                  <div
                    key={n._id || i}
                    className={`group w-full rounded-lg p-2.5 hover:bg-rq-hover flex items-start gap-3 transition ${
                      !n.isRead ? "bg-rq-elevated" : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleNotificationClick(n)}
                      className="flex items-start gap-3 min-w-0 flex-1 text-left"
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
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                      {!n.isRead && (
                        <span
                          className="h-2 w-2 rounded-full bg-rq-accent"
                          aria-label="Unread"
                        />
                      )}
                      {n._id && (
                        <button
                          type="button"
                          onClick={(e) => handleDismissOne(e, n._id)}
                          aria-label="Dismiss notification"
                          title="Dismiss"
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-rq-faint hover:text-rq-text hover:bg-rq-elevated transition"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </ModalShell>
    </>
  );
};

export default Notification;
