const mongoose = require("mongoose");
const webPush = require("web-push");
const { initializeApp, cert, getApps, getApp } = require("firebase-admin/app");
const { getMessaging } = require("firebase-admin/messaging");
const Notification = require("../models/notificationModel");
const PushSubscription = require("../models/pushSubscriptionModel");
const DeviceToken = require("../models/DeviceTokenModel");
const ConversationPreference = require("../models/ConversationPreferenceModel");
const { findHrmsUsersByIds } = require("./hrmsIdentityResolver");

let fcmMessaging = null;
let fcmInitAttempted = false;
let fcmVersionLogged = false;
let fcmProjectId = "";

function logFirebaseAdminVersionOnce() {
  if (fcmVersionLogged) return;
  fcmVersionLogged = true;
  try {
    const version = require("firebase-admin/package.json").version || "unknown";
    console.log(`[push] firebase-admin ${version}`);
  } catch {
    console.log("[push] firebase-admin unknown");
  }
}
let fcmInitReason = "missing-env";
let fcmApiCheck = "unknown";
let fcmApiCode = "none";
let fcmApiCheckPromise = null;

function sanitizeEnvValue(raw) {
  let s = String(raw || "").trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

function validateServiceAccountObject(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "invalid-json" };
  }
  if ((parsed.project_info || parsed.client) && (!parsed.type || !parsed.private_key)) {
    return { ok: false, reason: "wrong-file-google-services" };
  }
  const type = sanitizeEnvValue(parsed.type);
  const projectId = sanitizeEnvValue(parsed.project_id);
  const clientEmail = sanitizeEnvValue(parsed.client_email);
  const privateKey = sanitizeEnvValue(parsed.private_key).replace(/\\n/g, "\n");
  if (type !== "service_account" || !projectId || !clientEmail || !privateKey) {
    return { ok: false, reason: "missing-fields" };
  }
  return {
    ok: true,
    reason: "ok",
    serviceAccount: {
      ...parsed,
      type,
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey,
    },
  };
}

function loadServiceAccountCredentials() {
  const rawB64 = sanitizeEnvValue(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64);
  if (rawB64) {
    const compact = rawB64.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/=]+$/.test(compact) || compact.length % 4 !== 0) {
      return { ok: false, reason: "invalid-base64" };
    }
    let decoded = "";
    try {
      decoded = Buffer.from(compact, "base64").toString("utf8").trim();
      if (!decoded.startsWith("{")) {
        const inner = decoded.replace(/\s+/g, "");
        if (/^[A-Za-z0-9+/=]+$/.test(inner) && inner.length % 4 === 0) {
          decoded = Buffer.from(inner, "base64").toString("utf8").trim();
        }
      }
    } catch {
      return { ok: false, reason: "invalid-base64" };
    }
    if (!decoded || decoded.includes("\uFFFD")) {
      return { ok: false, reason: "invalid-base64" };
    }
    try {
      const parsed = JSON.parse(decoded);
      return validateServiceAccountObject(parsed);
    } catch {
      return { ok: false, reason: decoded.startsWith("{") ? "invalid-json" : "invalid-base64" };
    }
  }

  const rawJson = sanitizeEnvValue(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      return validateServiceAccountObject(parsed);
    } catch {
      return { ok: false, reason: "invalid-json" };
    }
  }

  const projectId = sanitizeEnvValue(process.env.FIREBASE_PROJECT_ID);
  const clientEmail = sanitizeEnvValue(process.env.FIREBASE_CLIENT_EMAIL);
  const privateKey = sanitizeEnvValue(process.env.FIREBASE_PRIVATE_KEY);
  if (projectId || clientEmail || privateKey) {
    return validateServiceAccountObject({
      type: "service_account",
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey,
    });
  }

  return { ok: false, reason: "missing-env" };
}

function classifyDryRunError(err) {
  const code = String(err?.code || err?.errorInfo?.code || "").trim();
  const msg = String(err?.message || "").toLowerCase();
  if (
    code === "messaging/invalid-argument" ||
    code === "messaging/registration-token-not-registered" ||
    code === "invalid-registration-token" ||
    code.includes("invalid-registration-token") ||
    msg.includes("invalid-registration-token")
  ) {
    return { apiCheck: "ok", apiCode: code || "none" };
  }
  if (
    code === "messaging/authentication-error" ||
    code === "app/invalid-credential" ||
    code === "third-party-auth-error" ||
    code.includes("third-party-auth-error") ||
    msg.includes("permission denied") ||
    msg.includes("api has not been used") ||
    msg.includes("disabled")
  ) {
    return { apiCheck: "failed", apiCode: code || "auth-error" };
  }
  return { apiCheck: "unknown", apiCode: code || "none" };
}

