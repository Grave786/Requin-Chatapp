import { AppState, DeviceEventEmitter, Linking, NativeModules, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { io } from "socket.io-client";
import { API_URL } from "../config/env";
import { PUSH_ENABLED } from "../config/features";
import { getStoredUserProfile, getToken } from "../storage/secureStore";
import { appendDiagLog } from "../notifications/diagnosticsLog";
import { isCallTerminated, markCallTerminated } from "./constants";

export const INCOMING_CALL_CHANNEL_ID = "incoming_calls_v4";
export const LAST_CALL_PUSH_KEY = "@requin:lastCallPushAt";
export const LAST_CALL_NOTIF_KEY = "@requin:lastCallNotifAt";
const PENDING_CALL_ACTION_KEY = "@requin:pendingCallAction";
const PENDING_ACTION_TTL_MS = 60000;

let cachedNotifee = undefined;
let channelCreated = false;
let pendingCallActionMem = null;
const handledAcceptKeys = new Set();

function markAcceptHandledOnce(key) {
  const clean = String(key || "").trim();
  if (!clean) return true;
  if (handledAcceptKeys.has(clean)) return false;
  if (handledAcceptKeys.size >= 50) {
    const oldest = handledAcceptKeys.values().next().value;
    if (oldest) handledAcceptKeys.delete(oldest);
  }
  handledAcceptKeys.add(clean);
  return true;
}

function logCallPush(msg) {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.log(`[bgpush] ${msg}`);
  }
}

function logCallUi(msg) {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.log(`[callui] ${msg}`);
  }
}

export function getNotifee() {
  if (!PUSH_ENABLED || Platform.OS !== "android") return null;
  if (cachedNotifee !== undefined) return cachedNotifee;
  try {
    if (!NativeModules?.NotifeeApiModule) {
      cachedNotifee = null;
      return null;
    }
    const mod = require("@notifee/react-native");
    cachedNotifee = mod?.default ? mod : null;
    return cachedNotifee;
  } catch (err) {
    console.warn("[push] notifee require failed:", err?.name, err?.message);
    cachedNotifee = null;
    return null;
  }
}

export function getCallNotificationId(callerId) {
  const clean = String(callerId || "").trim() || "unknown";
  return `incoming-call-${clean}`;
}

export async function ensureIncomingCallChannel() {
  if (channelCreated) return true;
  const mod = getNotifee();
  if (!mod) return false;
  const notifee = mod.default;
  const { AndroidImportance, AndroidVisibility } = mod;
  try {
    await notifee.deleteChannel?.("incoming_calls_v2")?.catch?.(() => {});
    await notifee.deleteChannel?.("incoming_calls_v3")?.catch?.(() => {});
    await notifee.createChannel({
      id: INCOMING_CALL_CHANNEL_ID,
      name: "Incoming Calls",
      importance: AndroidImportance.HIGH,
      sound: "ringtone",
      vibration: true,
      vibrationPattern: [300, 800, 600, 800],
      visibility: AndroidVisibility.PUBLIC,
      bypassDnd: false,
    });
    channelCreated = true;
    return true;
  } catch (err) {
    console.warn("[push] call channel failed:", err?.name, err?.message);
    appendDiagLog({
      source: "callNotif",
      event: "channel-error",
      type: "call",
      ok: false,
      detail: `${err?.name || "Error"}: ${err?.message || "call channel failed"}`,
    });
    return false;
  }
}

