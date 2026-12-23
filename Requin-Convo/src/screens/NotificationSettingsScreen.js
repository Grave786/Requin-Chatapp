import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import { getDevicePrefsApi, updateDevicePrefsApi } from "../api/devices";
import { PUSH_ENABLED } from "../config/features";
import {
  ensurePermission,
  getDeviceId,
  getNotificationPermissionStatus,
  registerDevice,
} from "../notifications/pushClient";
import ScreenHeader from "../components/ScreenHeader";

export default function NotificationSettingsScreen({ navigation }) {
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();

  const [perm, setPerm] = useState({ granted: false, canAskAgain: true });
  const [prefs, setPrefs] = useState({
    messages: true,
    calls: true,
    showPreview: true,
  });
  const [loading, setLoading] = useState(true);
  const [deviceId, setDeviceId] = useState("");

  const loadState = useCallback(async () => {
    if (!PUSH_ENABLED) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [pStatus, did] = await Promise.all([
        getNotificationPermissionStatus(),
        getDeviceId(),
      ]);
      setPerm(pStatus);
      setDeviceId(did);
      const serverPrefs = await getDevicePrefsApi(did);
      setPrefs(serverPrefs);
    } catch {
      // keep defaults
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleRequestPermission = async () => {
    if (!PUSH_ENABLED) return;
    if (!perm.granted && perm.canAskAgain === false) {
      await Linking.openSettings();
      return;
    }
    const res = await ensurePermission();
    setPerm(res);
    if (res.granted) {
      await registerDevice({ force: true });
    }
  };

  const handleToggle = async (key, nextVal) => {
    if (!PUSH_ENABLED) return;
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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Notifications"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 16 },
        ]}
      >
        {!PUSH_ENABLED ? (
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
                  { backgroundColor: `${theme.primary}1F` },
                ]}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={22}
                  color={theme.primary}
                />
              </View>
              <View style={styles.statusBody}>
                <Text style={[styles.statusTitle, { color: theme.text }]}>
                  Unavailable in Expo Go
                </Text>
                <Text
                  style={[styles.statusSub, { color: theme.textSecondary }]}
                >
                  Push notifications work only in the installed Requin Chat app (development build or APK), not in Expo Go.
                </Text>
              </View>
            </View>
          </View>
        ) : (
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

            {!perm.granted ? (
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
        )}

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
                  disabled={!PUSH_ENABLED}
                  trackColor={{ false: theme.border, true: theme.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>
            ))
          )}
        </View>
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
});