function runFcmDryRunCheck(messaging, projectId) {
  if (fcmApiCheckPromise) return fcmApiCheckPromise;
  fcmApiCheckPromise = (async () => {
    try {
      await messaging.send({ token: "dryrun", notification: { title: "t" } }, true);
      fcmApiCheck = "ok";
      fcmApiCode = "none";
    } catch (err) {
      const classified = classifyDryRunError(err);
      fcmApiCheck = classified.apiCheck;
      fcmApiCode = classified.apiCode;
    }
    console.log(
      `[push] fcm initialized projectId=${projectId} api=${fcmApiCheck} code=${fcmApiCode || "none"}`
    );
  })();
  return fcmApiCheckPromise;
}

function getFcmMessaging() {
  if (fcmInitAttempted) return fcmMessaging;
  fcmInitAttempted = true;
  logFirebaseAdminVersionOnce();
  const loaded = loadServiceAccountCredentials();
  if (!loaded.ok) {
    fcmInitReason = loaded.reason;
    fcmMessaging = null;
    fcmProjectId = "";
    console.warn(`[push] fcm disabled reason=${fcmInitReason}`);
    return null;
  }
  try {
    const existingApps = getApps();
    const firebaseApp = existingApps.length
      ? existingApps[0] || getApp()
      : initializeApp({
          credential: cert(loaded.serviceAccount),
        });
    fcmMessaging = getMessaging(firebaseApp);
    fcmProjectId = String(loaded.serviceAccount.project_id || "");
    fcmInitReason = "ok";
    runFcmDryRunCheck(fcmMessaging, fcmProjectId);
  } catch {
    fcmInitReason = "init-error";
    fcmMessaging = null;
    fcmProjectId = "";
    console.warn(`[push] fcm disabled reason=${fcmInitReason}`);
  }
  return fcmMessaging;
}

setImmediate(() => {
  try {
    getFcmMessaging();
  } catch {
    // ignore
  }
});

function getFcmProjectId() {
  getFcmMessaging();
  return fcmProjectId;
}

const FOREGROUND_FRESH_MS = 45000;
const deviceForegroundMap = new Map(); // deviceId -> { userId, foreground, socketId, updatedAt }
const lastPushByUser = new Map(); // userId -> { at, type, sent, failed, errorCode, skipReason }

function recordPushAttempt(userId, { type = "message", sent = 0, failed = 0, errorCodes = [], skipReason = null } = {}) {
  const uid = String(userId || "").trim();
  if (!uid) return;
  const firstCode =
    Array.isArray(errorCodes) && errorCodes.length > 0
      ? String(errorCodes[0] || "").trim() || null
      : null;
  lastPushByUser.set(uid, {
    at: new Date().toISOString(),
    type: String(type || "message"),
    sent: Number(sent || 0),
    failed: Number(failed || 0),
    errorCode: firstCode,
    skipReason: skipReason ? String(skipReason) : null,
  });
}

function getLastPushAttempt(userId) {
  const uid = String(userId || "").trim();
  return uid ? lastPushByUser.get(uid) || null : null;
}

function setDeviceForeground(deviceId, userId, socketId, foreground) {
  const did = String(deviceId || "").trim();
  const uid = String(userId || "").trim();
  if (!did || !uid) return;
  deviceForegroundMap.set(did, {
    userId: uid,
    foreground: Boolean(foreground),
    socketId: String(socketId || ""),
    updatedAt: Date.now(),
  });
}

function clearSocketForeground(socketId) {
  const sid = String(socketId || "");
  if (!sid) return;
  for (const [did, entry] of deviceForegroundMap.entries()) {
    if (entry.socketId === sid) {
      deviceForegroundMap.set(did, {
        ...entry,
        foreground: false,
        updatedAt: Date.now(),
      });
    }
  }
}

function isFreshForegroundEntry(entry) {
  if (!entry || entry.foreground !== true) return false;
  if (Date.now() - Number(entry.updatedAt || 0) >= FOREGROUND_FRESH_MS) {
    return false;
  }
  if (ioRef && entry.socketId) {
    const sock = ioRef.sockets?.sockets?.get(entry.socketId);
    if (!sock || !sock.connected) return false;
  }
  return true;
}

function isDeviceForeground(deviceId) {
  const entry = deviceForegroundMap.get(String(deviceId || "").trim());
  return isFreshForegroundEntry(entry);
}

function hasUserForegroundDevice(userId) {
  const uid = String(userId || "").trim();
  if (!uid) return false;
  for (const entry of deviceForegroundMap.values()) {
    if (entry.userId === uid && isFreshForegroundEntry(entry)) return true;
  }
  return false;
}

