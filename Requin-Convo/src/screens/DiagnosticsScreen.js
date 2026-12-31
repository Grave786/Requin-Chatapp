import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  DeviceEventEmitter,
  Linking,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { getDeviceStatusApi, sendTestPushApi } from "../api/devices";
import { getNotifications, PUSH_ENABLED } from "../config/features";
import {
  getDeviceId,
  getNotificationPermissionStatus,
  hasLocalPushToken,
  setupNotificationChannels,
} from "../notifications/pushClient";
import {
  CALL_PUSH_TASK,
  isBackgroundTaskRegistered,
} from "../notifications/backgroundTask";
import {
  ensureMessageChannel,
  MESSAGE_CHANNEL_ID,
} from "../notifications/messageNotifications";
import {
  ensureIncomingCallChannel,
  getFullScreenIntentStatus,
  getNotifee,
  INCOMING_CALL_CHANNEL_ID,
} from "../calls/callNotifications";
import {
  clearDiagLogs,
  DIAG_LOG_UPDATED_EVENT,
  getDiagLogs,
} from "../notifications/diagnosticsLog";
import { getRememberPref, getToken } from "../storage/secureStore";
import { getSocket } from "../socket/socket";
import { formatMessageTime } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";

export function hasDiagnosticsPermission(user) {
  const role = String(user?.globalRole || user?.role || "")
    .toLowerCase()
    .trim();
  if (role === "super_admin") return true;
  const perms = Array.isArray(user?.permissions) ? user.permissions : [];
  return perms.includes("*") || perms.includes("diagnostics:view");
}

function StatusBadge({ status, theme }) {
  const cfg =
    status === "PASS"
      ? { bg: "#10B98122", fg: "#10B981", label: "PASS" }
      : status === "FAIL"
      ? { bg: "#EF444422", fg: "#EF4444", label: "FAIL" }
      : { bg: "#F59E0B22", fg: "#F59E0B", label: "CANNOT CHECK" };
  return (
    <View style={[styles.badge, { backgroundColor: cfg.bg }]}>
      <Text style={[styles.badgeText, { color: cfg.fg }]}>{cfg.label}</Text>
    </View>
  );
}

