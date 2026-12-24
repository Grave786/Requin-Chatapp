import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { fetchConversations } from "../api/chats";
import { getCache, setCache } from "../utils/cache";
import { resolveSenderName, toId } from "../utils/format";
import Avatar from "./Avatar";

export default function NewCallSheet({
  visible = false,
  onClose,
  onStartCall,
}) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  const uid = toId(user?._id);
  const orgKey = toId(user?.orgId) || "org";
  const cacheKey = uid ? `chats:list:${orgKey}:${uid}` : "";

  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!visible) {
      setQuery("");
      return;
    }
    const cached = cacheKey ? getCache(cacheKey) : null;
    if (Array.isArray(cached) && cached.length > 0) {
      setPeople(cached);
    }
    if (!uid) return;

    let active = true;
    if (!cached || cached.length === 0) {
      setLoading(true);
    }
    fetchConversations({ userId: uid, role: user?.role || "user" })
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        setPeople(list);
        if (cacheKey) setCache(cacheKey, list, 60000);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [visible, uid, user?.role, cacheKey]);

  const dmPeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (people || [])
      .filter((c) => c?.type === "dm" && toId(c?.conversationId) !== uid)
      .map((c) => {
        const name = resolveSenderName(c.title || c.raw);
        const role = String(
          c?.raw?.roleName ||
            c?.raw?.designation ||
            c?.raw?.hrmsRole ||
            ""
        ).trim();
        return {
          id: toId(c.conversationId),
          name,
          avatar: String(c.avatar || ""),
          role,
        };
      })
      .filter((p) => p.id && (!q || p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [people, uid, query]);

  if (!visible) return null;

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.background,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <View
          style={[
            styles.header,
            {
              paddingTop: topPad,
              backgroundColor: theme.header,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={styles.backBtn}
            accessibilityLabel="Close"
          >
            <Ionicons name="arrow-back" size={22} color={theme.headerText} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.headerText }]}>
            New call
          </Text>
        </View>

        <View
          style={[
            styles.searchWrap,
            {
              backgroundColor: theme.surface,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
              },
            ]}
          >
            <Ionicons
              name="search-outline"
              size={18}
              color={theme.textSecondary}
            />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search people..."
              placeholderTextColor={theme.textSecondary}
              style={[styles.searchInput, { color: theme.text }]}
              autoCorrect={false}
              returnKeyType="search"
            />
            {query ? (
              <Pressable onPress={() => setQuery("")} hitSlop={8}>
                <Ionicons
                  name="close-circle"
                  size={18}
                  color={theme.textSecondary}
                />
              </Pressable>
            ) : null}
          </View>
        </View>

        {loading && dmPeople.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="small" color={theme.primary} />
          </View>
        ) : (
          <FlatList
            data={dmPeople}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <View style={[styles.rowWrap, { backgroundColor: theme.surface }]}>
                <View style={styles.row}>
                  <Avatar src={item.avatar} name={item.name} size="md" type="dm" />
                  <View style={styles.rowBody}>
                    <Text
                      numberOfLines={1}
                      style={[styles.name, { color: theme.text }]}
                    >
                      {item.name}
                    </Text>
                    {item.role ? (
                      <Text
                        numberOfLines={1}
                        style={[styles.role, { color: theme.textSecondary }]}
                      >
                        {item.role}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.callBtns}>
                    <Pressable
                      onPress={() => onStartCall?.(item, "voice")}
                      hitSlop={6}
                      style={[
                        styles.roundCallBtn,
                        { backgroundColor: theme.accentSoft || theme.surfaceAlt },
                      ]}
                      accessibilityLabel={`Voice call ${item.name}`}
                    >
                      <Ionicons
                        name="call-outline"
                        size={19}
                        color={theme.primary}
                      />
                    </Pressable>
                    <Pressable
                      onPress={() => onStartCall?.(item, "video")}
                      hitSlop={6}
                      style={[
                        styles.roundCallBtn,
                        { backgroundColor: theme.accentSoft || theme.surfaceAlt },
                      ]}
                      accessibilityLabel={`Video call ${item.name}`}
                    >
                      <Ionicons
                        name="videocam-outline"
                        size={19}
                        color={theme.primary}
                      />
                    </Pressable>
                  </View>
                </View>
                <View
                  style={[styles.divider, { backgroundColor: theme.border }]}
                />
              </View>
            )}
            ListEmptyComponent={
              <View style={styles.center}>
                <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                  {query ? "No matching people" : "No people available"}
                </Text>
              </View>
            }
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    padding: 0,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 14,
  },
  rowWrap: {},
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 15.5,
    fontWeight: "700",
  },
  role: {
    fontSize: 12.5,
    marginTop: 2,
  },
  callBtns: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  roundCallBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 72,
  },
});