function stripRichMarkers(text) {
  return String(text || "")
    .replace(/\+\+([^+\n]+)\+\+/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/_([^_\n]+)_/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

let ioRef = null;
let onlineUsersRef = null;

function setSocketContext(io, onlineUsers) {
  ioRef = io;
  onlineUsersRef = onlineUsers;
}

const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || "";
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || "";
const vapidSubject = process.env.VAPID_SUBJECT || "mailto:support@requinsolutions.com";

const pushEnabled = Boolean(vapidPublicKey && vapidPrivateKey);
if (pushEnabled) {
  try {
    webPush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  } catch (err) {
    console.error("Failed to configure VAPID details:", err.message);
  }
}

function isPushConfigured() {
  return pushEnabled;
}

function getVapidPublicKey() {
  return vapidPublicKey;
}

function buildNotificationPreview({ text = "", messageDetails = null, type = "dm" }) {
  if (type === "voice_call" || type === "group_voice_call") {
    return "Incoming voice call";
  }
  if (type === "video_call" || type === "group_video_call") {
    return "Incoming video call";
  }
  if (type === "feedback") {
    const clean = String(text || "").trim();
    return clean ? `Feedback: ${clean.slice(0, 40)}` : "Feedback";
  }

  const raw = String(text || "").trim();
  if (raw.startsWith("http")) {
    const caption = String(messageDetails?.caption || "").trim();
    if (caption) {
      return caption.length > 120 ? `${caption.slice(0, 117)}...` : caption;
    }
    let pathname = "";
    try {
      pathname = new URL(raw).pathname.toLowerCase();
    } catch {
      pathname = raw.split("?")[0].split("#")[0].toLowerCase();
    }
    if (/\.(jpe?g|png|webp|gif)$/i.test(pathname)) {
      return "Sent an image";
    }
    if (/\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(pathname)) {
      return "Sent a voice message";
    }
    const fileName =
      messageDetails?.fileName || messageDetails?.files?.name || "";
    if (pathname.endsWith(".pdf")) {
      return fileName ? `Sent PDF: ${fileName}` : "Sent a PDF document";
    }
    return fileName ? `Sent file: ${fileName}` : "Sent an attachment";
  }

  if (!raw) return "New message";
  return raw.length > 120 ? `${raw.slice(0, 117)}...` : raw;
}

async function sendWebPushToUsers(recipientIds, payloadObj) {
  if (!pushEnabled || !recipientIds.length) return;

  try {
    const subs = await PushSubscription.find({
      userId: { $in: recipientIds },
    }).lean();

    if (!subs.length) return;

    const payload = JSON.stringify(payloadObj);

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webPush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: sub.keys,
            },
            payload
          );
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
          }
        }
      })
    );
  } catch (err) {
    console.error("Web Push dispatch error:", err.message);
  }
}

async function sendFcmMulticast({ tokens = [], notification, data = {}, android }) {
  const messaging = getFcmMessaging();
  if (!messaging || !Array.isArray(tokens) || tokens.length === 0) {
    return { sent: 0, failed: 0, errorCodes: [] };
  }

  const stringData = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v !== undefined && v !== null) {
      stringData[k] = String(v);
    }
  }

  try {
    const resp = await messaging.sendEachForMulticast({
      tokens,
      ...(notification ? { notification } : {}),
      data: stringData,
      ...(android ? { android } : {}),
    });

    const invalidTokens = [];
    const errorCodes = [];
    resp.responses.forEach((r, idx) => {
      if (!r.success) {
        const code = String(r.error?.code || "unknown");
        errorCodes.push(code);
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token" ||
          code === "messaging/invalid-argument"
        ) {
          invalidTokens.push(tokens[idx]);
        }
      }
    });

    if (invalidTokens.length > 0) {
      await DeviceToken.deleteMany({ token: { $in: invalidTokens } }).catch(() => {});
    }
    return {
      sent: resp.successCount || 0,
      failed: resp.failureCount || 0,
      errorCodes,
    };
  } catch (err) {
    return {
      sent: 0,
      failed: tokens.length,
      errorCodes: [String(err?.code || "send-failed")],
    };
  }
}

function expandUserIdsForQuery(ids) {
  const out = [];
  const seen = new Set();
  for (const raw of ids || []) {
    const s = String(raw || "").trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (mongoose.isValidObjectId(s)) {
      out.push(new mongoose.Types.ObjectId(s));
    }
  }
  return out;
}

function logPushDispatch({
  kind,
  sockets = 0,
  recipients = 0,
  recipientsWithTokens = 0,
  noTokenRecipients = 0,
  skippedSender = 0,
  skippedPrefs = 0,
  skippedForeground = 0,
  devices = 0,
  dataMode = 0,
  notifMode = 0,
  sent = 0,
  failed = 0,
  errorCodes = [],
}) {
  const codesStr =
    Array.isArray(errorCodes) && errorCodes.length > 0
      ? Array.from(new Set(errorCodes)).join(",")
      : "none";
  console.log(
    `[push] kind=${kind} sockets=${sockets} recipients=${recipients} recipientsWithTokens=${recipientsWithTokens} noTokenRecipients=${noTokenRecipients} skippedSender=${skippedSender} skippedPrefs=${skippedPrefs} skippedForeground=${skippedForeground} devices=${devices} dataMode=${dataMode} notifMode=${notifMode} sent=${sent} failed=${failed} codes=${codesStr}`
  );
}

