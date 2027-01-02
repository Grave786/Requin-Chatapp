import { AppState, DeviceEventEmitter, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { io } from "socket.io-client";
import { API_URL } from "../config/env";
import { PUSH_ENABLED } from "../config/features";
import { getNotifee } from "../calls/callNotifications";
import { getStoredUserProfile, getToken } from "../storage/secureStore";
import {
  markConversationRead,
  markMessagesDeliveredHeadless,
  sendTextMessage,
} from "../api/messages";
import { appendDiagLog } from "./diagnosticsLog";

export const MESSAGE_CHANNEL_ID = "messages_v3";
const MSG_STORAGE_PREFIX = "rq:notif:";
const PENDING_NAV_KEY = "rq:notif:pendingNav";
const SUMMARY_NOTIF_ID = "conv-summary";
const MESSAGE_GROUP_ID = "messages";
const MAX_LINES_PER_CONV = 6;
const MAX_DEDUPE_IDS = 150;

const seenMessageIds = new Set();
let msgChannelReady = false;
let pendingNavMem = null;

function logMsgNotif(msg) {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.log(`[msgnotif] ${msg}`);
  }
}

function getConvStorageKey(conversationId) {
  return `${MSG_STORAGE_PREFIX}${String(conversationId || "").trim()}`;
}

export function getConvNotificationId(conversationId) {
  return `conv-${String(conversationId || "").trim()}`;
}

function rememberMessageId(messageId) {
  const clean = String(messageId || "").trim();
  if (!clean) return false;
  if (seenMessageIds.has(clean)) return true;
  if (seenMessageIds.size >= MAX_DEDUPE_IDS) {
    const oldest = seenMessageIds.values().next().value;
    if (oldest) seenMessageIds.delete(oldest);
  }
  seenMessageIds.add(clean);
  return false;
}

function formatFallbackTypeText(messageType) {
  const t = String(messageType || "").toLowerCase();
  if (t.includes("image") || t.includes("photo")) return "Photo";
  if (t.includes("video")) return "Video";
  if (t.includes("audio") || t.includes("voice")) return "Voice message";
  if (t.includes("call")) return "Call";
  if (t.includes("file") || t.includes("doc")) return "Document";
  if (t.includes("feedback")) return "Feedback";
  return "New message";
}

export async function ensureMessageChannel() {
  if (msgChannelReady) return true;
  const mod = getNotifee();
  if (!mod) {
    console.warn("[push] message channel skipped: Notifee unavailable");
    return false;
  }
  const { AndroidImportance, AndroidVisibility } = mod;
  try {
    await mod.default.createChannel({
      id: MESSAGE_CHANNEL_ID,
      name: "Messages",
      importance: AndroidImportance.HIGH,
      sound: "default",
      vibration: true,
      vibrationPattern: [200, 250, 250, 250],
      visibility: AndroidVisibility.PRIVATE,
      bypassDnd: false,
    });
    msgChannelReady = true;
    return true;
  } catch (err) {
    console.warn("[push] message channel failed:", err?.name, err?.message);
    appendDiagLog({
      source: "messageNotif",
      event: "channel-error",
      type: "message",
      ok: false,
      detail: `${err?.name || "Error"}: ${err?.message || "message channel failed"}`,
    });
    return false;
  }
}

