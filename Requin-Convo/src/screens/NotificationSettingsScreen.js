import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import Constants from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import {
  getAdminPushSummaryApi,
  getDevicePrefsApi,
  getDeviceStatusApi,
  sendAdminTestPushApi,
  sendTestPushApi,
  updateDevicePrefsApi,
} from "../api/devices";
import { PUSH_ENABLED } from "../config/features";
import {
  ensurePermission,
  getDeviceId,
  getLastRegistrationAt,
  getNotificationPermissionStatus,
  hasLocalPushToken,
  isPushNotificationsAvailable,
  registerDevice,
  scheduleLocalTestNotification,
  setupNotificationChannels,
} from "../notifications/pushClient";
import {
  getFullScreenIntentStatus,
  getNotifee,
  triggerTestIncomingCallNotification,
} from "../calls/callNotifications";
import { getBackgroundCapabilities } from "../notifications/backgroundTask";
import { triggerTestMessageNotification } from "../notifications/messageNotifications";
import { formatMessageTime } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";

export default function NotificationSettingsScreen({ navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();
  const isSuperAdmin =
    String(user?.globalRole || user?.role || "").toLowerCase().trim() === "super_admin";
  const isAdmin = ["admin", "super_admin", "superadmin"].includes(
    String(user?.role || user?.globalRole || "").toLowerCase().trim()
  );

  const [perm, setPerm] = useState({ granted: false, canAskAgain: true });
  const [prefs, setPrefs] = useState({
    messages: true,
    calls: true,
    showPreview: true,
  });
  const [loading, setLoading] = useState(true);
  const [deviceId, setDeviceId] = useState("");
  const [lastRegAt, setLastRegAt] = useState(0);
  const [diag, setDiag] = useState({
    runtimeSupported: isPushNotificationsAvailable(),
    hasToken: false,
    serverStatus: null,
  });
  const [fixing, setFixing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [fullScreenStatus, setFullScreenStatus] = useState(null);
  const [teamSummary, setTeamSummary] = useState(null);
  const [teamTestUid, setTeamTestUid] = useState("");
  const autoFixAttemptedRef = React.useRef(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const did = await getDeviceId();
      setDeviceId(did);
      const [
        pStatus,
        tokenOk,
        serverPrefs,
        serverStatus,
        fsiStatus,
        regTs,
        summaryRes,
      ] = await Promise.all([
        PUSH_ENABLED
          ? getNotificationPermissionStatus()
          : Promise.resolve({ granted: false, canAskAgain: false }),
        PUSH_ENABLED ? hasLocalPushToken() : Promise.resolve(false),
        PUSH_ENABLED ? getDevicePrefsApi(did).catch(() => null) : Promise.resolve(null),
        isAdmin ? getDeviceStatusApi(did).catch(() => null) : Promise.resolve(null),
        getFullScreenIntentStatus().catch(() => null),
        user?._id ? getLastRegistrationAt(user._id) : Promise.resolve(0),
        isSuperAdmin ? getAdminPushSummaryApi({ limit: 50 }).catch(() => null) : Promise.resolve(null),
      ]);
      setPerm(pStatus);
      if (serverPrefs) setPrefs(serverPrefs);
      setLastRegAt(Number(regTs || 0));
      setTeamSummary(summaryRes);
      setDiag({
        runtimeSupported: isPushNotificationsAvailable(),
        hasToken: Boolean(tokenOk),
        serverStatus,
      });
      setFullScreenStatus(fsiStatus);

      if (
        isAdmin &&
        PUSH_ENABLED &&
        user?._id &&
        serverStatus &&
        !serverStatus.thisDeviceRegistered &&
        !autoFixAttemptedRef.current
      ) {
        autoFixAttemptedRef.current = true;
        const ok = await registerDevice({
          userId: user._id,
          trigger: "manual",
          force: true,
        }).catch(() => false);
        if (ok) {
          const [refreshedStatus, refreshedTs] = await Promise.all([
            getDeviceStatusApi(did).catch(() => serverStatus),
            getLastRegistrationAt(user._id),
          ]);
          setDiag((prev) => ({ ...prev, serverStatus: refreshedStatus }));
          setLastRegAt(Number(refreshedTs || 0));
        }
      }
    } catch {
      // keep defaults
    } finally {
      setLoading(false);
    }
  }, [isAdmin, isSuperAdmin, user?._id]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleRequestPermission = async () => {
    if (!perm.granted && perm.canAskAgain === false) {
      await Linking.openSettings();
      return;
    }
    const res = await ensurePermission();
    setPerm(res);
    if (res.granted && user?._id) {
      await registerDevice({ userId: user._id, trigger: "manual", force: true });
      await loadState();
    }
  };

  const handleFixRegistration = async () => {
    if (fixing) return;
    setFixing(true);
    try {
      if (!perm.granted && perm.canAskAgain === false) {
        await Linking.openSettings();
        return;
      }
      await setupNotificationChannels();
      const res = await ensurePermission();
      setPerm(res);
      if (user?._id) {
        await registerDevice({ userId: user._id, trigger: "manual", force: true });
      }
      await loadState();
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Registration failed",
        message: getFriendlyError(err),
      });
    } finally {
      setFixing(false);
    }
  };

  const handleSendTestPush = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const did = deviceId || (await getDeviceId());
      const res = await sendTestPushApi({ deviceId: did, delaySec: 8 });
      if (res?.fcmConfigured === false) {
        showAlert({
          type: "warning",
          title: "Server push not configured",
          message: "Server push is not configured (admin: Firebase key).",
        });
      } else {
        showAlert({
          type: "info",
          title: "Server test scheduled",
          message: "Put the app in the background now",
        });
      }
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Test failed",
        message: getFriendlyError(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleLocalTest = async () => {
    try {
      const ok = await scheduleLocalTestNotification();
      if (!ok) {
        showAlert({
          type: "warning",
          title: "Unavailable",
          message: "Use the installed Requin Chat app, not Expo Go.",
        });
        return;
      }
      showAlert({
        type: "info",
        title: "Local test scheduled",
        message: "Put the app in the background now",
      });
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Local test failed",
        message: getFriendlyError(err),
      });
    }
  };

  const handleOpenFullScreenSettings = async () => {
    const pkg =
      Constants?.expoConfig?.android?.package || "com.gaurav_kt_09.requinchat";
    try {
      await Linking.sendIntent(
        "android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT",
        [{ key: "android.provider.extra.APP_PACKAGE", value: pkg }]
      );
    } catch {
      await Linking.openSettings();
    }
  };

  const handleOpenBatterySettings = async () => {
    try {
      await Linking.sendIntent(
        "android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS"
      );
    } catch {
      await Linking.openSettings();
    }
  };

  const handleTestIncomingCall = async () => {
    try {
      const ok = await triggerTestIncomingCallNotification();
      if (!ok) {
        showAlert({
          type: "warning",
          title: "Unavailable",
          message: "Use the installed Requin Chat build with Notifee enabled.",
        });
        return;
      }
      showAlert({
        type: "info",
        title: "Test call scheduled",
        message: "Lock your phone now. Ringing in 8 seconds.",
      });
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Test failed",
        message: getFriendlyError(err),
      });
    }
  };

  const handleTestMessageNotif = async () => {
    try {
      const ok = await triggerTestMessageNotification();
      if (!ok) {
        showAlert({
          type: "warning",
          title: "Unavailable",
          message: "Use the installed Requin Chat build with Notifee enabled.",
        });
        return;
      }
      showAlert({
        type: "info",
        title: "Test message scheduled",
        message: "Lock or background the app now. Showing in 8 seconds.",
      });
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Test failed",
        message: getFriendlyError(err),
      });
    }
  };

  const handleAdminTestUser = async (targetUserId) => {
    if (!targetUserId || teamTestUid) return;
    setTeamTestUid(targetUserId);
    try {
      const res = await sendAdminTestPushApi({ userId: targetUserId });
      showAlert({
        type: res?.sent > 0 ? "success" : "info",
        title: "Team test push",
        message: `Tokens: ${res?.tokensFound ?? 0}, sent: ${res?.sent ?? 0}, failed: ${res?.failed ?? 0}`,
      });
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Test push failed",
        message: getFriendlyError(err),
      });
    } finally {
      setTeamTestUid("");
    }
  };

  const handleToggle = async (key, nextVal) => {
    const prev = prefs;
    const updated = { ...prefs, [key]: nextVal };
    setPrefs(updated);
    try {
      const did = deviceId || (await getDeviceId());
      await updateDevicePrefsApi({ deviceId: did, prefs: { [key]: nextVal } });
    } catch (err) {
      setPrefs(prev);
      showAlert({
        type: "danger",
        title: "Could not save preference",
        message: getFriendlyError(err),
      });
    }
  };

  const rows = [
    {
      key: "messages",
      title: "Messages",
      subtitle: "Notify for new direct, group and channel messages",
      icon: "chatbubble-ellipses-outline",
    },
    {
      key: "calls",
      title: "Calls",
      subtitle: "Ring for incoming voice and video calls",
      icon: "call-outline",
    },
    {
      key: "showPreview",
      title: "Message preview",
      subtitle: "Show message text in notifications",
      icon: "eye-outline",
    },
  ];

  const serverStatus = diag.serverStatus;
  const diagRows = [
    {
      key: "runtime",
      label: "Runtime supports push",
      ok: diag.runtimeSupported,
      hint: "Use the installed Requin Chat app, not Expo Go",
    },
    {
      key: "perm",
      label: "OS permission",
      ok: Boolean(perm.granted),
      hint: "Allow notifications in phone settings",
    },
    {
      key: "token",
      label: "Token obtained on this device",
      ok: diag.hasToken,
      hint: "Tap Fix registration to fetch a push token",
    },
    {
      key: "registered",
      label: "Registered on the server",
      ok: Boolean(serverStatus?.thisDeviceRegistered),
      hint: "Not registered: tap Fix registration",
    },
    {
      key: "fcm",
      label: serverStatus?.projectId
        ? `Server push configured (${serverStatus.projectId})`
        : "Server push configured",
      ok: Boolean(serverStatus?.fcmConfigured),
      hint: "Server push is not configured (admin: Firebase key)",
    },
  ];
  const lastTest = serverStatus?.lastTest || null;

  const bgCaps = getBackgroundCapabilities();
  const bgCallsActive = Boolean(bgCaps.callUi);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Notifications"
        onBack={() => navigation.goBack()}
        right={[
          {
            key: "refresh",
            icon: "refresh",
            label: "Refresh status",
            onPress: loadState,
          },
        ]}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 16 },
        ]}
      >
        <View
          style={[
            styles.statusCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.statusHeader}>
            <View
              style={[
                styles.statusIcon,
                {
                  backgroundColor: perm.granted
                    ? `${theme.success}1F`
                    : `${theme.danger}1F`,
                },
              ]}
            >
              <Ionicons
                name={
                  perm.granted
                    ? "notifications-outline"
                    : "notifications-off-outline"
                }
                size={22}
                color={perm.granted ? theme.success : theme.danger}
              />
            </View>
            <View style={styles.statusBody}>
              <Text style={[styles.statusTitle, { color: theme.text }]}>
                {perm.granted
                  ? "Notifications enabled"
                  : "Notifications are off"}
              </Text>
              <Text
                style={[styles.statusSub, { color: theme.textSecondary }]}
              >
                {perm.granted
                  ? "You will receive message and call alerts on this device."
                  : perm.canAskAgain === false
                  ? "Permission is blocked in system settings."
                  : "Allow notifications to receive alerts."}
              </Text>
            </View>
          </View>

          {!perm.granted && PUSH_ENABLED ? (
            <Pressable
              onPress={handleRequestPermission}
              style={[styles.permBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.permBtnText}>
                {perm.canAskAgain === false
                  ? "Open system settings"
                  : "Allow notifications"}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          {loading ? (
            <View style={styles.loader}>
              <ActivityIndicator size="small" color={theme.accent} />
            </View>
          ) : (
            rows.map((r, idx) => (
              <View
                key={r.key}
                style={[
                  styles.row,
                  idx < rows.length - 1
                    ? {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: theme.border,
                      }
                    : null,
                ]}
              >
                <Ionicons
                  name={r.icon}
                  size={20}
                  color={theme.primary}
                  style={styles.rowIcon}
                />
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: theme.text }]}>
                    {r.title}
                  </Text>
                  <Text
                    style={[styles.rowSub, { color: theme.textSecondary }]}
                  >
                    {r.subtitle}
                  </Text>
                </View>
                <Switch
                  value={Boolean(prefs[r.key])}
                  onValueChange={(val) => handleToggle(r.key, val)}
                  trackColor={{ false: theme.border, true: theme.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>
            ))
          )}
        </View>

        {Platform.OS === "android" && PUSH_ENABLED ? (
          <View
            style={[
              styles.diagCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.diagTitle, { color: theme.text }]}>
              Calls when the app is closed
            </Text>

            <Pressable
              onPress={handleOpenFullScreenSettings}
              style={[
                styles.row,
                {
                  paddingHorizontal: 0,
                  paddingVertical: 10,
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: theme.border,
                },
              ]}
            >
              <Ionicons
                name="phone-portrait-outline"
                size={20}
                color={theme.primary}
                style={styles.rowIcon}
              />
              <View style={styles.rowBody}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  Allow full-screen calls
                </Text>
                <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
                  {fullScreenStatus === 1
                    ? "Allowed"
                    : fullScreenStatus === 0
                    ? "Not allowed · Tap to enable"
                    : "Tap to check Android full-screen permission"}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.textSecondary}
              />
            </Pressable>

            <Text
              style={[
                styles.bgNote,
                {
                  color: bgCallsActive ? theme.success : theme.textSecondary,
                  marginTop: 8,
                },
              ]}
            >
              {`Background calls: ${bgCallsActive ? "active" : "inactive"}`}
            </Text>

            <View style={styles.diagActions}>
              <Pressable
                onPress={handleOpenBatterySettings}
                style={[
                  styles.diagBtn,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                    borderWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text style={[styles.diagBtnTextAlt, { color: theme.text }]}>
                  Battery settings
                </Text>
              </Pressable>

              <Pressable
                onPress={handleTestIncomingCall}
                disabled={!getNotifee()}
                style={[
                  styles.diagBtn,
                  {
                    backgroundColor: theme.primary,
                    opacity: getNotifee() ? 1 : 0.55,
                  },
                ]}
              >
                <Text style={styles.diagBtnText}>Test incoming call</Text>
              </Pressable>
            </View>

            <View style={styles.diagActions}>
              <Pressable
                onPress={handleTestMessageNotif}
                disabled={!getNotifee()}
                style={[
                  styles.diagBtn,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                    borderWidth: StyleSheet.hairlineWidth,
                    opacity: getNotifee() ? 1 : 0.55,
                  },
                ]}
              >
                <Text style={[styles.diagBtnTextAlt, { color: theme.text }]}>
                  Test message notification
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.bgNote, { color: theme.textSecondary }]}>
              Reply and Mark as read need the latest app build
            </Text>

            <Text style={[styles.bgNote, { color: theme.textSecondary }]}>
              Some phones (Xiaomi, Oppo, Vivo) also need Autostart and Lock screen permission in their own settings.
            </Text>
          </View>
        ) : null}

        {isAdmin ? (
          <View
            style={[
              styles.diagCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.diagTitle, { color: theme.text }]}>
              Push diagnostics
            </Text>

            <Text style={[styles.diagHint, { color: theme.textSecondary }]}>
              {`Logged in as ${user?.username || "Unknown"}`}
            </Text>
            <Text style={[styles.diagHint, { color: theme.textSecondary }]}>
              {`Last registration: ${
                lastRegAt ? formatMessageTime(new Date(lastRegAt).toISOString()) : "Never"
              }`}
            </Text>
            {serverStatus && !serverStatus.thisDeviceRegistered ? (
              <Text style={[styles.diagHint, { color: theme.danger }]}>
                Not registered for this user — tap Fix registration
              </Text>
            ) : null}

            {diagRows.map((d) => (
              <View key={d.key} style={styles.diagRow}>
                <Ionicons
                  name={d.ok ? "checkmark-circle" : "close-circle"}
                  size={19}
                  color={d.ok ? theme.success : theme.danger}
                />
                <View style={styles.diagBody}>
                  <Text style={[styles.diagLabel, { color: theme.text }]}>
                    {d.label}
                  </Text>
                  {!d.ok ? (
                    <Text style={[styles.diagHint, { color: theme.textSecondary }]}>
                      {d.hint}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}

            {lastTest ? (
              <Text style={[styles.lastTestText, { color: theme.textSecondary }]}>
                {`Last test (${formatMessageTime(lastTest.at)}): sent ${lastTest.sent}, failed ${lastTest.failed}`}
                {Array.isArray(lastTest.errorCodes) && lastTest.errorCodes.length > 0
                  ? ` · ${lastTest.errorCodes.join(", ")}`
                  : ""}
              </Text>
            ) : null}

            <View style={styles.diagActions}>
              <Pressable
                onPress={handleLocalTest}
                style={[
                  styles.diagBtn,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                    borderWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text style={[styles.diagBtnTextAlt, { color: theme.text }]}>
                  Local test
                </Text>
              </Pressable>

              <Pressable
                onPress={handleSendTestPush}
                disabled={testing}
                style={[
                  styles.diagBtn,
                  {
                    backgroundColor: theme.primary,
                    opacity: testing ? 0.7 : 1,
                  },
                ]}
              >
                <Text style={styles.diagBtnText}>
                  {testing ? "Scheduling..." : "Server test"}
                </Text>
              </Pressable>
            </View>

            <View style={styles.diagActions}>
              <Pressable
                onPress={handleFixRegistration}
                disabled={fixing}
                style={[
                  styles.diagBtn,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                    borderWidth: StyleSheet.hairlineWidth,
                    opacity: fixing ? 0.7 : 1,
                  },
                ]}
              >
                <Text style={[styles.diagBtnTextAlt, { color: theme.text }]}>
                  {fixing ? "Fixing..." : "Fix registration"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => Linking.openSettings()}
                style={[
                  styles.diagBtn,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                    borderWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text style={[styles.diagBtnTextAlt, { color: theme.text }]}>
                  Open phone settings
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.bgNote, { color: theme.textSecondary }]}>
              Test with the app in the background
            </Text>
          </View>
        ) : null}

        {isSuperAdmin && teamSummary ? (
          <View
            style={[
              styles.diagCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.diagTitle, { color: theme.text }]}>
              Team push status
            </Text>
            <Text style={[styles.diagHint, { color: theme.textSecondary }]}>
              {`Users: ${teamSummary?.totals?.users ?? 0} · With device: ${
                teamSummary?.totals?.usersWithDevice ?? 0
              } · Without device: ${teamSummary?.totals?.usersWithoutDevice ?? 0}`}
            </Text>
            {(teamSummary?.users || []).map((member) => {
              const hasDev = Number(member?.deviceCount || 0) > 0;
              const latest = member?.devices?.[0] || null;
              return (
                <View
                  key={member.userId}
                  style={[
                    styles.row,
                    {
                      paddingHorizontal: 0,
                      paddingVertical: 10,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: theme.border,
                    },
                  ]}
                >
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: hasDev ? theme.success : theme.danger,
                      marginRight: 8,
                    }}
                  />
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      {member.name}
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
                      {`Devices: ${member.deviceCount}${
                        latest?.lastSeenAt
                          ? ` · Seen ${formatMessageTime(latest.lastSeenAt)}`
                          : ""
                      }${
                        latest?.capabilities
                          ? ` · callUi=${Boolean(latest.capabilities.callUi)}`
                          : ""
                      }`}
                    </Text>
                  </View>
                  {hasDev ? (
                    <Pressable
                      onPress={() => handleAdminTestUser(member.userId)}
                      disabled={Boolean(teamTestUid)}
                      style={[
                        styles.permBtn,
                        {
                          marginTop: 0,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          backgroundColor: theme.primary,
                          opacity: teamTestUid === member.userId ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.permBtnText, { fontSize: 12 }]}>
                        {teamTestUid === member.userId ? "..." : "Send test"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: 16,
    gap: 16,
  },
  statusCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  statusHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  statusIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  statusBody: {
    flex: 1,
    gap: 2,
  },
  statusTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  statusSub: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  permBtn: {
    alignSelf: "flex-start",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  permBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  section: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  loader: {
    padding: 24,
    alignItems: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  rowIcon: {
    width: 24,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  rowSub: {
    fontSize: 12,
  },
  diagCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  diagTitle: {
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 2,
  },
  diagRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  diagBody: {
    flex: 1,
    gap: 2,
  },
  diagLabel: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  diagHint: {
    fontSize: 12,
  },
  lastTestText: {
    fontSize: 12,
    marginTop: 2,
  },
  diagActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  diagBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  diagBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  diagBtnTextAlt: {
    fontSize: 13,
    fontWeight: "700",
  },
  bgNote: {
    fontSize: 11.5,
    textAlign: "center",
  },
});