async function getMutedRecipientIds({ recipientIds = [], type = "dm", conversationId = "" }) {
  const isCallType =
    type === "voice_call" ||
    type === "video_call" ||
    type === "group_voice_call" ||
    type === "group_video_call";
  if (isCallType || !Array.isArray(recipientIds) || recipientIds.length === 0 || !conversationId) {
    return new Set();
  }
  const convTypeKey = ["group", "channel"].includes(String(type)) ? String(type) : "dm";
  try {
    const mutedDocs = await ConversationPreference.find({
      userId: { $in: recipientIds.map(String) },
      conversationType: convTypeKey,
      conversationId: String(conversationId),
      mutedUntil: { $gt: new Date() },
    })
      .select("userId")
      .lean();
    return new Set(mutedDocs.map((m) => String(m.userId || "")));
  } catch {
    return new Set();
  }
}

async function sendFcmMessageNotifications({
  createdDocs = [],
  type,
  conversationId,
  conversationName = "",
  senderId,
  title,
  skippedSenderCount = 0,
}) {
  const messaging = getFcmMessaging();
  if (!messaging || !Array.isArray(createdDocs) || createdDocs.length === 0) return;

  try {
    const recipientIds = createdDocs.map((d) => String(d.recipientId));
    const [deviceDocs, mutedUserIds] = await Promise.all([
      DeviceToken.find({
        userId: { $in: expandUserIdsForQuery(recipientIds) },
      })
        .select("userId token deviceId prefs capabilities")
        .lean(),
      getMutedRecipientIds({ recipientIds, type, conversationId }),
    ]);

    const usersWithAnyToken = new Set(deviceDocs.map((d) => String(d.userId || "")));
    const recipientsWithTokens = recipientIds.filter((id) => usersWithAnyToken.has(id)).length;
    const noTokenRecipients = recipientIds.length - recipientsWithTokens;

    if (!deviceDocs.length) {
      for (const rid of recipientIds) {
        recordPushAttempt(rid, { type: "message", skipReason: "no-token" });
      }
      logPushDispatch({
        kind: "message",
        recipients: recipientIds.length,
        recipientsWithTokens: 0,
        noTokenRecipients: recipientIds.length,
        skippedSender: skippedSenderCount,
      });
      return;
    }

    const previewNotifTokens = [];
    const hiddenNotifTokens = [];
    const previewDataTokens = [];
    const hiddenDataTokens = [];
    let skippedForeground = 0;
    let skippedPrefs = 0;

    for (const dt of deviceDocs) {
      if (mutedUserIds.has(String(dt.userId || ""))) {
        skippedPrefs += 1;
        continue;
      }
      if (dt.prefs?.messages === false) {
        skippedPrefs += 1;
        continue;
      }
      if (isDeviceForeground(dt.deviceId)) {
        skippedForeground += 1;
        continue;
      }
      const isDataMode = dt.capabilities?.dataMessages === true;
      const hidePreview = dt.prefs?.showPreview === false;
      if (isDataMode) {
        if (hidePreview) hiddenDataTokens.push(dt.token);
        else previewDataTokens.push(dt.token);
      } else {
        if (hidePreview) hiddenNotifTokens.push(dt.token);
        else previewNotifTokens.push(dt.token);
      }
    }

    const sample = createdDocs[0];
    const cleanBody = stripRichMarkers(sample.preview);
    const body =
      cleanBody.length > 120 ? `${cleanBody.slice(0, 117)}...` : cleanBody || "New message";
    const ts = String(Date.now());
    const convNameStr = String(sample.conversationName || conversationName || "");
    const senderNameStr = String(sample.senderName || "");
    const msgTypeStr = String(sample.type || type || "dm");

    const baseData = {
      type: "message",
      conversationId: String(conversationId),
      conversationType: String(type),
      conversationName: convNameStr,
      messageId: sample.messageId ? String(sample.messageId) : "",
      senderId: String(senderId),
      senderName: senderNameStr,
      messageType: msgTypeStr,
      ts,
    };
    const androidNotifCfg = {
      priority: "high",
      notification: {
        channelId: "messages_v3",
        sound: "default",
        tag: String(conversationId),
      },
    };
    const androidDataCfg = {
      priority: "high",
      ttl: 86400 * 1000,
    };

    const tasks = [];
    if (previewNotifTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: previewNotifTokens,
          notification: { title, body },
          data: baseData,
          android: androidNotifCfg,
        })
      );
    }
    if (hiddenNotifTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: hiddenNotifTokens,
          notification: { title, body: "New message" },
          data: baseData,
          android: androidNotifCfg,
        })
      );
    }
    if (previewDataTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: previewDataTokens,
          data: { ...baseData, text: body },
          android: androidDataCfg,
        })
      );
    }
    if (hiddenDataTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: hiddenDataTokens,
          data: { ...baseData, text: "New message" },
          android: androidDataCfg,
        })
      );
    }

    const results = tasks.length > 0 ? await Promise.all(tasks) : [];
    const totalSent = results.reduce((s, r) => s + (r?.sent || 0), 0);
    const totalFailed = results.reduce((s, r) => s + (r?.failed || 0), 0);
    const allCodes = results.flatMap((r) => r?.errorCodes || []);
    const skipReason =
      totalSent === 0 && totalFailed === 0
        ? skippedForeground > 0
          ? "foreground"
          : skippedPrefs > 0
          ? "prefs-disabled"
          : "no-token"
        : null;
    for (const rid of recipientIds) {
      recordPushAttempt(rid, {
        type: "message",
        sent: totalSent,
        failed: totalFailed,
        errorCodes: allCodes,
        skipReason,
      });
    }
    logPushDispatch({
      kind: "message",
      recipients: recipientIds.length,
      recipientsWithTokens,
      noTokenRecipients,
      skippedSender: skippedSenderCount,
      skippedPrefs,
      skippedForeground,
      devices: deviceDocs.length,
      dataMode: previewDataTokens.length + hiddenDataTokens.length,
      notifMode: previewNotifTokens.length + hiddenNotifTokens.length,
      sent: totalSent,
      failed: totalFailed,
      errorCodes: allCodes,
    });
  } catch {
    // fire-and-forget
  }
}