export async function displayIncomingCallNotification(payload = {}) {
  const mod = getNotifee();
  if (!mod) return false;
  const notifee = mod.default;
  const { AndroidCategory, AndroidImportance } = mod;

  const tsNum = Number(payload.ts || 0);
  const ttlNum = Number(payload.ttlMs || 40000);
  if (tsNum > 0 && ttlNum > 0 && Date.now() - tsNum > ttlNum) {
    return false;
  }

  const okChannel = await ensureIncomingCallChannel();
  if (!okChannel) return false;

  const callerId = String(payload.callerId || "").trim();
  const callerName = String(payload.callerName || "Incoming call").trim();
  const callType = payload.callType === "video" ? "video" : "voice";
  const notifId = getCallNotificationId(callerId);
  const safeTtlMs =
    Number.isFinite(ttlNum) && ttlNum > 0
      ? Math.max(5000, tsNum > 0 ? ttlNum - Math.max(0, Date.now() - tsNum) : ttlNum)
      : 40000;

  try {
    await notifee.displayNotification({
      id: notifId,
      title: callerName,
      body: callType === "video" ? "Incoming video call" : "Incoming voice call",
      data: {
        type: "call",
        callType,
        callerId,
        callerName,
        callerUsername: String(payload.callerUsername || callerName),
        callMessageId: String(payload.callMessageId || ""),
        conversationId: String(payload.conversationId || callerId),
        callId: String(payload.callId || payload.callMessageId || ""),
        ts: String(tsNum || Date.now()),
        ttlMs: String(safeTtlMs),
        ...(payload.isTest ? { isTest: "1" } : {}),
      },
      android: {
        channelId: INCOMING_CALL_CHANNEL_ID,
        category: AndroidCategory.CALL,
        importance: AndroidImportance.HIGH,
        smallIcon: "ic_launcher",
        sound: "ringtone",
        loopSound: true,
        ongoing: true,
        autoCancel: false,
        timeoutAfter: Math.min(40000, safeTtlMs),
        color: "#00A884",
        fullScreenAction: { id: "default", launchActivity: "default" },
        pressAction: { id: "default", launchActivity: "default" },
        actions: [
          {
            title: "Decline",
            pressAction: { id: "decline" },
          },
          {
            title: "Answer",
            pressAction: { id: "accept", launchActivity: "default" },
          },
        ],
      },
    });
    AsyncStorage.setItem(LAST_CALL_NOTIF_KEY, String(Date.now())).catch(() => {});
    logCallPush("call shown");
    logCallUi("notification shown");
    appendDiagLog({
      source: "callNotif",
      event: "displayed",
      type: "call",
      testId: String(payload.testId || payload.callId || payload.callMessageId || ""),
      ok: true,
    });
    return true;
  } catch (err) {
    appendDiagLog({
      source: "callNotif",
      event: "display",
      type: "call",
      testId: String(payload.testId || payload.callId || payload.callMessageId || ""),
      ok: false,
      detail: `${err?.name || "Error"}: ${err?.message || "call display failed"}`,
    });
    return false;
  }
}

export async function cancelIncomingCallNotification(callerId = "", payload = null) {
  const mod = getNotifee();
  if (!mod) return;
  const notifee = mod.default;
  const cleanCallerId = String(callerId || "").trim();
  let hadRingingNotification = false;
  try {
    if (cleanCallerId) {
      await notifee.cancelNotification(getCallNotificationId(cleanCallerId));
    }
    const displayed = await notifee.getDisplayedNotifications();
    for (const item of displayed || []) {
      const d = item?.notification?.data;
      if (d?.type === "call" && (!cleanCallerId || String(d?.callerId || "") === cleanCallerId)) {
        hadRingingNotification = true;
        if (item?.id) {
          await notifee.cancelNotification(item.id);
        }
      }
    }
    const callId = String(payload?.callId || payload?.callMessageId || "").trim();
    const alreadyTerminated = Boolean(callId && isCallTerminated(callId));
    if (callId) {
      markCallTerminated(callId);
    }
    const tsNum = Number(payload?.ts || 0);
    const isStaleCancel = tsNum > 0 && Date.now() - tsNum > 120000;
    const reason = String(payload?.reason || "").trim().toLowerCase();
    const shouldShowMissed =
      Boolean(payload) &&
      !alreadyTerminated &&
      !isStaleCancel &&
      reason !== "handled-elsewhere" &&
      reason !== "accepted" &&
      reason !== "declined" &&
      (hadRingingNotification || reason === "cancelled" || reason === "timeout");

    if (shouldShowMissed) {
      const callType = payload?.callType === "video" ? "video" : "voice";
      const callerName = String(payload?.callerName || "Missed call").trim();
      const convId = String(payload?.conversationId || cleanCallerId || "").trim();
      await notifee.displayNotification({
        id: `missed-${convId || Date.now()}`,
        title: callerName,
        body: callType === "video" ? "Missed video call" : "Missed voice call",
        data: {
          type: "message",
          conversationId: convId,
          conversationType: "dm",
          conversationName: callerName,
        },
        android: {
          channelId: "messages_v3",
          importance: mod.AndroidImportance.HIGH,
          sound: "default",
          autoCancel: true,
          color: "#00A884",
          pressAction: { id: "open", launchActivity: "default" },
        },
      });
    }
    logCallPush("cancelled");
  } catch {
    // ignore
  }
}

