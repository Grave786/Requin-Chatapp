import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { registerDeviceApi, unregisterDeviceApi } from "../api/devices";
import { getNotifications, PUSH_ENABLED } from "../config/features";

export { getNotifications, PUSH_ENABLED };

const DEVICE_ID_KEY = "requin:push:deviceId";
const LAST_TOKEN_KEY = "requin:push:lastToken";
const LAST_REG_AT_KEY = "requin:push:lastRegAt";
const ASKED_PERM_KEY = "requin:push:askedPerm";
const REG_TTL_MS = 24 * 60 * 60 * 1000;

export function isExpoGo() {
  return Constants?.executionEnvironment === "storeClient";
}

export function isPushNotificationsAvailable() {
  return PUSH_ENABLED && Boolean(getNotifications());
}

let channelsReady = false;

export async function setupNotificationChannels() {
  if (!PUSH_ENABLED || Platform.OS !== "android" || channelsReady) return;
  const Notifications = getNotifications();
  if (!Notifications) return;
  channelsReady = true;
  try {
    await Notifications.setNotificationChannelAsync("messages", {
      name: "Messages",
      importance: Notifications.AndroidImportance.HIGH,
      enableVibrate: true,
      vibrationPattern: [0, 250, 200, 250],
      enableLights: true,
      lightColor: "#00A884",
    });

    await Notifications.setNotificationChannelAsync("calls", {
      name: "Calls",
      importance: Notifications.AndroidImportance.MAX,
      sound: "ringtone.mp3",
      enableVibrate: true,
      vibrationPattern: [0, 800, 500, 800, 500, 800],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: true,
    });
  } catch {
    // non-fatal
  }
}

export async function getDeviceId() {
  try {
    const existing = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const generated = `dev-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 10)}`;
    await AsyncStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `dev-ephemeral-${Date.now().toString(36)}`;
  }
}

export async function getNotificationPermissionStatus() {
  if (!PUSH_ENABLED) {
    return { status: "unsupported", granted: false, canAskAgain: false };
  }
  const Notifications = getNotifications();
  if (!Notifications) {
    return { status: "unsupported", granted: false, canAskAgain: false };
  }
  try {
    return await Notifications.getPermissionsAsync();
  } catch {
    return { status: "undetermined", granted: false, canAskAgain: true };
  }
}

export async function ensurePermission() {
  if (!PUSH_ENABLED) {
    return { status: "unsupported", granted: false, canAskAgain: false };
  }
  const Notifications = getNotifications();
  if (!Notifications) {
    return { status: "unsupported", granted: false, canAskAgain: false };
  }
  try {
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return cur;
    if (cur.canAskAgain === false) return cur;
    return await Notifications.requestPermissionsAsync();
  } catch {
    return { status: "denied", granted: false, canAskAgain: false };
  }
}

export async function hasAskedNotificationPermission() {
  try {
    const val = await AsyncStorage.getItem(ASKED_PERM_KEY);
    return val === "1";
  } catch {
    return false;
  }
}

export async function markNotificationPermissionAsked() {
  try {
    await AsyncStorage.setItem(ASKED_PERM_KEY, "1");
  } catch {
    // ignore
  }
}

export async function registerDevice({ force = false, explicitToken = "" } = {}) {
  if (!PUSH_ENABLED || Platform.OS !== "android") return false;
  const Notifications = getNotifications();
  if (!Notifications) return false;
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return false;

    const [deviceId, lastToken, lastRegRaw] = await Promise.all([
      getDeviceId(),
      AsyncStorage.getItem(LAST_TOKEN_KEY),
      AsyncStorage.getItem(LAST_REG_AT_KEY),
    ]);

    const tokenRes = explicitToken
      ? { data: explicitToken }
      : await Notifications.getDevicePushTokenAsync();
    const fcmToken =
      typeof tokenRes?.data === "string" ? tokenRes.data.trim() : "";
    if (!fcmToken) return false;

    const lastRegAt = Number(lastRegRaw || 0);
    const within24h =
      lastRegAt > 0 && Date.now() - lastRegAt < REG_TTL_MS && lastToken === fcmToken;
    if (!force && within24h) {
      return true;
    }

    const appVersion = String(
      Constants?.expoConfig?.version || Constants?.manifest2?.extra?.expoClient?.version || "1.0.0"
    );

    await registerDeviceApi({
      token: fcmToken,
      deviceId,
      platform: "android",
      appVersion,
    });

    await Promise.all([
      AsyncStorage.setItem(LAST_TOKEN_KEY, fcmToken),
      AsyncStorage.setItem(LAST_REG_AT_KEY, String(Date.now())),
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function unregisterDevice() {
  if (!PUSH_ENABLED) return;
  try {
    const lastToken = await AsyncStorage.getItem(LAST_TOKEN_KEY);
    if (!lastToken) return;
    await unregisterDeviceApi({ token: lastToken });
    await AsyncStorage.multiRemove([LAST_TOKEN_KEY, LAST_REG_AT_KEY]);
  } catch {
    // best effort
  }
}

export async function dismissConversationNotifications(conversationId) {
  if (!PUSH_ENABLED) return;
  const Notifications = getNotifications();
  const cid = String(conversationId || "").trim();
  if (!Notifications || !cid) return;
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    for (const item of presented || []) {
      const dataCid = String(item?.request?.content?.data?.conversationId || "");
      const notifId = item?.request?.identifier;
      if (dataCid && dataCid === cid && notifId) {
        await Notifications.dismissNotificationAsync(notifId).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}