async function hasUserCallTokens(calleeId) {
  const uid = String(calleeId || "").trim();
  if (!uid || !getFcmMessaging()) return false;
  try {
    const count = await DeviceToken.countDocuments({
      userId: { $in: expandUserIdsForQuery([uid]) },
      "prefs.calls": { $ne: false },
    });
    return count > 0;
  } catch {
    return false;
  }
}

async function sendFcmCallInvite({
  calleeId,
  callType = "voice",
  callerName = "Someone",
  callerUsername = "",
  callerId = "",
  callId = "",
  callMessageId = "",
  conversationId = "",
  ringDeadline = 0,
  ttlMs = 40000,
  socketCount = 0,
}) {
  const uid = String(calleeId || "").trim();
  if (!uid || !getFcmMessaging()) return { pushed: 0, sent: 0 };
  try {
    const docs = await DeviceToken.find({
      userId: { $in: expandUserIdsForQuery([uid]) },
    })
      .select("token deviceId prefs capabilities")
      .lean();
    if (!docs.length) {
      recordPushAttempt(uid, { type: "call", skipReason: "no-token" });
      logPushDispatch({
        kind: "call",
        sockets: socketCount,
        recipients: 1,
        recipientsWithTokens: 0,
        noTokenRecipients: 1,
        devices: 0,
      });
      return { pushed: 0, sent: 0 };
    }

    let skippedForeground = 0;
    let skippedPrefs = 0;
    const dataTokens = [];
    const notifTokens = [];
    for (const d of docs) {
      if (d.prefs?.calls === false) {
        skippedPrefs += 1;
        continue;
      }
      if (isDeviceForeground(d.deviceId)) {
        skippedForeground += 1;
        continue;
      }
      if (!d.token) continue;
      if (d.capabilities?.callUi === true) {
        dataTokens.push(d.token);
      } else {
        notifTokens.push(d.token);
      }
    }

    const eligibleCount = dataTokens.length + notifTokens.length;
    if (!eligibleCount) {
      recordPushAttempt(uid, {
        type: "call",
        skipReason: skippedForeground > 0 ? "foreground" : skippedPrefs > 0 ? "prefs-disabled" : "no-token",
      });
      logPushDispatch({
        kind: "call",
        sockets: socketCount,
        recipients: 1,
        recipientsWithTokens: 1,
        noTokenRecipients: 0,
        skippedPrefs,
        skippedForeground,
        devices: docs.length,
      });
      return { pushed: 0, sent: 0 };
    }

    const safeTtlMs =
      Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0 ? Number(ttlMs) : 40000;
    const ts = String(Date.now());
    const tag = callerId
      ? `call-${String(callerId)}`
      : String(callId || callMessageId || "call");
    const data = {
      type: "call",
      callType: String(callType),
      callerId: String(callerId || ""),
      callerName: String(callerName || "Someone"),
      callerUsername: String(callerUsername || callerName || ""),
      callMessageId: String(callMessageId || ""),
      conversationId: String(conversationId || callerId || ""),
      ts,
      ttlMs: String(safeTtlMs),
      ...(callId || callMessageId ? { callId: String(callId || callMessageId) } : {}),
      ...(Number(ringDeadline) > 0 ? { ringDeadline: String(ringDeadline) } : {}),
    };

    const tasks = [];
    if (dataTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: dataTokens,
          data,
          android: {
            priority: "high",
            ttl: safeTtlMs,
          },
        })
      );
    }
    if (notifTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: notifTokens,
          notification: {
            title: String(callerName || "Incoming call"),
            body: callType === "video" ? "Incoming video call" : "Incoming voice call",
          },
          data,
          android: {
            priority: "high",
            ttl: safeTtlMs,
            notification: {
              channelId: "calls_v2",
              sound: "default",
              visibility: "public",
              tag,
            },
          },
        })
      );
    }

    const results = await Promise.all(tasks);
    const totalSent = results.reduce((s, r) => s + (r?.sent || 0), 0);
    const totalFailed = results.reduce((s, r) => s + (r?.failed || 0), 0);
    const allCodes = results.flatMap((r) => r?.errorCodes || []);
    recordPushAttempt(uid, {
      type: "call",
      sent: totalSent,
      failed: totalFailed,
      errorCodes: allCodes,
      skipReason: null,
    });
    logPushDispatch({
      kind: "call",
      sockets: socketCount,
      recipients: 1,
      recipientsWithTokens: 1,
      noTokenRecipients: 0,
      skippedPrefs,
      skippedForeground,
      devices: docs.length,
      dataMode: dataTokens.length,
      notifMode: notifTokens.length,
      sent: totalSent,
      failed: totalFailed,
      errorCodes: allCodes,
    });
    return { pushed: eligibleCount, sent: totalSent };
  } catch {
    return { pushed: 0, sent: 0 };
  }
}