export async function setPendingCallAction(entry) {
  if (!entry || !entry.action) return;
  const normalized = {
    action: entry.action === "accept" ? "accept" : "open",
    callerId: String(entry.callerId || ""),
    callMessageId: String(entry.callMessageId || ""),
    ts: Number(entry.ts || Date.now()),
  };
  pendingCallActionMem = normalized;
  try {
    await AsyncStorage.setItem(PENDING_CALL_ACTION_KEY, JSON.stringify(normalized));
  } catch {
    // ignore
  }
}

export async function clearPendingCallAction() {
  pendingCallActionMem = null;
  try {
    await AsyncStorage.removeItem(PENDING_CALL_ACTION_KEY);
  } catch {
    // ignore
  }
}

export async function consumePendingCallAction(callerId = "") {
  let candidate = pendingCallActionMem;
  if (!candidate) {
    try {
      const raw = await AsyncStorage.getItem(PENDING_CALL_ACTION_KEY);
      if (raw) candidate = JSON.parse(raw);
    } catch {
      candidate = null;
    }
  }
  if (!candidate) return null;
  const expired = Date.now() - Number(candidate.ts || 0) > PENDING_ACTION_TTL_MS;
  if (expired) {
    await clearPendingCallAction();
    return null;
  }
  const cid = String(callerId || "").trim();
  if (cid && candidate.callerId && candidate.callerId !== cid) {
    return null;
  }
  await clearPendingCallAction();
  return candidate;
}

async function handleDeclineFromNotification(data = {}) {
  const callerId = String(data?.callerId || "").trim();
  await cancelIncomingCallNotification(callerId);
  await clearPendingCallAction();

  try {
    const token = await getToken();
    const profile = await getStoredUserProfile();
    const myUsername = String(profile?.username || "").trim();
    const toUsername = String(data?.callerUsername || data?.callerName || "").trim();
    if (!token || !myUsername || !toUsername || !API_URL) return;

    const eventName =
      data?.callType === "video" ? "reject-video-call" : "reject-voice-call";
    const callId = String(data?.callId || data?.callMessageId || "").trim();

    await new Promise((resolve) => {
      let settled = false;
      let sock = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        try {
          sock?.disconnect?.();
        } catch {
          // ignore
        }
        resolve();
      };

      const timer = setTimeout(finish, 6000);
      try {
        sock = io(API_URL, {
          auth: { token },
          transports: ["websocket", "polling"],
          reconnection: false,
          timeout: 5000,
        });
        sock.on("connect", () => {
          try {
            sock.emit("add-user", myUsername);
            sock.emit(eventName, {
              from: myUsername,
              to: toUsername,
              ...(callId ? { callId } : {}),
            });
          } catch {
            // ignore
          }
          setTimeout(() => {
            clearTimeout(timer);
            finish();
          }, 400);
        });
        sock.on("connect_error", () => {
          clearTimeout(timer);
          finish();
        });
      } catch {
        clearTimeout(timer);
        finish();
      }
    });
  } catch {
    // never crash headless task
  }
}

