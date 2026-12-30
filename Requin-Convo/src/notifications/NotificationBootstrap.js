import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, DeviceEventEmitter, Modal, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { useCall } from "../calls/CallContext";
import {
  emitAppState,
  reRegisterSocketUser,
  waitForSocketConnected,
} from "../socket/socket";
import { getCache } from "../utils/cache";
import { toId } from "../utils/format";
import { getNotifications, PUSH_ENABLED } from "../config/features";
import { isCallTerminated, markCallTerminated } from "../calls/constants";
import {
  cancelIncomingCallNotification,
  getNotifee,
  registerForegroundNotifeeHandler,
} from "../calls/callNotifications";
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
  const promptedUserRef = useRef(false);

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

      if (!navigationRef?.isReady?.()) return;

      if (type === "call") {
        const ringDeadline = Number(data.ringDeadline || 0);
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
        const remainingWait =
          ringDeadline > 0
            ? Math.min(8000, Math.max(1500, ringDeadline - Date.now()))
            : 8000;
        setConnectingCall(true);
        if (callWaitTimerRef.current) clearTimeout(callWaitTimerRef.current);
        callWaitTimerRef.current = setTimeout(() => {
          callWaitTimerRef.current = null;
          setConnectingCall(false);
          showAlert({
            type: "info",
            title: "Call unavailable",
            message: "The call has ended or was missed",
          });
        }, remainingWait);

        try {
          await waitForSocketConnected(5000);
          reRegisterSocketUser();
        } catch {
          // wait timer will handle missed state
        }
        return;
      }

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
    const unsubNotifee = registerForegroundNotifeeHandler();
    return () => {
      openSub?.remove?.();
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

  // First-time permission prompt + registration
  useEffect(() => {
    if (!PUSH_ENABLED || !getNotifications()) return;
    if (!user?._id || !token || loading || promptedUserRef.current) return;
    promptedUserRef.current = true;

    (async () => {
      try {
        await setupNotificationChannels();
        const cur = await getNotificationPermissionStatus();
        if (cur.granted) {
          await registerDevice({ force: true, retries: 3 });
          return;
        }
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
            await registerDevice({ force: true, retries: 3 });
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

    let tokenSub = null;
    if (PUSH_ENABLED) {
      try {
        const Notifications = getNotifications();
        if (Notifications?.addPushTokenListener) {
          tokenSub = Notifications.addPushTokenListener((pushToken) => {
            const raw = typeof pushToken?.data === "string" ? pushToken.data : "";
            if (raw) {
              registerDevice({ force: true, explicitToken: raw });
            }
          });
        }
      } catch {
        tokenSub = null;
      }
    }

    let heartbeatTimer = null;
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
    }

    const appSub = AppState.addEventListener("change", (nextState) => {
      const isFg = nextState === "active";
      if (isFg) {
        emitAppState(true);
        startHeartbeat();
        if (PUSH_ENABLED) {
          registerDevice();
        }
      } else {
        emitAppState(false);
        stopHeartbeat();
      }
    });

    return () => {
      stopHeartbeat();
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
