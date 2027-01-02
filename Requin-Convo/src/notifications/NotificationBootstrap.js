import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, DeviceEventEmitter, Modal, Platform, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { useCall } from "../calls/CallContext";
import { markDelivered } from "../api/messages";
import {
  emitAppState,
  reRegisterSocketUser,
  waitForSocketConnected,
} from "../socket/socket";
import { getCache } from "../utils/cache";
import { toId } from "../utils/format";
import { getNotifications, PUSH_ENABLED } from "../config/features";
import { isCallTerminated, markCallTerminated } from "../calls/constants";
import { appendDiagLog } from "./diagnosticsLog";
import {
  cancelIncomingCallNotification,
  getActiveCallNotification,
  getFullScreenIntentStatus,
  getIncomingCallChannelStatus,
  getNotifee,
  openFullScreenIntentSettings,
  openIncomingCallChannelSettings,
  registerForegroundNotifeeHandler,
} from "../calls/callNotifications";

const FSI_PROMPT_KEY = "@requin:fsiPromptShown";
import { consumePendingMessageNav } from "./messageNotifications";
import {
  dismissConversationNotifications,
  ensurePermission,
  getNotificationPermissionStatus,
  hasAskedNotificationPermission,
  markNotificationPermissionAsked,
  registerDevice,
  setupNotificationChannels,
} from "./pushClient";

