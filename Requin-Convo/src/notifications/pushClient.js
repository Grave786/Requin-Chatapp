import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { registerDeviceApi, unregisterDeviceApi } from "../api/devices";
import { getNotifications, PUSH_ENABLED } from "../config/features";
import { getBackgroundCapabilities } from "./backgroundTask";
import { ensureMessageChannel, MESSAGE_CHANNEL_ID } from "./messageNotifications";
import { ensureIncomingCallChannel } from "../calls/callNotifications";
import { appendDiagLog } from "./diagnosticsLog";

export { getNotifications, PUSH_ENABLED };

const DEVICE_ID_KEY = "requin:push:deviceId";
const LAST_TOKEN_KEY = "requin:push:lastToken";
const LAST_REG_USER_KEY = "requin:push:lastRegisteredUserId";
const REG_AT_PREFIX = "requin:push:regAt:";
const ASKED_PERM_KEY = "requin:push:askedPerm";
const REG_TTL_MS = 6 * 60 * 60 * 1000;
const RETRY_DELAYS_MS = [2000, 6000, 15000];

let pendingRetryForUser = "";

function getRegAtKey(userId, deviceId) {
  return `${REG_AT_PREFIX}${String(userId || "").trim()}:${String(deviceId || "").trim()}`;
}

export function isExpoGo() {
  return (
    Constants?.executionEnvironment === "storeClient" ||
    Constants?.appOwnership === "expo"
  );
}

export function isPushNotificationsAvailable() {
  return PUSH_ENABLED && Boolean(getNotifications());
}

function logPushDev(msg) {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.log(`[push] ${msg}`);
  }
}

let channelsReady = false;

export async function setupNotificationChannels() {
  if (!PUSH_ENABLED || Platform.OS !== "android" || channelsReady) return;
  const Notifications = getNotifications();
  if (!Notifications) return;
  try {
    await ensureMessageChannel();
    await ensureIncomingCallChannel();

    await Notifications.setNotificationChannelAsync("calls_v2", {
      name: "Calls",
      importance: Notifications.AndroidImportance.MAX,
      enableVibrate: true,
      vibrationPattern: [0, 800, 400, 800, 400, 800],
      enableLights: true,
      lightColor: "#00A884",
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
    });
    channelsReady = true;
    logPushDev("channels ready");
  } catch (err) {
    console.warn("[push] setupNotificationChannels failed:", err?.name, err?.message);
  }
}

export async function scheduleLocalTestNotification() {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  await setupNotificationChannels();
  const triggerType =
    Notifications.SchedulableTriggerInputTypes?.TIME_INTERVAL || "timeInterval";
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Requin Chat",
      body: "Local test notification",
      sound: true,
      data: { type: "test" },
    },
    trigger: {
      type: triggerType,
      seconds: 3,
      channelId: MESSAGE_CHANNEL_ID,
    },
  });
  return true;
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
  const Notifications = getNotifications();
  if (!Notifications) {
    return { status: "undetermined", granted: false, canAskAgain: false };
  }
  try {
    return await Notifications.getPermissionsAsync();
  } catch {
    return { status: "undetermined", granted: false, canAskAgain: true };
  }
}

export async function ensurePermission() {
  const Notifications = getNotifications();
  if (!Notifications) {
    logPushDev("permission=denied");
    return { status: "denied", granted: false, canAskAgain: false };
  }
  try {
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) {
      logPushDev("permission=granted");
      return cur;
    }
    if (cur.canAskAgain === false) {
      logPushDev(`permission=${cur.status || "denied"}`);
      return cur;
    }
    const req = await Notifications.requestPermissionsAsync();
    logPushDev(`permission=${req?.status || (req?.granted ? "granted" : "denied")}`);
    return req;
  } catch {
    logPushDev("permission=denied");
    return { status: "denied", granted: false, canAskAgain: false };
  }
}

