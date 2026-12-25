import { useEffect, useState } from "react";
import { getNotifications, PUSH_ENABLED } from "../config/features";

let totalUnread = 0;
const unreadListeners = new Set();
const bannerListeners = new Set();

export function getTotalUnread() {
  return totalUnread;
}

export function setTotalUnread(nextCount) {
  const safe = Math.max(0, Math.floor(Number(nextCount || 0)));
  if (safe === totalUnread) return;
  totalUnread = safe;
  for (const fn of unreadListeners) {
    try {
      fn(totalUnread);
    } catch {
      // ignore
    }
  }
  if (PUSH_ENABLED) {
    try {
      const Notifications = getNotifications();
      Notifications?.setBadgeCountAsync?.(totalUnread)?.catch?.(() => {});
    } catch {
      // ignore if unsupported
    }
  }
}

export function subscribe(fn) {
  if (typeof fn !== "function") return () => {};
  unreadListeners.add(fn);
  return () => {
    unreadListeners.delete(fn);
  };
}

export function useUnreadTotal() {
  const [count, setCount] = useState(totalUnread);
  useEffect(() => {
    setCount(totalUnread);
    return subscribe(setCount);
  }, []);
  return count;
}

const scheduleBannerNotify =
  typeof queueMicrotask === "function"
    ? queueMicrotask
    : (cb) => Promise.resolve().then(cb);

export function publishInAppBanner(payload) {
  if (!payload) return;
  scheduleBannerNotify(() => {
    for (const fn of bannerListeners) {
      try {
        fn(payload);
      } catch {
        // ignore
      }
    }
  });
}

export function subscribeInAppBanner(fn) {
  if (typeof fn !== "function") return () => {};
  bannerListeners.add(fn);
  return () => {
    bannerListeners.delete(fn);
  };
}
