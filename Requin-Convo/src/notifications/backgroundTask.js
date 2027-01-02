import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  MESSAGE_DATA_ENABLED,
  PUSH_ENABLED,
  getNotifications,
} from "../config/features";
import {
  LAST_CALL_PUSH_KEY,
  cancelIncomingCallNotification,
  displayIncomingCallNotification,
  getNotifee,
} from "../calls/callNotifications";
import { showMessageNotification } from "./messageNotifications";
import { appendDiagLog } from "./diagnosticsLog";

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
  return showMessageNotification({
    ...(data && typeof data === "object" ? data : {}),
    _fromBackgroundTask: true,
  });
}

export function registerBackgroundNotificationTask() {
  if (!PUSH_ENABLED || registerAttempted) return;
  registerAttempted = true;

  try {
    const TaskManager = require("expo-task-manager");
    const Notifications = getNotifications();
    if (!TaskManager?.defineTask || !Notifications?.registerTaskAsync) {
      console.warn("[push] bg task skipped: TaskManager or Notifications unavailable");
      return;
    }

    if (!TaskManager.isTaskDefined?.(CALL_PUSH_TASK)) {
      TaskManager.defineTask(CALL_PUSH_TASK, async ({ data, error }) => {
        try {
          if (error || !data) {
            console.warn(
              "[push] bg task skipped:",
              error?.message || "empty data"
            );
            return;
          }
          const payload = parseTaskDataPayload(data);
          const msgType = String(payload?.type || "").trim();
          const testId = String(payload?.testId || payload?.callId || payload?.messageId || "").trim();
          if (!msgType) {
            console.warn("[push] bg task skipped: missing payload type");
            appendDiagLog({
              source: "bgTask",
              event: "push-received",
              ok: false,
              detail: "missing payload type",
            });
            return;
          }
          logBgPush(`data type=${msgType}`);
          appendDiagLog({
            source: "bgTask",
            event: "push-received",
            type: msgType,
            testId,
            ok: true,
          });

          if (msgType === "call") {
            if (typeof __DEV__ !== "undefined" && __DEV__) {
              console.log("[callui] task data received");
            }
            AsyncStorage.setItem(LAST_CALL_PUSH_KEY, String(Date.now())).catch(
              () => {}
            );
            await displayIncomingCallNotification(payload);
          } else if (msgType === "call-cancelled" || msgType === "call_cancel") {
            await cancelIncomingCallNotification(payload?.callerId || "", payload);
          } else if (msgType === "message") {
            const shown = await handleMessageData(payload);
            if (!shown) {
              console.warn("[push] bg task message notification not shown");
            }
          }
        } catch (err) {
          console.warn("[push] bg task failed:", err?.name, err?.message);
          appendDiagLog({
            source: "bgTask",
            event: "bg-task-error",
            ok: false,
            detail: `${err?.name || "Error"}: ${err?.message || "unknown"}`,
          });
        }
      });
    }

    Promise.resolve(Notifications.registerTaskAsync(CALL_PUSH_TASK))
      .then(() => {
        taskRegistered = true;
        logBgPush("task registered");
      })
      .catch((err) => {
        console.warn("[push] registerTaskAsync failed:", err?.name, err?.message);
        taskRegistered = false;
      });
  } catch (err) {
    console.warn("[push] taskManager init failed:", err?.name, err?.message);
    taskRegistered = false;
  }
}