async function sendFcmCallCancelled({
  calleeId,
  callerId = "",
  callerName = "",
  callType = "voice",
  callId = "",
  callMessageId = "",
  reason = "cancelled",
}) {
  const uid = String(calleeId || "").trim();
  if (!uid || !getFcmMessaging()) return;
  try {
    const docs = await DeviceToken.find({
      userId: { $in: expandUserIdsForQuery([uid]) },
      "prefs.calls": { $ne: false },
    })
      .select("token deviceId capabilities")
      .lean();
    if (!docs.length) return;

    let skippedForeground = 0;
    const dataTokens = [];
    const notifTokens = [];
    for (const d of docs) {
      if (isDeviceForeground(d.deviceId)) {
        skippedForeground += 1;
        continue;
      }
      if (!d.token) continue;
      if (d.capabilities?.callUi === true) {
        dataTokens.push(d.token);
      } else if (reason !== "handled-elsewhere") {
        notifTokens.push(d.token);
      }
    }

    if (!dataTokens.length && !notifTokens.length) return;

    const ts = String(Date.now());
    const tag = callerId
      ? `call-${String(callerId)}`
      : String(callId || callMessageId || "call");
    const data = {
      type: "call_cancel",
      callerId: String(callerId || ""),
      callerName: String(callerName || ""),
      callType: String(callType || "voice"),
      conversationId: String(callerId || ""),
      reason: String(reason || "cancelled"),
      ts,
      ...(callId || callMessageId ? { callId: String(callId || callMessageId) } : {}),
    };

    const tasks = [];
    if (dataTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: dataTokens,
          data,
          android: {
            priority: "high",
          },
        })
      );
    }
    if (notifTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: notifTokens,
          notification: {
            title: String(callerName || "Missed call"),
            body: callType === "video" ? "Missed video call" : "Missed voice call",
          },
          data,
          android: {
            priority: "high",
            notification: {
              channelId: "calls_v2",
              tag,
            },
          },
        })
      );
    }

    const results = await Promise.all(tasks);
    const totalSent = results.reduce((s, r) => s + (r?.sent || 0), 0);
    const totalFailed = results.reduce((s, r) => s + (r?.failed || 0), 0);
    const allCodes = results.flatMap((r) => r?.errorCodes || []);
    recordPushAttempt(uid, {
      type: "call",
      sent: totalSent,
      failed: totalFailed,
      errorCodes: allCodes,
      skipReason: null,
    });
    logPushDispatch({
      kind: "call-cancel",
      devices: docs.length,
      dataMode: dataTokens.length,
      notifMode: notifTokens.length,
      skippedForeground,
      sent: totalSent,
      failed: totalFailed,
      errorCodes: allCodes,
    });
  } catch {
    // ignore
  }
}

async function sendFcmMissedCall({
  calleeId,
  callType = "voice",
  callerName = "Someone",
  conversationId = "",
}) {
  const uid = String(calleeId || "").trim();
  if (!uid) return;
  if (hasUserForegroundDevice(uid)) {
    logPushDispatch({ kind: "missed", recipients: 1, tokens: 0, skippedForeground: 1 });
    return;
  }
  try {
    const docs = await DeviceToken.find({
      userId: uid,
      "prefs.messages": { $ne: false },
    })
      .select("token")
      .lean();
    if (!docs.length) return;
    const tokens = docs.map((d) => d.token).filter(Boolean);
    const res = await sendFcmMulticast({
      tokens,
      notification: {
        title: String(callerName || "Missed call"),
        body: callType === "video" ? "Missed video call" : "Missed voice call",
      },
      data: {
        type: "message",
        conversationId: String(conversationId || ""),
      },
      android: {
        priority: "high",
        notification: {
          channelId: "messages_v3",
          sound: "default",
          ...(conversationId ? { tag: String(conversationId) } : {}),
        },
      },
    });
    logPushDispatch({
      kind: "missed",
      recipients: 1,
      tokens: tokens.length,
      sent: res.sent,
      failed: res.failed,
      errorCodes: res.errorCodes,
    });
  } catch {
    // ignore
  }
}