export async function hasLocalPushToken() {
  const Notifications = getNotifications();
  if (!Notifications || Platform.OS !== "android") return false;
  try {
    const cached = await AsyncStorage.getItem(LAST_TOKEN_KEY);
    if (cached && cached.length >= 10) return true;
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return false;
    const tokenRes = await Notifications.getDevicePushTokenAsync();
    return Boolean(typeof tokenRes?.data === "string" && tokenRes.data.trim());
  } catch {
    return false;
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

export function hasPendingRegistrationRetry(userId) {
  const uid = String(userId || "").trim();
  return Boolean(uid && pendingRetryForUser === uid);
}

export async function getLastRegistrationAt(userId) {
  try {
    const uid = String(userId || "").trim();
    if (!uid) return 0;
    const deviceId = await getDeviceId();
    const raw = await AsyncStorage.getItem(getRegAtKey(uid, deviceId));
    const ts = Number(raw || 0);
    return Number.isFinite(ts) ? ts : 0;
  } catch {
    return 0;
  }
}

export async function clearRegistrationState(userId = "") {
  pendingRetryForUser = "";
  try {
    const uid = String(userId || "").trim();
    const keys = [LAST_REG_USER_KEY];
    if (uid) {
      const deviceId = await getDeviceId();
      keys.push(getRegAtKey(uid, deviceId));
    } else {
      const allKeys = await AsyncStorage.getAllKeys();
      for (const k of allKeys || []) {
        if (String(k).startsWith(REG_AT_PREFIX)) keys.push(k);
      }
    }
    await AsyncStorage.multiRemove(keys);
  } catch {
    // ignore
  }
}

export async function registerDevice({
  userId = "",
  trigger = "manual",
  force = false,
  explicitToken = "",
} = {}) {
  const Notifications = getNotifications();
  if (!Notifications || Platform.OS !== "android") {
    logPushDev("register skipped reason=unsupported");
    return false;
  }
  const uid = String(userId || "").trim();
  if (!uid) {
    logPushDev("register skipped reason=no-session");
    return false;
  }
  try {
    await setupNotificationChannels();
    const perm = await Notifications.getPermissionsAsync();
    logPushDev(`permission=${perm?.status || (perm?.granted ? "granted" : "undetermined")}`);

    const [deviceId, lastRegUser, lastToken] = await Promise.all([
      getDeviceId(),
      AsyncStorage.getItem(LAST_REG_USER_KEY),
      AsyncStorage.getItem(LAST_TOKEN_KEY),
    ]);
    const regKey = getRegAtKey(uid, deviceId);
    const lastRegRaw = await AsyncStorage.getItem(regKey);

    const tokenRes = explicitToken
      ? { data: explicitToken }
      : await Notifications.getDevicePushTokenAsync();
    const fcmToken =
      typeof tokenRes?.data === "string" ? tokenRes.data.trim() : "";
    if (!fcmToken) {
      pendingRetryForUser = uid;
      logPushDev(`register trigger=${trigger} result=failed status=0`);
      return false;
    }
    logPushDev("token obtained");

    const userChanged = Boolean(uid && lastRegUser !== uid);
    if (userChanged) {
      logPushDev("register forced user-changed");
    }
    if (trigger === "tokenRefresh" && !userChanged && lastToken && lastToken === fcmToken) {
      logPushDev("register skipped reason=token-unchanged");
      return true;
    }
    const effectiveTrigger = userChanged ? "userChanged" : trigger;
    const lastRegAt = Number(lastRegRaw || 0);
    const within6h =
      lastRegAt > 0 && Date.now() - lastRegAt < REG_TTL_MS && lastToken === fcmToken;

    if (!force && !userChanged && !explicitToken && pendingRetryForUser !== uid && within6h) {
      logPushDev("register skipped reason=throttled");
      return true;
    }

    const appVersion = String(
      Constants?.expoConfig?.version || Constants?.manifest2?.extra?.expoClient?.version || "1.0.0"
    );
    const capabilities = getBackgroundCapabilities();
    if (typeof __DEV__ !== "undefined" && __DEV__) {
      console.log(
        `[bgpush] capabilities data=${Boolean(capabilities.dataMessages)} callUi=${Boolean(capabilities.callUi)}`
      );
    }

    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
      try {
        await registerDeviceApi({
          token: fcmToken,
          deviceId,
          platform: "android",
          appVersion,
          capabilities,
        });
        pendingRetryForUser = "";
        await Promise.all([
          AsyncStorage.setItem(LAST_TOKEN_KEY, fcmToken),
          AsyncStorage.setItem(LAST_REG_USER_KEY, uid),
          AsyncStorage.setItem(regKey, String(Date.now())),
        ]);
        logPushDev(`register trigger=${effectiveTrigger} result=ok`);
        appendDiagLog({
          source: "register",
          event: "device-registered",
          type: effectiveTrigger,
          ok: true,
        });
        return true;
      } catch (err) {
        const status = err?.response?.status ?? 0;
        logPushDev(`register trigger=${effectiveTrigger} result=failed status=${status}`);
        appendDiagLog({
          source: "register",
          event: "device-register-failed",
          type: effectiveTrigger,
          ok: false,
          detail: `status=${status} ${err?.message || ""}`,
        });
        if (attempt < RETRY_DELAYS_MS.length) {
          await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
        }
      }
    }
    pendingRetryForUser = uid;
    return false;
  } catch {
    pendingRetryForUser = uid;
    return false;
  }
}

export async function unregisterDevice(userId = "") {
  try {
    const lastToken = await AsyncStorage.getItem(LAST_TOKEN_KEY);
    if (lastToken) {
      await unregisterDeviceApi({ token: lastToken });
    }
  } catch {
    // best effort
  } finally {
    await clearRegistrationState(userId);
    try {
      await AsyncStorage.removeItem(LAST_TOKEN_KEY);
    } catch {
      // ignore
    }
  }
}

export async function dismissConversationNotifications(conversationId) {
  const Notifications = getNotifications();
  const cid = String(conversationId || "").trim();
  if (!cid) return;
  try {
    const { clearConversationNotificationStorage } = require("./messageNotifications");
    await clearConversationNotificationStorage(cid);
  } catch {
    // ignore
  }
  if (!Notifications) return;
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
