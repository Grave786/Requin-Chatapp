import React, { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../theme/theme";
import {
  ADMIN_CONVO_PAGE_SIZE,
  ADMIN_USERS_PAGE_SIZE,
  fetchAdminConversations,
  fetchAdminUsers,
} from "../../api/admin";
import { getCache, setCache } from "../../utils/cache";
import ScreenHeader from "../../components/ScreenHeader";

export default function AdminHomeScreen({ navigation }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const controller = new AbortController();
    const usersKey = "admin:users::1";
    const historyKey = "admin:history:direct::1";

    if (!getCache(usersKey)) {
      fetchAdminUsers({
        page: 1,
        limit: ADMIN_USERS_PAGE_SIZE,
        signal: controller.signal,
      })
        .then((res) => setCache(usersKey, res, 60000))
        .catch(() => {});
    }

    if (!getCache(historyKey)) {
      fetchAdminConversations({
        type: "direct",
        page: 1,
        limit: ADMIN_CONVO_PAGE_SIZE,
        signal: controller.signal,
      })
        .then((res) => setCache(historyKey, res, 60000))
        .catch(() => {});
    }

    return () => controller.abort();
  }, []);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.background, paddingBottom: insets.bottom },
      ]}
    >
      <ScreenHeader
        title="Admin panel"
        subtitle="SuperAdmin"
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          onPress={() => navigation.navigate("AdminUsers")}
          android_ripple={{ color: theme.surfaceAlt }}
          style={({ pressed }) => [
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
            pressed ? { backgroundColor: theme.surfaceAlt } : null,
          ]}
        >
          <View style={[styles.iconBox, { backgroundColor: theme.accentSoft }]}>
            <Ionicons name="people-outline" size={26} color={theme.primary} />
          </View>
          <View style={styles.cardBody}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Users
            </Text>
            <Text style={[styles.cardDesc, { color: theme.textSecondary }]}>
              View HRMS users, roles, and chat access status
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={theme.textSecondary}
          />
        </Pressable>

        <Pressable
          onPress={() => navigation.navigate("AdminHistory")}
          android_ripple={{ color: theme.surfaceAlt }}
          style={({ pressed }) => [
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
            pressed ? { backgroundColor: theme.surfaceAlt } : null,
          ]}
        >
          <View style={[styles.iconBox, { backgroundColor: theme.accentSoft }]}>
            <Ionicons name="time-outline" size={26} color={theme.primary} />
          </View>
          <View style={styles.cardBody}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Chat history
            </Text>
            <Text style={[styles.cardDesc, { color: theme.textSecondary }]}>
              Browse direct and group conversations across the organization
            </Text>
            <Text style={[styles.auditNote, { color: theme.textSecondary }]}>
              Read-only. Access may be audited.
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={theme.textSecondary}
          />
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: 16,
    gap: 14,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 18,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  iconBox: {
    width: 50,
    height: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  cardDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  auditNote: {
    fontSize: 11,
    fontWeight: "600",
    marginTop: 4,
  },
});