export async function handleNotifeeEvent({ type, detail }) {
  const notifId = String(detail?.notification?.id || "");
  if (notifId.startsWith("conv-")) {
    const { handleMessageNotificationEvent } = require("../notifications/messageNotifications");
    await handleMessageNotificationEvent({ type, detail });
    return;
  }

  const mod = getNotifee();
  if (!mod) return;
  const { EventType } = mod;
  const notifData = detail?.notification?.data || {};
  if (notifData?.type !== "call") return;

  const pressId = detail?.pressAction?.id;
  if (type === EventType.ACTION_PRESS && pressId === "decline") {
    logCallUi("press id=decline");
    await handleDeclineFromNotification(notifData);
    return;
  }

  if (type === EventType.ACTION_PRESS && pressId === "accept") {
    const acceptKey = String(
      notifData.callId || notifData.callMessageId || notifData.callerId || ""
    ).trim();
    if (!markAcceptHandledOnce(acceptKey)) {
      appendDiagLog({
        source: "callNotif",
        event: "accept-deduped",
        type: "call",
        testId: acceptKey,
        ok: true,
      });
      return;
    }
    logCallUi("press id=accept");
    appendDiagLog({
      source: "callNotif",
      event: "accept-pressed",
      type: "call",
      testId: acceptKey,
      ok: true,
    });
    await setPendingCallAction({
      action: "accept",
      callerId: notifData.callerId,
      callMessageId: notifData.callMessageId,
      ts: Date.now(),
    });
    await cancelIncomingCallNotification(notifData.callerId);
    DeviceEventEmitter.emit("rq-callui-press", {
      action: "accept",
      ...notifData,
    });
    return;
  }

  if (
    type === EventType.PRESS ||
    (type === EventType.ACTION_PRESS && pressId === "default")
  ) {
    logCallUi(`press id=${pressId || "body"}`);
    await setPendingCallAction({
      action: "open",
      callerId: notifData.callerId,
      callMessageId: notifData.callMessageId,
      ts: Date.now(),
    });
    DeviceEventEmitter.emit("rq-callui-press", {
      action: "open",
      ...notifData,
    });
  }
}

export function registerForegroundNotifeeHandler() {
  const mod = getNotifee();
  if (!mod) return () => {};
  try {
    return mod.default.onForegroundEvent((evt) => {
      if (AppState.currentState === "active") {
        handleNotifeeEvent(evt).catch(() => {});
      }
    });
  } catch {
    return () => {};
  }
}

export async function getFullScreenIntentStatus() {
  const mod = getNotifee();
  if (!mod) {
    logCallUi("fullscreen allowed=unknown");
    return null;
  }
  try {
    const settings = await mod.default.getNotificationSettings();
    const val = settings?.android?.fullScreenIntent ?? null;
    logCallUi(
      `fullscreen allowed=${val === 1 ? "true" : val === 0 ? "false" : "unknown"}`
    );
    return val;
  } catch {
    logCallUi("fullscreen allowed=unknown");
    return null;
  }
}

export async function openFullScreenIntentSettings() {
  if (Platform.OS !== "android") return false;
  const pkg =
    Constants.expoConfig?.android?.package || "com.gaurav_kt_09.requinchat";
  try {
    await Linking.sendIntent(
      "android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT",
      [{ key: "android.provider.extra.APP_PACKAGE", value: pkg }]
    );
    return true;
  } catch {
    try {
      await Linking.openSettings();
      return true;
    } catch {
      return false;
    }
  }
}

export async function getIncomingCallChannelStatus() {
  const mod = getNotifee();
  if (!mod) return null;
  try {
    await ensureIncomingCallChannel();
    const ch = await mod.default.getChannel(INCOMING_CALL_CHANNEL_ID);
    const blocked = Boolean(ch?.blocked);
    const importance = Number(ch?.importance ?? 4);
    logCallUi(`channel importance=${importance} blocked=${blocked}`);
    return { blocked, importance };
  } catch {
    return null;
  }
}

export async function openIncomingCallChannelSettings() {
  const mod = getNotifee();
  if (!mod?.default?.openNotificationSettings) return false;
  try {
    await mod.default.openNotificationSettings(INCOMING_CALL_CHANNEL_ID);
    return true;
  } catch {
    return false;
  }
}

export async function getActiveCallNotification() {
  const mod = getNotifee();
  if (!mod) return null;
  try {
    const displayed = await mod.default.getDisplayedNotifications();
    const match = (displayed || []).find(
      (item) => item?.notification?.data?.type === "call"
    );
    return match?.notification?.data || null;
  } catch {
    return null;
  }
}

export async function triggerTestIncomingCallNotification(delayMs = 8000) {
  const mod = getNotifee();
  if (!mod) return false;
  await ensureIncomingCallChannel();
  setTimeout(() => {
    displayIncomingCallNotification({
      type: "call",
      callType: "voice",
      callerId: "test-caller",
      callerName: "Test caller",
      callerUsername: "Test caller",
      ts: String(Date.now()),
      ttlMs: "40000",
      isTest: "1",
    }).catch(() => {});
    setTimeout(() => {
      cancelIncomingCallNotification("test-caller").catch(() => {});
    }, 40000);
  }, Math.max(0, Number(delayMs) || 0));
  return true;
}
