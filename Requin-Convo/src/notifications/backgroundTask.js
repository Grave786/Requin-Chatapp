import {
  MESSAGE_DATA_ENABLED,
  PUSH_ENABLED,
  getNotifications,
} from "../config/features";
import {
  cancelIncomingCallNotification,
  displayIncomingCallNotification,
  getNotifee,
} from "../calls/callNotifications";
import { showMessageNotification } from "./messageNotifications";

export const CALL_PUSH_TASK = "REQUIN-CALL-PUSH-TASK";

let taskRegistered = false;
let registerAttempted = false;

function logBgPush(msg) {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.log(`[bgpush] ${msg}`);
  }
}

export function isBackgroundTaskRegistered() {
  return taskRegistered;
}

export function getBackgroundCapabilities() {
  if (!PUSH_ENABLED) {
    return { dataMessages: false, callUi: false };
  }
  const active = Boolean(taskRegistered && getNotifee());
  return {
    dataMessages: Boolean(MESSAGE_DATA_ENABLED && active),
    callUi: active,
  };
}

export function parseTaskDataPayload(rawData) {
  if (!rawData || typeof rawData !== "object") return {};
  let parsed = rawData?.data || rawData?.notification?.data || rawData;
  if (typeof rawData?.dataString === "string" && rawData.dataString.trim()) {
    try {
      const fromStr = JSON.parse(rawData.dataString);
      if (fromStr && typeof fromStr === "object") {
        parsed = fromStr;
      }
    } catch {
      // keep existing parsed
    }
  }
  if (parsed && typeof parsed.data === "object" && !parsed.type) {
    parsed = parsed.data;
  }
  return parsed && typeof parsed === "object" ? parsed : {};
}

// Separate message data-push handler hook
export async function handleMessageData(data) {
  await showMessageNotification(data);
}

export function registerBackgroundNotificationTask() {
  if (!PUSH_ENABLED || registerAttempted) return;
  registerAttempted = true;

  try {
    const TaskManager = require("expo-task-manager");
    const Notifications = getNotifications();
    if (!TaskManager?.defineTask || !Notifications?.registerTaskAsync) {
      return;
    }

    if (!TaskManager.isTaskDefined?.(CALL_PUSH_TASK)) {
      TaskManager.defineTask(CALL_PUSH_TASK, async ({ data, error }) => {
        try {
          if (error || !data) return;
          const payload = parseTaskDataPayload(data);
          const msgType = String(payload?.type || "").trim();
          if (!msgType) return;
          logBgPush(`data type=${msgType}`);

          if (msgType === "call") {
            await displayIncomingCallNotification(payload);
          } else if (msgType === "call-cancelled" || msgType === "call_cancel") {
            await cancelIncomingCallNotification(payload?.callerId || "");
          } else if (msgType === "message") {
            await handleMessageData(payload);
          }
        } catch {
          // never throw out of background task
        }
      });
    }

    Promise.resolve(Notifications.registerTaskAsync(CALL_PUSH_TASK))
      .then(() => {
        taskRegistered = true;
        logBgPush("task registered");
      })
      .catch(() => {
        taskRegistered = false;
      });
  } catch {
    taskRegistered = false;
  }
}