async function createAndDispatchNotifications({
  senderId,
  senderName,
  senderAvatar = "",
  orgId = "",
  isGlobalSuper = false,
  recipientIds = [],
  type,
  conversationId,
  conversationName = "",
  messageId = "",
  preview = "",
}) {
  try {
    if (!senderId || !conversationId || !type) return [];

    const senderStr = String(senderId);
    const uniqueRecipientIds = [
      ...new Set(
        (recipientIds || [])
          .map((id) => (id ? String(id) : ""))
          .filter((id) => id && id !== senderStr)
      ),
    ];

    if (uniqueRecipientIds.length === 0) return [];

    // Resolve recipients via HRMS only and enforce organization isolation
    const userMap = await findHrmsUsersByIds(uniqueRecipientIds);
    const eligibleRecipients = [];
    for (const rid of uniqueRecipientIds) {
      const u = userMap.get(rid);
      if (!u) continue;
      if (!isGlobalSuper && orgId && u.orgId && u.orgId !== String(orgId)) {
        continue;
      }
      eligibleRecipients.push(u);
    }

    if (eligibleRecipients.length === 0) return [];

    const createdDocs = [];
    for (const recipient of eligibleRecipients) {
      const rid = String(recipient._id);
      const dedupeKey = messageId
        ? `${rid}:${type}:${String(conversationId)}:${String(messageId)}`
        : undefined;

      if (dedupeKey) {
        const existing = await Notification.findOne({ dedupeKey }).lean();
        if (existing) continue;
      }

      try {
        const doc = await Notification.create({
          recipientId: recipient._id,
          senderId,
          senderName: senderName || "Unknown",
          senderAvatar: senderAvatar || "",
          orgId: recipient.orgId || orgId || "",
          type,
          conversationId: String(conversationId),
          conversationName: conversationName || "",
          messageId: messageId ? String(messageId) : "",
          ...(dedupeKey ? { dedupeKey } : {}),
          preview: preview || "New notification",
          isRead: false,
        });
        createdDocs.push(doc.toObject());
      } catch (err) {
        if (err?.code !== 11000) {
          console.error("Notification persist error:", err.message);
        }
      }
    }

    if (createdDocs.length === 0) return [];

    // Emit real-time Socket.IO events to each recipient's user room (supports multi-device)
    if (ioRef) {
      for (const notif of createdDocs) {
        ioRef
          .to(`user:${String(notif.recipientId)}`)
          .emit("notification:new", notif);
      }
    }

    // Dispatch Web Push & FCM in the background (never blocks caller)
    const first = createdDocs[0];
    const title =
      type === "group" || type === "group_voice_call" || type === "group_video_call"
        ? `${first.senderName} in ${conversationName || "Group"}`
        : type === "channel"
        ? `${first.senderName} in #${conversationName || "channel"}`
        : first.senderName;

    const dedupeId = messageId
      ? `${type}:${String(conversationId)}:${String(messageId)}`
      : String(first._id);

    const mutedWebUserIds = await getMutedRecipientIds({
      recipientIds: createdDocs.map((d) => String(d.recipientId)),
      type,
      conversationId,
    });

    const fcmPromise =
      type === "voice_call" || type === "video_call"
        ? Promise.resolve()
        : sendFcmMessageNotifications({
            createdDocs,
            type,
            conversationId,
            senderId,
            title,
          });

    await Promise.allSettled([
      ...createdDocs
        .filter((notifDoc) => !mutedWebUserIds.has(String(notifDoc.recipientId)))
        .map((notifDoc) => {
          const params = new URLSearchParams({
            notifType: String(type),
            notifConv: String(conversationId),
            notifId: String(notifDoc._id),
          });
          if (messageId) {
            params.set("notifMsg", String(messageId));
          }
          return sendWebPushToUsers([notifDoc.recipientId], {
            title,
            body: notifDoc.preview,
            icon: notifDoc.senderAvatar || "/favicon.ico",
            tag: `${type}:${conversationId}`,
            data: {
              notificationId: String(notifDoc._id),
              messageId: messageId ? String(messageId) : "",
              dedupeId,
              type,
              conversationId: String(conversationId),
              conversationName: conversationName || "",
              senderId: String(senderId),
              senderName: notifDoc.senderName,
              url: `/?${params.toString()}`,
            },
          });
        }),
      fcmPromise,
    ]).catch(() => {});

    return createdDocs;
  } catch (err) {
    console.error("createAndDispatchNotifications error:", err.message);
    return [];
  }
}

function isFcmConfigured() {
  return Boolean(getFcmMessaging()) && fcmInitReason === "ok" && fcmApiCheck !== "failed";
}

function getFcmDiagnostics() {
  getFcmMessaging();
  return {
    fcmConfigured: isFcmConfigured(),
    projectId: fcmProjectId,
    fcmReason: fcmInitReason,
    fcmApiCheck,
    fcmApiCode,
  };
}

async function ensureFcmDiagnostics() {
  getFcmMessaging();
  if (fcmApiCheckPromise) {
    await fcmApiCheckPromise.catch(() => {});
  }
  return getFcmDiagnostics();
}

