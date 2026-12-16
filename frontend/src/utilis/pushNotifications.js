import axios from "axios";
import {
  vapidPublicKeyRoute,
  pushSubscribeRoute,
  pushUnsubscribeRoute,
} from "./APIRoutes";

const PUSH_PREF_KEY = "rq-push-enabled";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported() {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function getPermissionStatus() {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export function isPushUserEnabled() {
  try {
    return localStorage.getItem(PUSH_PREF_KEY) !== "false";
  } catch {
    return true;
  }
}

export async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.register("/sw.js");
    return registration;
  } catch (err) {
    console.error("Service Worker registration failed:", err.message);
    return null;
  }
}

export async function subscribeToWebPush() {
  if (!isPushSupported()) {
    return { ok: false, reason: "unsupported" };
  }

  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    return { ok: false, reason: permission };
  }

  try {
    localStorage.setItem(PUSH_PREF_KEY, "true");
  } catch {
    // ignore
  }

  const registration = await registerServiceWorker();
  if (!registration) {
    return { ok: false, reason: "sw_failed" };
  }

  try {
    const keyRes = await axios.get(vapidPublicKeyRoute);
    const publicKey = keyRes.data?.publicKey;
    if (!keyRes.data?.enabled || !publicKey) {
      return { ok: true, pushActive: false };
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    await axios.post(pushSubscribeRoute, {
      subscription: subscription.toJSON(),
    });
    return { ok: true, pushActive: true };
  } catch (err) {
    console.error("Web Push subscribe failed:", err?.message);
    return { ok: false, reason: "subscribe_failed" };
  }
}

export async function unsubscribeFromWebPush() {
  try {
    localStorage.setItem(PUSH_PREF_KEY, "false");
  } catch {
    // ignore
  }

  if (!isPushSupported()) return true;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/sw.js");
    const subscription = await registration?.pushManager?.getSubscription();
    if (subscription) {
      await axios
        .post(pushUnsubscribeRoute, { endpoint: subscription.endpoint })
        .catch(() => {});
      await subscription.unsubscribe();
    }
    return true;
  } catch {
    return false;
  }
}

export async function syncExistingPushSubscription() {
  if (!isPushSupported()) return;
  if (Notification.permission !== "granted" || !isPushUserEnabled()) return;

  const registration = await registerServiceWorker();
  if (!registration) return;

  try {
    const keyRes = await axios.get(vapidPublicKeyRoute);
    const publicKey = keyRes.data?.publicKey;
    if (!keyRes.data?.enabled || !publicKey) return;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    await axios.post(pushSubscribeRoute, {
      subscription: subscription.toJSON(),
    });
  } catch {
    // Silent background sync
  }
}

export async function showForegroundSystemNotification({
  title,
  body,
  icon,
  tag,
  data,
  onClick,
}) {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    Notification.permission !== "granted" ||
    !isPushUserEnabled()
  ) {
    return false;
  }

  const notifTitle = title || "Requin Chat";
  const notifOptions = {
    body: body || "New notification",
    icon: icon || "/favicon.ico",
    badge: "/favicon.ico",
    tag: tag || undefined,
    renotify: Boolean(tag),
    silent: false,
    data: data || {},
  };

  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      if (registration && typeof registration.showNotification === "function") {
        await registration.showNotification(notifTitle, notifOptions);
        return true;
      }
    }
  } catch {
    // Fall back to Window Notification constructor below
  }

  try {
    const notif = new Notification(notifTitle, notifOptions);
    notif.onclick = () => {
      window.focus();
      onClick?.();
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}