async function loadStoredLines(conversationId) {
  try {
    const raw = await AsyncStorage.getItem(getConvStorageKey(conversationId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveStoredLines(conversationId, lines) {
  try {
    await AsyncStorage.setItem(
      getConvStorageKey(conversationId),
      JSON.stringify((lines || []).slice(-MAX_LINES_PER_CONV))
    );
  } catch {
    // ignore
  }
}

async function refreshSummaryNotification() {
  const mod = getNotifee();
  if (!mod) return;
  const notifee = mod.default;
  const { AndroidImportance } = mod;
  try {
    const displayed = await notifee.getDisplayedNotifications();
    const convItems = (displayed || []).filter((item) => {
      const id = String(item?.id || "");
      return id.startsWith("conv-") && id !== SUMMARY_NOTIF_ID;
    });

    if (convItems.length >= 2) {
      await notifee.displayNotification({
        id: SUMMARY_NOTIF_ID,
        title: `${convItems.length} conversations`,
        body: "New messages",
        android: {
          channelId: MESSAGE_CHANNEL_ID,
          importance: AndroidImportance.HIGH,
          groupId: MESSAGE_GROUP_ID,
          groupSummary: true,
          autoCancel: true,
          color: "#00A884",
        },
      });
    } else {
      await notifee.cancelNotification(SUMMARY_NOTIF_ID);
    }
  } catch {
    // ignore
  }
}

async function displayConversationNotification({
  conversationId,
  conversationType = "dm",
  conversationName = "",
  senderName = "",
  lines = [],
  testId = "",
}) {
  const mod = getNotifee();
  if (!mod || !conversationId || !lines.length) {
    console.warn("[push] displayConversationNotification skipped: missing mod/id/lines");
    appendDiagLog({
      source: "messageNotif",
      event: "display",
      type: "message",
      testId,
      ok: false,
      detail: "missing mod/id/lines",
    });
    return false;
  }
  const okChannel = await ensureMessageChannel();
  if (!okChannel) {
    appendDiagLog({
      source: "messageNotif",
      event: "display",
      type: "message",
      testId,
      ok: false,
      detail: "message channel failed",
    });
    return false;
  }

  const notifee = mod.default;
  const { AndroidImportance, AndroidStyle } = mod;
  const isDm = conversationType === "dm";
  const headerTitle = isDm
    ? undefined
    : String(conversationName || senderName || "Chat");
  const lastLine = lines[lines.length - 1];

  const messagingMessages = lines.map((line) => ({
    text: String(line.text || "New message"),
    timestamp: Number(line.ts || Date.now()),
    person: {
      name: String(line.senderName || "Someone"),
    },
  }));

  try {
    await notifee.displayNotification({
      id: getConvNotificationId(conversationId),
      title: headerTitle || String(lastLine?.senderName || conversationName || "Message"),
      body: String(lastLine?.text || "New message"),
      data: {
        type: "message",
        conversationId: String(conversationId),
        conversationType: String(conversationType || "dm"),
        conversationName: String(conversationName || senderName || "Chat"),
        senderName: String(senderName || ""),
      },
      android: {
        channelId: MESSAGE_CHANNEL_ID,
        importance: AndroidImportance.HIGH,
        sound: "default",
        autoCancel: true,
        color: "#00A884",
        groupId: MESSAGE_GROUP_ID,
        style: {
          type: AndroidStyle.MESSAGING,
          person: { name: "You" },
          ...(headerTitle ? { title: headerTitle } : {}),
          messages: messagingMessages,
        },
        pressAction: {
          id: "open",
          launchActivity: "default",
        },
        actions: [
          {
            title: "Reply",
            pressAction: { id: "reply" },
            input: {
              placeholder: "Reply...",
              allowFreeFormInput: true,
            },
          },
          {
            title: "Mark as read",
            pressAction: { id: "mark-read" },
          },
        ],
      },
    });
    await refreshSummaryNotification();
    logMsgNotif("shown");
    appendDiagLog({
      source: "messageNotif",
      event: "displayed",
      type: "message",
      testId,
      ok: true,
    });
    return true;
  } catch (err) {
    console.warn(
      "[push] displayConversationNotification failed:",
      err?.name,
      err?.message
    );
    appendDiagLog({
      source: "messageNotif",
      event: "display",
      type: "message",
      testId,
      ok: false,
      detail: `${err?.name || "Error"}: ${err?.message || "display failed"}`,
    });
    return false;
  }
}

export async function showMessageNotification(data = {}) {
  if (!PUSH_ENABLED || Platform.OS !== "android") {
    console.warn("[push] showMessageNotification skipped: push disabled or non-android");
    return false;
  }
  if (!data?._fromBackgroundTask && AppState.currentState === "active") {
    console.warn("[push] showMessageNotification skipped: AppState active");
    return false;
  }

  const conversationId = String(data?.conversationId || "").trim();
  if (!conversationId) {
    console.warn("[push] showMessageNotification skipped: missing conversationId");
    return false;
  }

  const messageId = String(data?.messageId || "").trim();
  const conversationType = String(data?.conversationType || "dm").trim();
  const messageType = String(data?.messageType || "").trim().toLowerCase();
  if (
    messageType === "voice_call" ||
    messageType === "video_call" ||
    messageType === "call" ||
    messageType === "missed_call"
  ) {
    return false;
  }
  const senderName = String(data?.senderName || data?.conversationName || "Someone").trim();

  if (conversationType === "dm" && messageId && API_URL) {
    getToken()
      .then((token) => {
        if (!token) return;
        return markMessagesDeliveredHeadless({
          baseUrl: API_URL,
          token,
          messageIds: [messageId],
          fromUsername: data?.senderName || "",
        });
      })
      .catch((err) => {
        console.warn("[push] mark-delivered failed:", err?.name, err?.message);
      });
  }

  if (messageId && rememberMessageId(messageId)) {
    console.warn("[push] showMessageNotification skipped: duplicate in memory");
    return false;
  }

  const existing = await loadStoredLines(conversationId);
  if (messageId && existing.some((l) => String(l?.messageId || "") === messageId)) {
    console.warn("[push] showMessageNotification skipped: duplicate in storage");
    return false;
  }

  const rawText = String(data?.text || "").trim();
  const displayLine = rawText || formatFallbackTypeText(data?.messageType);
  const ts = Number(data?.ts || Date.now()) || Date.now();

  const nextLines = [
    ...existing,
    { messageId, senderName, text: displayLine, ts },
  ].slice(-MAX_LINES_PER_CONV);

  await saveStoredLines(conversationId, nextLines);

  return displayConversationNotification({
    conversationId,
    conversationType,
    conversationName: String(data?.conversationName || ""),
    senderName,
    lines: nextLines,
    testId: String(data?.testId || messageId || ""),
  });
}

async function emitRealtimeTextReply({
  token,
  userId,
  username,
  conversationId,
  conversationType,
  conversationName,
  messageId,
  text,
  date,
}) {
  if (!API_URL || !token || !username || !messageId) return;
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
    const timer = setTimeout(finish, 8000);
    try {
      sock = io(API_URL, {
        auth: { token },
        transports: ["websocket", "polling"],
        reconnection: false,
        timeout: 6000,
      });
      sock.on("connect", () => {
        try {
          sock.emit("add-user", username);
          if (conversationType === "group") {
            sock.emit("join chat", conversationId, userId);
            sock.emit("send-group-msg", {
              id: messageId,
              chatId: conversationId,
              from: username,
              chatName: conversationName,
              message: text,
              date,
            });
          } else if (conversationType === "channel") {
            sock.emit("join-channel", conversationId, userId);
            sock.emit("send-channel-msg", {
              id: messageId,
              channelId: conversationId,
              from: username,
              message: text,
              date,
            });
          } else {
            sock.emit("send-msg", {
              id: messageId,
              to: conversationName,
              from: username,
              message: text,
              date,
            });
          }
        } catch {
          // ignore
        }
        setTimeout(() => {
          clearTimeout(timer);
          finish();
        }, 500);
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
}

async function showReplyStatusNotification({
  conversationId,
  conversationType,
  conversationName,
  body,
}) {
  const mod = getNotifee();
  if (!mod) return;
  await ensureMessageChannel();
  try {
    await mod.default.displayNotification({
      id: `conv-err-${String(conversationId || "msg")}`,
      title: String(conversationName || "Requin Chat"),
      body,
      data: {
        type: "message",
        conversationId: String(conversationId || ""),
        conversationType: String(conversationType || "dm"),
        conversationName: String(conversationName || "Chat"),
      },
      android: {
        channelId: MESSAGE_CHANNEL_ID,
        importance: mod.AndroidImportance.HIGH,
        autoCancel: true,
        color: "#00A884",
        pressAction: { id: "open", launchActivity: "default" },
      },
    });
  } catch {
    // ignore
  }
}

export async function setPendingMessageNav(nav) {
  if (!nav?.conversationId) return;
  const entry = {
    conversationId: String(nav.conversationId),
    conversationType: String(nav.conversationType || "dm"),
    title: String(nav.title || "Chat"),
  };
  pendingNavMem = entry;
  try {
    await AsyncStorage.setItem(PENDING_NAV_KEY, JSON.stringify(entry));
  } catch {
    // ignore
  }
  DeviceEventEmitter.emit("rq-notif-open-chat", entry);
}

export async function consumePendingMessageNav() {
  let nav = pendingNavMem;
  pendingNavMem = null;
  if (!nav) {
    try {
      const raw = await AsyncStorage.getItem(PENDING_NAV_KEY);
      if (raw) nav = JSON.parse(raw);
    } catch {
      nav = null;
    }
  }
  try {
    await AsyncStorage.removeItem(PENDING_NAV_KEY);
  } catch {
    // ignore
  }
  return nav || null;
}

export async function clearConversationNotificationStorage(conversationId) {
  const cid = String(conversationId || "").trim();
  if (!cid) return;
  const mod = getNotifee();
  try {
    if (mod) {
      await mod.default.cancelNotification(getConvNotificationId(cid));
      await refreshSummaryNotification();
    }
  } catch {
    // ignore
  }
  try {
    await AsyncStorage.removeItem(getConvStorageKey(cid));
  } catch {
    // ignore
  }
}

export async function clearAllMessageNotifications() {
  seenMessageIds.clear();
  pendingNavMem = null;
  const mod = getNotifee();
  try {
    if (mod) {
      await mod.default.cancelAllNotifications();
    }
  } catch {
    // ignore
  }
  try {
    const keys = await AsyncStorage.getAllKeys();
    const toRemove = (keys || []).filter((k) =>
      String(k).startsWith(MSG_STORAGE_PREFIX)
    );
    if (toRemove.length > 0) {
      await AsyncStorage.multiRemove(toRemove);
    }
  } catch {
    // ignore
  }
}

export async function handleMessageNotificationEvent({ type, detail }) {
  const mod = getNotifee();
  if (!mod) return;
  const { EventType } = mod;
  const notif = detail?.notification || {};
  const data = notif.data || {};
  const conversationId = String(data.conversationId || "").trim();
  const conversationType = String(data.conversationType || "dm").trim();
  const conversationName = String(data.conversationName || data.senderName || "Chat").trim();
  const pressId = detail?.pressAction?.id;

  try {
    if (type === EventType.ACTION_PRESS && pressId === "reply") {
      logMsgNotif("action=reply");
      const rawInput = String(detail?.input || "").trim().slice(0, 4000);
      if (!rawInput) return;

      if (conversationId === "test") {
        await mod.default.displayNotification({
          id: "conv-test-reply",
          title: "Test reply",
          body: `Test reply: ${rawInput}`,
          android: {
            channelId: MESSAGE_CHANNEL_ID,
            importance: mod.AndroidImportance.HIGH,
            autoCancel: true,
            color: "#00A884",
          },
        });
        return;
      }

      const [token, profile] = await Promise.all([
        getToken(),
        getStoredUserProfile(),
      ]);
      const username = String(profile?.username || "").trim();
      const userId = String(profile?._id || "").trim();
      if (!token || !username) {
        await showReplyStatusNotification({
          conversationId,
          conversationType,
          conversationName,
          body: "Open the app to reply",
        });
        return;
      }

      try {
        const sent = await sendTextMessage({
          baseUrl: API_URL,
          token,
          conversationId,
          conversationType,
          conversationName,
          peerUsername: conversationName,
          userId,
          username,
          text: rawInput,
        });
        logMsgNotif("send ok");
        await emitRealtimeTextReply({
          token,
          userId,
          username,
          conversationId,
          conversationType,
          conversationName,
          messageId: sent?.id,
          text: rawInput,
          date: sent?.date,
        });
        await markConversationRead({
          baseUrl: API_URL,
          token,
          conversationId,
          conversationType,
          peerUsername: conversationName,
        });
        logMsgNotif("read ok");

        const existing = (await loadStoredLines(conversationId)).filter(
          (l) =>
            !/^(missed (voice|video )?call|voice call|video call|call)$/i.test(
              String(l?.text || "").trim()
            )
        );
        const nextLines = [
          ...existing,
          {
            messageId: sent?.id || `local-${Date.now()}`,
            senderName: "You",
            text: rawInput,
            ts: Date.now(),
          },
        ].slice(-MAX_LINES_PER_CONV);
        await saveStoredLines(conversationId, nextLines);
        await displayConversationNotification({
          conversationId,
          conversationType,
          conversationName,
          senderName: conversationName,
          lines: nextLines,
        });
      } catch (err) {
        const status = err?.response?.status ?? 0;
        logMsgNotif(`send failed status=${status}`);
        await showReplyStatusNotification({
          conversationId,
          conversationType,
          conversationName,
          body:
            status === 401
              ? "Open the app to reply"
              : "Could not send reply. Tap to open the chat",
        });
      }
      return;
    }

    if (type === EventType.ACTION_PRESS && pressId === "mark-read") {
      logMsgNotif("action=mark-read");
      if (conversationId === "test") {
        await clearConversationNotificationStorage("test");
        return;
      }
      const token = await getToken();
      if (!token) {
        await showReplyStatusNotification({
          conversationId,
          conversationType,
          conversationName,
          body: "Open the app to reply",
        });
        return;
      }
      try {
        await markConversationRead({
          baseUrl: API_URL,
          token,
          conversationId,
          conversationType,
          peerUsername: conversationName,
        });
        logMsgNotif("read ok");
        await clearConversationNotificationStorage(conversationId);
      } catch (err) {
        const status = err?.response?.status ?? 0;
        logMsgNotif(`read failed status=${status}`);
        await showReplyStatusNotification({
          conversationId,
          conversationType,
          conversationName,
          body:
            status === 401
              ? "Open the app to reply"
              : "Could not mark as read. Tap to open the chat",
        });
      }
      return;
    }

    if (type === EventType.PRESS || pressId === "open") {
      logMsgNotif("action=open");
      if (conversationId && conversationId !== "test") {
        await setPendingMessageNav({
          conversationId,
          conversationType,
          title: conversationName,
        });
      }
      await clearConversationNotificationStorage(conversationId);
    }
  } catch (err) {
    console.warn(
      "[push] handleMessageNotificationEvent failed:",
      err?.name,
      err?.message
    );
  }
}

export async function triggerTestMessageNotification() {
  const mod = getNotifee();
  if (!mod) return false;
  await ensureMessageChannel();
  setTimeout(() => {
    const lines = [
      {
        messageId: `test-${Date.now()}`,
        senderName: "Test sender",
        text: "Test message notification (Reply or Mark as read)",
        ts: Date.now(),
      },
    ];
    saveStoredLines("test", lines)
      .then(() =>
        displayConversationNotification({
          conversationId: "test",
          conversationType: "dm",
          conversationName: "Test sender",
          senderName: "Test sender",
          lines,
        })
      )
      .catch(() => {});
  }, 8000);
  return true;
}