export default function DiagnosticsScreen({ navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();
  const allowed = hasDiagnosticsPermission(user);

  const [loading, setLoading] = useState(true);
  const [checks, setChecks] = useState([]);
  const [serverStatus, setServerStatus] = useState(null);
  const [deviceId, setDeviceId] = useState("");
  const [logs, setLogs] = useState([]);
  const [testingType, setTestingType] = useState("");
  const [activeTest, setActiveTest] = useState(null); // { type, testId, sentOk, sentAt }

  const refreshLogs = useCallback(async () => {
    const items = await getDiagLogs();
    setLogs(items);
  }, []);

  const runDiagnostics = useCallback(async () => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const did = await getDeviceId();
      setDeviceId(did);

      const notifeeMod = getNotifee();
      let taskManagerMod = null;
      try {
        taskManagerMod = require("expo-task-manager");
      } catch {
        taskManagerMod = null;
      }

      const [
        perm,
        tokenOk,
        serverRes,
        fsiStatus,
        rememberPref,
        authToken,
        recentLogs,
      ] = await Promise.all([
        PUSH_ENABLED
          ? getNotificationPermissionStatus()
          : Promise.resolve({ granted: false, status: "disabled" }),
        PUSH_ENABLED ? hasLocalPushToken() : Promise.resolve(false),
        getDeviceStatusApi(did).catch((err) => ({
          _error: err?.response?.data?.msg || err?.message || "Request failed",
        })),
        PUSH_ENABLED ? getFullScreenIntentStatus() : Promise.resolve(null),
        getRememberPref(),
        getToken(),
        getDiagLogs(),
      ]);

      setLogs(recentLogs);
      const srvOk = Boolean(serverRes && !serverRes._error);
      setServerStatus(srvOk ? serverRes : null);

      let msgChannel = null;
      let callChannel = null;
      let batteryOptEnabled = null;
      if (notifeeMod?.default) {
        try {
          await setupNotificationChannels();
          await ensureMessageChannel();
          await ensureIncomingCallChannel();
          msgChannel = await notifeeMod.default.getChannel(MESSAGE_CHANNEL_ID);
          callChannel = await notifeeMod.default.getChannel(INCOMING_CALL_CHANNEL_ID);
        } catch {
          // handled below
        }
        try {
          batteryOptEnabled = await notifeeMod.default.isBatteryOptimizationEnabled();
        } catch {
          batteryOptEnabled = null;
        }
      }

      let taskRegistered = isBackgroundTaskRegistered();
      if (!taskRegistered && taskManagerMod?.isTaskRegisteredAsync) {
        try {
          taskRegistered = await taskManagerMod.isTaskRegisteredAsync(CALL_PUSH_TASK);
        } catch {
          taskRegistered = false;
        }
      }

      let micGranted = null;
      let camGranted = null;
      if (Platform.OS === "android") {
        try {
          micGranted = await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
          );
          camGranted = await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.CAMERA
          );
        } catch {
          micGranted = null;
          camGranted = null;
        }
      }

      const sock = getSocket();
      const socketConnected = Boolean(sock?.connected);

      const list = [
        {
          id: "notifPerm",
          title: "Notification permission",
          status: !PUSH_ENABLED
            ? "FAIL"
            : perm?.granted
            ? "PASS"
            : "FAIL",
          reason: !PUSH_ENABLED
            ? "Push disabled in Expo Go / env"
            : perm?.granted
            ? "POST_NOTIFICATIONS granted"
            : `Status: ${perm?.status || "denied"}`,
          fix: perm?.granted
            ? ""
            : "Open App Settings -> Notifications and allow notifications.",
        },
        {
          id: "msgChannel",
          title: `Message channel (${MESSAGE_CHANNEL_ID})`,
          status: !notifeeMod
            ? "CANNOT CHECK"
            : msgChannel && !msgChannel.blocked && Number(msgChannel.importance || 0) >= 4
            ? "PASS"
            : "FAIL",
          reason: !notifeeMod
            ? "Notifee native module not loaded"
            : !msgChannel
            ? "Channel not created yet"
            : `blocked=${Boolean(msgChannel.blocked)}, importance=${msgChannel.importance}, sound=${msgChannel.sound || "none"}`,
          fix:
            msgChannel && !msgChannel.blocked && Number(msgChannel.importance || 0) >= 4
              ? ""
              : "Open Message Channel Settings, enable notifications with sound & pop-on-screen.",
        },
        {
          id: "callChannel",
          title: `Call channel (${INCOMING_CALL_CHANNEL_ID})`,
          status: !notifeeMod
            ? "CANNOT CHECK"
            : callChannel && !callChannel.blocked && Number(callChannel.importance || 0) >= 4
            ? "PASS"
            : "FAIL",
          reason: !notifeeMod
            ? "Notifee native module not loaded"
            : !callChannel
            ? "Channel not created yet"
            : `blocked=${Boolean(callChannel.blocked)}, importance=${callChannel.importance}, sound=${callChannel.sound || "none"}`,
          fix:
            callChannel && !callChannel.blocked && Number(callChannel.importance || 0) >= 4
              ? ""
              : "Open Call Channel Settings and set importance to Urgent/High with sound.",
        },
        {
          id: "fsi",
          title: "Full-screen intent permission",
          status:
            fsiStatus === null || fsiStatus === undefined
              ? "CANNOT CHECK"
              : fsiStatus === 1 || fsiStatus === true
              ? "PASS"
              : "FAIL",
          reason:
            fsiStatus === null || fsiStatus === undefined
              ? "Notifee unavailable or Android < 14"
              : fsiStatus === 1 || fsiStatus === true
              ? "Allowed for incoming call screen"
              : "Full-screen intent denied on Android 14+",
          fix:
            fsiStatus === 1 || fsiStatus === true
              ? ""
              : "Open App Settings -> Full screen notifications / Appear on top and allow.",
        },
        {
          id: "battery",
          title: "Battery optimization",
          status:
            batteryOptEnabled === null
              ? "CANNOT CHECK"
              : batteryOptEnabled === false
              ? "PASS"
              : "FAIL",
          reason:
            batteryOptEnabled === null
              ? "Notifee native module unavailable to query power state"
              : batteryOptEnabled === false
              ? "Unrestricted (optimization disabled)"
              : "Battery optimization is enabled; background pushes may be delayed",
          fix:
            batteryOptEnabled === false
              ? ""
              : "Open Battery Optimization Settings and set Requin Chat to Unrestricted.",
        },
        {
          id: "modules",
          title: "Notifee & TaskManager loaded",
          status: notifeeMod && taskManagerMod?.defineTask ? "PASS" : "FAIL",
          reason: `Notifee=${Boolean(notifeeMod)}, TaskManager=${Boolean(
            taskManagerMod?.defineTask
          )}`,
          fix:
            notifeeMod && taskManagerMod?.defineTask
              ? ""
              : "Use an EAS/dev-client APK build (not Expo Go).",
        },
        {
          id: "bgTask",
          title: `Background task (${CALL_PUSH_TASK})`,
          status: taskRegistered ? "PASS" : "FAIL",
          reason: taskRegistered
            ? "Task is defined and registered"
            : "Background notification task not registered",
          fix: taskRegistered
            ? ""
            : "Restart app in dev-client/APK and verify expo-task-manager.",
        },
        {
          id: "registration",
          title: "FCM token & server registration",
          status:
            tokenOk && srvOk && serverRes.thisDeviceRegistered ? "PASS" : "FAIL",
          reason: !tokenOk
            ? "No local FCM device token"
            : !srvOk
            ? `Backend unreachable: ${serverRes?._error || "error"}`
            : serverRes.thisDeviceRegistered
            ? `Registered (lastSeen=${
                serverRes.lastRegistrationAt
                  ? formatMessageTime(serverRes.lastRegistrationAt)
                  : "unknown"
              })`
            : "Local token exists but this deviceId is not registered on backend",
          fix:
            tokenOk && srvOk && serverRes.thisDeviceRegistered
              ? ""
              : "Ensure google-services.json matches package and re-open Notification Settings / re-login.",
        },
        {
          id: "rememberMe",
          title: "Remember me & auth token",
          status: rememberPref && authToken ? "PASS" : "FAIL",
          reason: `rememberMe=${Boolean(rememberPref)}, tokenPresent=${Boolean(
            authToken
          )}`,
          fix:
            rememberPref && authToken
              ? ""
              : "Log in with 'Remember me' enabled so background reply/read has a token.",
        },
        {
          id: "socket",
          title: "Socket.IO connection",
          status: socketConnected ? "PASS" : "FAIL",
          reason: socketConnected ? "Connected" : "Disconnected",
          fix: socketConnected
            ? ""
            : "Check network connectivity and backend availability.",
        },
        {
          id: "mediaPerms",
          title: "Microphone & camera permissions",
          status:
            micGranted === null || camGranted === null
              ? "CANNOT CHECK"
              : micGranted && camGranted
              ? "PASS"
              : "FAIL",
          reason:
            micGranted === null
              ? "Platform check unavailable"
              : `mic=${Boolean(micGranted)}, camera=${Boolean(camGranted)}`,
          fix:
            micGranted && camGranted
              ? ""
              : "Open App Settings -> Permissions and allow Microphone and Camera.",
        },
        {
          id: "server",
          title: "Backend push status",
          status:
            srvOk && serverRes.fcmConfigured && serverRes.dataMessages
              ? "PASS"
              : srvOk
              ? "FAIL"
              : "FAIL",
          reason: !srvOk
            ? serverRes?._error || "Failed to fetch /api/devices/status"
            : `fcmConfigured=${Boolean(serverRes.fcmConfigured)}, dataMessages=${Boolean(
                serverRes.dataMessages
              )}, foreground=${Boolean(serverRes.foreground)}, lastPush=${
                serverRes.lastPushAttempt
                  ? `${serverRes.lastPushAttempt.type} sent=${serverRes.lastPushAttempt.sent} failed=${serverRes.lastPushAttempt.failed} err=${serverRes.lastPushAttempt.errorCode || "none"} skip=${serverRes.lastPushAttempt.skipReason || "none"}`
                  : "none"
              }`,
          fix:
            srvOk && serverRes.fcmConfigured && serverRes.dataMessages
              ? ""
              : "Verify FIREBASE_SERVICE_ACCOUNT_BASE64 on backend and re-register device.",
        },
      ];

      setChecks(list);
    } finally {
      setLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    runDiagnostics();
    const sub = DeviceEventEmitter.addListener(DIAG_LOG_UPDATED_EVENT, () => {
      refreshLogs();
    });
    return () => sub?.remove?.();
  }, [runDiagnostics, refreshLogs]);

  const handleTestPush = async (type) => {
    if (testingType) return;
    const testId = `diag-${type}-${Date.now()}`;
    setTestingType(type);
    setActiveTest({ type, testId, sentOk: null, error: "" });
    try {
      const res = await sendTestPushApi({
        deviceId,
        delaySec: 5,
        type,
        testId,
      });
      setActiveTest({
        type,
        testId,
        sentOk: Boolean(res?.ok),
        error: res?.fcmConfigured === false ? "FCM not configured on server" : "",
      });
      showAlert({
        type: "info",
        title: `Test ${type} scheduled`,
        message:
          "Sending in 5 seconds. Background or lock your phone now, then return to check Sent vs Received vs Displayed.",
      });
    } catch (err) {
      setActiveTest({
        type,
        testId,
        sentOk: false,
        error: err?.response?.data?.msg || err?.message || "Failed to send",
      });
    } finally {
      setTestingType("");
    }
  };

  const handleCopyReport = async () => {
    const lines = [
      `Requin Chat Diagnostics (${new Date().toISOString()})`,
      `DeviceId: ${deviceId || "unknown"}`,
      "",
      "=== CHECKS ===",
      ...checks.map(
        (c) => `[${c.status}] ${c.title}: ${c.reason}${c.fix ? ` | Fix: ${c.fix}` : ""}`
      ),
      "",
      "=== SERVER STATUS ===",
      serverStatus ? JSON.stringify(serverStatus) : "unavailable",
      "",
      "=== RECENT LOGS (up to 30) ===",
      ...logs
        .slice(0, 30)
        .map(
          (l) =>
            `${l.ts} [${l.ok ? "OK" : "ERR"}] ${l.source}.${l.event} type=${l.type || "-"} testId=${l.testId || "-"} ${l.detail || ""}`
        ),
    ];
    await Clipboard.setStringAsync(lines.join("\n"));
    showAlert({
      type: "success",
      title: "Copied",
      message: "Diagnostics report copied to clipboard.",
    });
  };

  const openChannelSettings = async (channelId) => {
    const mod = getNotifee();
    if (mod?.default?.openNotificationSettings) {
      await mod.default.openNotificationSettings(channelId).catch(() => {});
    } else {
      Linking.openSettings().catch(() => {});
    }
  };

  const openBatterySettings = async () => {
    const mod = getNotifee();
    if (mod?.default?.openBatteryOptimizationSettings) {
      await mod.default.openBatteryOptimizationSettings().catch(() => {});
    } else {
      Linking.openSettings().catch(() => {});
    }
  };

  const testReceived = activeTest
    ? logs.some(
        (l) =>
          l.testId === activeTest.testId &&
          l.event === "push-received" &&
          l.ok
      )
    : false;
  const testDisplayed = activeTest
    ? logs.some(
        (l) =>
          l.testId === activeTest.testId &&
          l.event === "displayed" &&
          l.ok
      )
    : false;

  if (!allowed) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title="Diagnostics"
          showBack
          onBack={() => navigation.goBack()}
        />
        <View style={styles.center}>
          <Ionicons name="lock-closed-outline" size={36} color={theme.textMuted} />
          <Text style={[styles.deniedText, { color: theme.textSecondary }]}>
            You do not have the diagnostics:view permission.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Push & Call Diagnostics"
        showBack
        onBack={() => navigation.goBack()}
        rightActions={[
          {
            icon: "refresh",
            onPress: runDiagnostics,
            label: "Refresh diagnostics",
          },
        ]}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, 20) + 16 },
        ]}
      >
        <View style={styles.btnRow}>
          <Pressable
            onPress={() => handleTestPush("message")}
            disabled={Boolean(testingType)}
            style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
          >
            {testingType === "message" ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Test message push</Text>
            )}
          </Pressable>
          <Pressable
            onPress={() => handleTestPush("call")}
            disabled={Boolean(testingType)}
            style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
          >
            {testingType === "call" ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Test call push</Text>
            )}
          </Pressable>
        </View>

        {activeTest ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Live Test ({activeTest.type}) — {activeTest.testId}
            </Text>
            <Text style={[styles.metaText, { color: theme.textSecondary }]}>
              Sent:{" "}
              {activeTest.sentOk === null
                ? "Sending..."
                : activeTest.sentOk
                ? "YES (5s delay)"
                : `NO (${activeTest.error || "failed"})`}{" "}
              | Received: {testReceived ? "YES" : "Waiting..."} | Displayed:{" "}
              {testDisplayed ? "YES" : "Waiting..."}
            </Text>
          </View>
        ) : null}

        <View style={styles.btnRow}>
          <Pressable
            onPress={() => Linking.openSettings().catch(() => {})}
            style={[styles.secBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <Text style={[styles.secBtnText, { color: theme.text }]}>App Settings</Text>
          </Pressable>
          <Pressable
            onPress={() => openChannelSettings(MESSAGE_CHANNEL_ID)}
            style={[styles.secBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <Text style={[styles.secBtnText, { color: theme.text }]}>Msg Channel</Text>
          </Pressable>
          <Pressable
            onPress={() => openChannelSettings(INCOMING_CALL_CHANNEL_ID)}
            style={[styles.secBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <Text style={[styles.secBtnText, { color: theme.text }]}>Call Channel</Text>
          </Pressable>
          <Pressable
            onPress={openBatterySettings}
            style={[styles.secBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <Text style={[styles.secBtnText, { color: theme.text }]}>Battery Opt</Text>
          </Pressable>
          <Pressable
            onPress={handleCopyReport}
            style={[styles.secBtn, { borderColor: theme.primary, backgroundColor: theme.surface }]}
          >
            <Text style={[styles.secBtnText, { color: theme.primary }]}>Copy report</Text>
          </Pressable>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
          SYSTEM CHECKS
        </Text>
        {loading ? (
          <ActivityIndicator style={{ marginVertical: 16 }} color={theme.primary} />
        ) : (
          checks.map((c) => (
            <View
              key={c.id}
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  {c.title}
                </Text>
                <StatusBadge status={c.status} theme={theme} />
              </View>
              <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                {c.reason}
              </Text>
              {c.fix ? (
                <Text style={[styles.fixText, { color: theme.primary }]}>
                  Fix: {c.fix}
                </Text>
              ) : null}
            </View>
          ))
        )}

        <View style={[styles.rowBetween, { marginTop: 12 }]}>
          <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
            LOCAL LOG (LAST {logs.length}/100)
          </Text>
          <Pressable
            onPress={() => clearDiagLogs().then(refreshLogs)}
            hitSlop={8}
          >
            <Text style={{ color: theme.primary, fontSize: 12.5, fontWeight: "600" }}>
              Clear
            </Text>
          </Pressable>
        </View>

        {logs.length === 0 ? (
          <Text style={[styles.metaText, { color: theme.textMuted }]}>
            No diagnostic events recorded yet.
          </Text>
        ) : (
          logs.map((l, idx) => (
            <View
              key={`${l.ts}-${idx}`}
              style={[
                styles.logRow,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text
                style={[
                  styles.logTitle,
                  { color: l.ok ? theme.text : "#EF4444" },
                ]}
              >
                {l.source}.{l.event} {l.type ? `(${l.type})` : ""}{" "}
                {l.testId ? `[${l.testId}]` : ""}
              </Text>
              <Text style={[styles.logMeta, { color: theme.textMuted }]}>
                {l.ts} {l.detail ? `— ${l.detail}` : ""}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 14, gap: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 },
  deniedText: { fontSize: 14, textAlign: "center" },
  btnRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  primaryBtn: {
    flex: 1,
    minWidth: 140,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13.5 },
  secBtn: {
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  secBtnText: { fontSize: 12.5, fontWeight: "600" },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: "700",
    letterSpacing: 0.6,
    marginTop: 6,
  },
  card: {
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitle: { fontSize: 13.5, fontWeight: "700", flex: 1 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: "800" },
  metaText: { fontSize: 12.5, lineHeight: 17 },
  fixText: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  logRow: {
    padding: 9,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  logTitle: { fontSize: 12.5, fontWeight: "600" },
  logMeta: { fontSize: 11 },
});