export default function NotificationBootstrap({ navigationRef }) {
  const { user, token, loading } = useAuth();
  const { theme } = useTheme();
  const { showAlert, confirm } = useAlert();
  const { callState } = useCall();

  const [connectingCall, setConnectingCall] = useState(false);
  const callWaitTimerRef = useRef(null);
  const pendingActionRef = useRef(null);
  const promptedUserRef = useRef("");
  const lastRegisteredUidRef = useRef("");
  const channelCheckedRef = useRef(false);

  const resolveConversationTitle = useCallback(
    (cid, convType) => {
      if (!user?._id || !cid) return "";
      const key = `chats:list:${toId(user?.orgId) || "org"}:${toId(user._id)}`;
      const cached = getCache(key);
      if (!Array.isArray(cached)) return "";
      const match = cached.find(
        (c) =>
          toId(c?.conversationId) === toId(cid) &&
          (!convType || c?.type === convType)
      );
      return match?.title ? String(match.title) : "";
    },
    [user?._id, user?.orgId]
  );

  const executeNotificationAction = useCallback(
    async (data) => {
      if (!data || typeof data !== "object") return;
      const type = String(data.type || "");
      const callId = String(data.callId || data.callMessageId || "").trim();
      if (type === "call_cancel" || type === "call-cancelled") {
        markCallTerminated(callId);
        if (callWaitTimerRef.current) {
          clearTimeout(callWaitTimerRef.current);
          callWaitTimerRef.current = null;
        }
        setConnectingCall(false);
        try {
          getNotifications()?.dismissAllNotificationsAsync?.()?.catch?.(() => {});
        } catch {
          // ignore
        }
        cancelIncomingCallNotification(data?.callerId || "").catch(() => {});
        DeviceEventEmitter.emit("rq-call-cancelled", data);
        return;
      }

      if (type === "call") {
        if (String(data.isTest || "") === "1") {
          DeviceEventEmitter.emit("rq-callui-press", {
            action: "open",
            ...data,
          });
          return;
        }
        const tsNum = Number(data.ts || 0);
        const ttlNum = Number(data.ttlMs || 40000);
        const ringDeadline = Number(
          data.ringDeadline || (tsNum > 0 ? tsNum + ttlNum : 0)
        );
        if (
          isCallTerminated(callId) ||
          (ringDeadline > 0 && Date.now() >= ringDeadline)
        ) {
          try {
            getNotifications()?.dismissAllNotificationsAsync?.()?.catch?.(() => {});
          } catch {
            // ignore
          }
          showAlert({
            type: "info",
            title: "Call unavailable",
            message: "The call has ended or was missed",
          });
          return;
        }
        appendDiagLog({
          source: "notifBootstrap",
          event: "call-action-push-ui",
          type: "call",
          testId: callId,
          ok: true,
        });
        setConnectingCall(false);
        DeviceEventEmitter.emit("rq-call-from-push", data);
        waitForSocketConnected(5000)
          .then(() => reRegisterSocketUser())
          .catch(() => {});
        return;
      }

      if (!navigationRef?.isReady?.()) return;

      if (type === "message") {
        const cid = toId(data.conversationId);
        if (!cid) return;
        const convType = String(data.conversationType || "dm");
        const resolvedTitle =
          String(data.conversationName || "").trim() ||
          resolveConversationTitle(cid, convType) ||
          "Chat";
        navigationRef.navigate("Chat", {
          conversationId: cid,
          type: convType,
          title: resolvedTitle,
        });
      }
    },
    [navigationRef, resolveConversationTitle]
  );

  // Setup Android channels & foreground Notifee listener on mount
  useEffect(() => {
    if (!PUSH_ENABLED) return undefined;
    Promise.resolve(setupNotificationChannels()).catch(() => {});
    const notifeeMod = getNotifee();
    if (notifeeMod?.default?.getInitialNotification) {
      notifeeMod.default
        .getInitialNotification()
        .then((initial) => {
          const data = initial?.notification?.data;
          if (data?.type === "call") {
            if (user?._id && token && !loading) {
              executeNotificationAction(data);
            } else {
              pendingActionRef.current = data;
            }
            return;
          }
          if (data?.type === "message" && data?.conversationId) {
            const payload = {
              type: "message",
              conversationId: data.conversationId,
              conversationType: data.conversationType || "dm",
              conversationName: data.conversationName || data.senderName || "Chat",
            };
            if (user?._id && token && !loading) {
              executeNotificationAction(payload);
            } else {
              pendingActionRef.current = payload;
            }
          }
        })
        .catch(() => {});
    }
    const openSub = DeviceEventEmitter.addListener("rq-notif-open-chat", (nav) => {
      if (!nav?.conversationId) return;
      const payload = {
        type: "message",
        conversationId: nav.conversationId,
        conversationType: nav.conversationType || "dm",
        conversationName: nav.title || "Chat",
      };
      if (user?._id && token && !loading) {
        executeNotificationAction(payload);
      } else {
        pendingActionRef.current = payload;
      }
    });
    const callPressSub = DeviceEventEmitter.addListener("rq-callui-press", (data) => {
      if (!data || String(data.isTest || "") === "1") return;
      executeNotificationAction({ ...data, type: "call" });
    });
    const unsubNotifee = registerForegroundNotifeeHandler();
    return () => {
      openSub?.remove?.();
      callPressSub?.remove?.();
      unsubNotifee?.();
    };
  }, [user?._id, token, loading, executeNotificationAction]);

  // Capture cold-start & runtime notification taps
  useEffect(() => {
    if (!PUSH_ENABLED) return undefined;
    const Notifications = getNotifications();
    if (!Notifications) return undefined;

    let mounted = true;
    try {
      Notifications.getLastNotificationResponseAsync()
        .then((resp) => {
          if (!mounted || !resp) return;
          const data = resp?.notification?.request?.content?.data;
          if (data) {
            pendingActionRef.current = data;
            if (user?._id && token && !loading) {
              const act = pendingActionRef.current;
              pendingActionRef.current = null;
              executeNotificationAction(act);
            }
          }
        })
        .catch(() => {});
    } catch {
      // ignore
    }

    let sub = null;
    let recvSub = null;
    try {
      sub = Notifications.addNotificationResponseReceivedListener((resp) => {
        const data = resp?.notification?.request?.content?.data;
        if (!data) return;
        if (user?._id && token && !loading) {
          executeNotificationAction(data);
        } else {
          pendingActionRef.current = data;
        }
      });
    } catch {
      sub = null;
    }

    try {
      if (Notifications.addNotificationReceivedListener) {
        recvSub = Notifications.addNotificationReceivedListener((notif) => {
          const data = notif?.request?.content?.data;
          const t = String(data?.type || "");
          if (t === "call_cancel" || t === "call-cancelled") {
            markCallTerminated(data?.callId || data?.callMessageId);
            try {
              Notifications.dismissAllNotificationsAsync?.()?.catch?.(() => {});
            } catch {
              // ignore
            }
            cancelIncomingCallNotification(data?.callerId || "").catch(() => {});
            if (callWaitTimerRef.current) {
              clearTimeout(callWaitTimerRef.current);
              callWaitTimerRef.current = null;
            }
            setConnectingCall(false);
            DeviceEventEmitter.emit("rq-call-cancelled", data);
          }
        });
      }
    } catch {
      recvSub = null;
    }

    return () => {
      mounted = false;
      try {
        sub?.remove?.();
      } catch {
        // ignore
      }
      try {
        recvSub?.remove?.();
      } catch {
        // ignore
      }
    };
  }, [user?._id, token, loading, executeNotificationAction]);

  // Flush queued notification tap once session is ready
  useEffect(() => {
    if (!user?._id || !token || loading) return;
    if (pendingActionRef.current) {
      const data = pendingActionRef.current;
      pendingActionRef.current = null;
      executeNotificationAction(data);
    }
    consumePendingMessageNav()
      .then((nav) => {
        if (nav?.conversationId) {
          executeNotificationAction({
            type: "message",
            conversationId: nav.conversationId,
            conversationType: nav.conversationType || "dm",
            conversationName: nav.title || "Chat",
          });
        }
      })
      .catch(() => {});
  }, [user?._id, token, loading, executeNotificationAction]);

  // Always register device on login/restore/userChanged (never gated on permission prompt)
  useEffect(() => {
    if (!PUSH_ENABLED || !getNotifications()) return;
    if (!user?._id || !token || loading) return;

    const uid = String(user._id);
    const trigger =
      lastRegisteredUidRef.current && lastRegisteredUidRef.current !== uid
        ? "userChanged"
        : lastRegisteredUidRef.current === uid
        ? "login"
        : "restore";
    lastRegisteredUidRef.current = uid;

    registerDevice({ userId: uid, trigger }).catch(() => {});

    if (!channelCheckedRef.current) {
      channelCheckedRef.current = true;
      getIncomingCallChannelStatus()
        .then(async (status) => {
          if (status && (status.blocked || status.importance < 4)) {
            const open = await confirm({
              title: "Incoming call alerts disabled",
              message:
                "Allow notifications and sound for Incoming Calls so calls ring when the app is closed.",
              confirmText: "Open settings",
              cancelText: "Later",
            });
            if (open) {
              await openIncomingCallChannelSettings();
            }
          }
        })
        .catch(() => {});

      if (Platform.OS === "android") {
        getFullScreenIntentStatus()
          .then(async (fsiStatus) => {
            if (fsiStatus !== 0) return;
            const already = await AsyncStorage.getItem(FSI_PROMPT_KEY).catch(
              () => null
            );
            if (already) return;
            await AsyncStorage.setItem(FSI_PROMPT_KEY, "1").catch(() => {});
            showAlert({
              type: "warning",
              title: "Allow full-screen calls",
              message:
                "Without full-screen permission, incoming calls appear only as a banner when your phone is locked.",
              buttons: [
                { text: "Later", style: "cancel" },
                {
                  text: "Open settings",
                  onPress: () => {
                    openFullScreenIntentSettings().catch(() => {});
                  },
                },
              ],
            });
          })
          .catch(() => {});
      }
    }

    if (promptedUserRef.current === uid) return;
    promptedUserRef.current = uid;

    (async () => {
      try {
        await setupNotificationChannels();
        const cur = await getNotificationPermissionStatus();
        if (cur.granted) return;
        const alreadyAsked = await hasAskedNotificationPermission();
        if (alreadyAsked) return;

        await markNotificationPermissionAsked();
        const allow = await confirm({
          title: "Enable notifications",
          message:
            "Allow notifications so you never miss new messages and incoming calls.",
          confirmText: "Allow",
          cancelText: "Not now",
        });
        if (allow) {
          const res = await ensurePermission();
          if (res.granted) {
            await registerDevice({ userId: uid, trigger: "login", force: true });
          }
        }
      } catch {
        // ignore
      }
    })();
  }, [user?._id, token, loading, confirm]);

  // Push token rotation & foreground 24h refresh + app-state heartbeat
  useEffect(() => {
    if (!user?._id || !token) return undefined;
    const uid = String(user._id);

    let tokenSub = null;
    if (PUSH_ENABLED) {
      try {
        const Notifications = getNotifications();
        if (Notifications?.addPushTokenListener) {
          tokenSub = Notifications.addPushTokenListener((pushToken) => {
            const raw = typeof pushToken?.data === "string" ? pushToken.data : "";
            if (raw) {
              registerDevice({
                userId: uid,
                trigger: "tokenRefresh",
                explicitToken: raw,
              });
            }
          });
        }
      } catch {
        tokenSub = null;
      }
    }

    let heartbeatTimer = null;
    let activeCallCheckTimer = null;
    const stopHeartbeat = () => {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };
    const startHeartbeat = () => {
      if (!PUSH_ENABLED || heartbeatTimer) return;
      heartbeatTimer = setInterval(() => {
        if (AppState.currentState === "active") {
          emitAppState(true);
        }
      }, 20000);
    };

    if (AppState.currentState === "active") {
      emitAppState(true);
      startHeartbeat();
      markDelivered().catch(() => {});
    }

    const appSub = AppState.addEventListener("change", (nextState) => {
      const isFg = nextState === "active";
      if (isFg) {
        emitAppState(true);
        startHeartbeat();
        markDelivered().catch(() => {});
        if (PUSH_ENABLED) {
          registerDevice({ userId: uid, trigger: "foreground" });
          getActiveCallNotification()
            .then((activeData) => {
              if (!activeData || String(activeData.isTest || "") === "1") return;
              if (callState?.state && callState.state !== "idle") return;
              if (activeCallCheckTimer) clearTimeout(activeCallCheckTimer);
              activeCallCheckTimer = setTimeout(() => {
                activeCallCheckTimer = null;
                getActiveCallNotification()
                  .then((stillActive) => {
                    if (stillActive && (!callState?.state || callState.state === "idle")) {
                      cancelIncomingCallNotification(stillActive.callerId || "").catch(() => {});
                      showAlert({
                        type: "info",
                        title: "Missed call",
                        message: "The call has ended or was missed",
                      });
                    }
                  })
                  .catch(() => {});
              }, 6000);
            })
            .catch(() => {});
        }
      } else {
        emitAppState(false);
        stopHeartbeat();
      }
    });

    return () => {
      stopHeartbeat();
      if (activeCallCheckTimer) clearTimeout(activeCallCheckTimer);
      try {
        tokenSub?.remove?.();
      } catch {
        // ignore
      }
      appSub?.remove?.();
    };
  }, [user?._id, token]);

  // Dismiss presented notifications when opening a Chat screen
  useEffect(() => {
    if (!PUSH_ENABLED) return undefined;
    const ref = navigationRef;
    if (!ref?.addListener) return undefined;
    const unsub = ref.addListener("state", () => {
      try {
        const route = ref.getCurrentRoute?.();
        if (route?.name === "Chat" && route?.params?.conversationId) {
          dismissConversationNotifications(route.params.conversationId);
        }
      } catch {
        // ignore
      }
    });
    return unsub;
  }, [navigationRef]);

  useEffect(() => {
    if (!connectingCall) return;
    if (callState?.state && callState.state !== "idle") {
      if (callWaitTimerRef.current) {
        clearTimeout(callWaitTimerRef.current);
        callWaitTimerRef.current = null;
      }
      setConnectingCall(false);
    }
  }, [connectingCall, callState?.state]);

  if (!connectingCall) return null;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={bootstrapStyles.backdrop}>
        <View
          style={[
            bootstrapStyles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <ActivityIndicator size="small" color={theme.primary} />
          <Text style={[bootstrapStyles.text, { color: theme.text }]}>
            Connecting to the call...
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const bootstrapStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: {
    fontSize: 14.5,
    fontWeight: "600",
  },
});