async function sendFcmTestPush({
  userId = "",
  tokens = [],
  docs = [],
  type = "message",
  testId = "",
  callerName = "Test Caller",
}) {
  const messaging = getFcmMessaging();
  const normalizedType = String(type || "message").toLowerCase() === "call" ? "call" : "message";
  const resolvedTestId = String(testId || "").trim() || `test-${Date.now()}`;
  const attemptType = `test:${normalizedType}`;

  if (!messaging) {
    recordPushAttempt(userId, { type: attemptType, skipReason: "fcm-disabled" });
    return { fcmConfigured: false, type: normalizedType, testId: resolvedTestId, sent: 0, failed: 0, errorCodes: [] };
  }

  const deviceList = Array.isArray(docs) && docs.length > 0
    ? docs.filter((d) => d?.token)
    : (Array.isArray(tokens) ? tokens.filter(Boolean).map((token) => ({ token, capabilities: {} })) : []);

  if (deviceList.length === 0) {
    recordPushAttempt(userId, { type: attemptType, skipReason: "no-token" });
    return { fcmConfigured: true, type: normalizedType, testId: resolvedTestId, sent: 0, failed: 0, errorCodes: [] };
  }

  const ts = String(Date.now());
  const tasks = [];

  if (normalizedType === "call") {
    const safeTtlMs = 40000;
    const dataTokens = [];
    const notifTokens = [];
    for (const d of deviceList) {
      if (d.capabilities?.callUi === true) dataTokens.push(d.token);
      else notifTokens.push(d.token);
    }
    const data = {
      type: "call",
      callType: "voice",
      callerId: String(userId || resolvedTestId),
      callerName: String(callerName || "Test Caller"),
      callerUsername: String(callerName || "Test Caller"),
      callMessageId: resolvedTestId,
      conversationId: resolvedTestId,
      callId: resolvedTestId,
      testId: resolvedTestId,
      isTest: "1",
      ts,
      ttlMs: String(safeTtlMs),
      ringDeadline: String(Date.now() + safeTtlMs),
    };
    if (dataTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: dataTokens,
          data,
          android: { priority: "high", ttl: safeTtlMs },
        })
      );
    }
    if (notifTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: notifTokens,
          notification: {
            title: String(callerName || "Incoming call"),
            body: "Incoming voice call",
          },
          data,
          android: {
            priority: "high",
            ttl: safeTtlMs,
            notification: {
              channelId: "calls_v2",
              sound: "default",
              visibility: "public",
              tag: `call-${resolvedTestId}`,
            },
          },
        })
      );
    }
  } else {
    const dataTokens = [];
    const notifTokens = [];
    for (const d of deviceList) {
      if (d.capabilities?.dataMessages === true) dataTokens.push(d.token);
      else notifTokens.push(d.token);
    }
    const baseData = {
      type: "message",
      conversationId: resolvedTestId,
      conversationType: "dm",
      conversationName: "Test notification",
      messageId: resolvedTestId,
      senderId: String(userId || "test"),
      senderName: "Requin Chat",
      messageType: "dm",
      testId: resolvedTestId,
      ts,
    };
    if (dataTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: dataTokens,
          data: { ...baseData, text: "Test notification" },
          android: { priority: "high", ttl: 86400 * 1000 },
        })
      );
    }
    if (notifTokens.length > 0) {
      tasks.push(
        sendFcmMulticast({
          tokens: notifTokens,
          notification: { title: "Requin Chat", body: "Test notification" },
          data: baseData,
          android: {
            priority: "high",
            notification: {
              channelId: "messages_v3",
              sound: "default",
              tag: resolvedTestId,
            },
          },
        })
      );
    }
  }

  const results = await Promise.all(tasks);
  const sent = results.reduce((s, r) => s + (r?.sent || 0), 0);
  const failed = results.reduce((s, r) => s + (r?.failed || 0), 0);
  const errorCodes = results.flatMap((r) => r?.errorCodes || []);
  recordPushAttempt(userId, {
    type: attemptType,
    sent,
    failed,
    errorCodes,
    skipReason: null,
  });
  logPushDispatch({
    kind: attemptType,
    recipients: 1,
    devices: deviceList.length,
    sent,
    failed,
    errorCodes,
  });
  return {
    fcmConfigured: true,
    type: normalizedType,
    testId: resolvedTestId,
    sent,
    failed,
    errorCodes,
  };
}

module.exports = {
  setSocketContext,
  isPushConfigured,
  isFcmConfigured,
  getFcmProjectId,
  getFcmDiagnostics,
  ensureFcmDiagnostics,
  getVapidPublicKey,
  buildNotificationPreview,
  createAndDispatchNotifications,
  setDeviceForeground,
  clearSocketForeground,
  isDeviceForeground,
  hasUserForegroundDevice,
  getLastPushAttempt,
  hasUserCallTokens,
  sendFcmCallInvite,
  sendFcmCallCancelled,
  sendFcmMissedCall,
  sendFcmTestPush,
};
