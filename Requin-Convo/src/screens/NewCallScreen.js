import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { useAlert } from "../components/AppAlert";
import { useCall } from "../calls/CallContext";
import { useGroupCall } from "../calls/GroupCallContext";
import { fetchConversations } from "../api/chats";
import { getCallHistoryCache } from "../state/callsStore";
import { getCache, setCache } from "../utils/cache";
import { resolveSenderName, toId } from "../utils/format";
import Avatar from "../components/Avatar";

const ROW_HEIGHT = 68;

const PersonRow = React.memo(function PersonRow({ item, onStartCall, theme }) {
  return (
    <View style={[styles.rowWrap, { backgroundColor: theme.surface }]}>
      <View style={styles.row}>
        <Avatar src={item.avatar} name={item.name} size="md" type="dm" />
        <View style={styles.rowBody}>
          <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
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
            onPress={() => onStartCall(item, "voice")}
            hitSlop={6}
            style={[
              styles.roundCallBtn,
              { backgroundColor: theme.accentSoft || theme.surfaceAlt },
            ]}
            accessibilityLabel={`Voice call ${item.name}`}
          >
            <Ionicons name="call-outline" size={19} color={theme.primary} />
          </Pressable>
          <Pressable
            onPress={() => onStartCall(item, "video")}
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
      <View style={[styles.divider, { backgroundColor: theme.border }]} />
    </View>
  );
});

export default function NewCallScreen({ navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();
  const { startCall, isCallBusy } = useCall();
  const { startGroupCall, groupCall } = useGroupCall();

  const uid = toId(user?._id);
  const orgKey = toId(user?.orgId) || "org";
  const cacheKey = uid ? `chats:list:${orgKey}:${uid}` : "";

  const [conversations, setConversations] = useState(() => {
    const cached = cacheKey ? getCache(cacheKey) : null;
    return Array.isArray(cached) ? cached : [];
  });
  const [loading, setLoading] = useState(() => conversations.length === 0);
  const [query, setQuery] = useState("");
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    fetchConversations({ userId: uid, role: user?.role || "user" })
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        setConversations(list);
        if (cacheKey) setCache(cacheKey, list, 60000);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [uid, user?.role, cacheKey]);

  const isAnyCallBusy =
    Boolean(isCallBusy) ||
    (groupCall?.status && groupCall.status !== "idle");

  const handleStartDmCall = useCallback(
    (person, callType) => {
      if (isAnyCallBusy) {
        showAlert({
          type: "info",
          title: "Call in progress",
          message: "You are already in an active call.",
        });
        return;
      }
      navigation.goBack();
      startCall({
        conversationId: person.id,
        peerUser: {
          id: person.id,
          name: person.name,
          avatar: person.avatar,
        },
        type: callType,
      });
    },
    [isAnyCallBusy, showAlert, navigation, startCall]
  );

  const handleStartGroupCall = useCallback(
    (group, callType) => {
      if (isAnyCallBusy) {
        showAlert({
          type: "info",
          title: "Call in progress",
          message: "You are already in an active call.",
        });
        return;
      }
      setGroupPickerOpen(false);
      navigation.goBack();
      startGroupCall({
        chatId: group.id,
        type: callType,
        groupName: group.name,
      });
    },
    [isAnyCallBusy, showAlert, navigation, startGroupCall]
  );

  const dmPeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (conversations || [])
      .filter((c) => c?.type === "dm" && toId(c?.conversationId) !== uid)
      .map((c) => ({
        id: toId(c.conversationId),
        name: resolveSenderName(c.title || c.raw),
        avatar: String(c.avatar || ""),
        role: String(
          c?.raw?.roleName ||
            c?.raw?.designation ||
            c?.raw?.hrmsRole ||
            ""
        ).trim(),
      }))
      .filter(
        (p) =>
          p.id &&
          (!q ||
            p.name.toLowerCase().includes(q) ||
            p.role.toLowerCase().includes(q))
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [conversations, uid, query]);

  const groups = useMemo(() => {
    return (conversations || [])
      .filter((c) => c?.type === "group" && toId(c?.conversationId))
      .map((c) => ({
        id: toId(c.conversationId),
        name: String(c.title || "").trim() || "Group",
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [conversations]);

  const frequentPeople = useMemo(() => {
    if (query.trim()) return [];
    const { items } = getCallHistoryCache("all");
    const counts = new Map();
    for (const c of items || []) {
      if (c?.conversationType !== "dm") continue;
      const pid = toId(c?.peer?.id || c?.conversationId);
      if (!pid || pid === uid) continue;
      const cur = counts.get(pid) || {
        id: pid,
        name: resolveSenderName(c?.peer?.name),
        avatar: String(c?.peer?.avatar || ""),
        role: "",
        count: 0,
      };
      cur.count += 1;
      counts.set(pid, cur);
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [uid, query]);

  const flatRows = useMemo(() => {
    const out = [];
    let currentLetter = "";
    for (const p of dmPeople) {
      const first = (p.name || "#").charAt(0).toUpperCase();
      const letter = /[A-Z]/.test(first) ? first : "#";
      if (letter !== currentLetter) {
        currentLetter = letter;
        out.push({ kind: "letter", key: `ltr-${letter}`, letter });
      }
      out.push({ kind: "person", key: `p-${p.id}`, person: p });
    }
    return out;
  }, [dmPeople]);

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  const listHeader = (
    <View>
      {typeof startGroupCall === "function" ? (
        <Pressable
          onPress={() => setGroupPickerOpen(true)}
          style={[
            styles.groupActionRow,
            {
              backgroundColor: theme.surface,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <View
            style={[
              styles.groupActionCircle,
              { backgroundColor: theme.primary },
            ]}
          >
            <Ionicons name="people" size={20} color="#FFFFFF" />
          </View>
          <Text style={[styles.groupActionText, { color: theme.text }]}>
            New group call
          </Text>
        </Pressable>
      ) : null}

      {frequentPeople.length > 0 ? (
        <View>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
              Frequently contacted
            </Text>
          </View>
          {frequentPeople.map((p) => (
            <PersonRow
              key={`freq-${p.id}`}
              item={p}
              onStartCall={handleStartDmCall}
              theme={theme}
            />
          ))}
        </View>
      ) : null}

      {flatRows.length > 0 ? (
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
            All people
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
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
          styles.topBar,
          {
            paddingTop: topPad,
            backgroundColor: theme.header,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={10}
          style={styles.backBtn}
          accessibilityLabel="Close"
        >
          <Ionicons name="arrow-back" size={22} color={theme.headerText} />
        </Pressable>
        <Text style={[styles.topTitle, { color: theme.headerText }]}>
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
          data={flatRows}
          keyExtractor={(item) => item.key}
          initialNumToRender={14}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={listHeader}
          renderItem={({ item }) => {
            if (item.kind === "letter") {
              return (
                <View style={styles.letterHeader}>
                  <Text
                    style={[styles.letterText, { color: theme.textSecondary }]}
                  >
                    {item.letter}
                  </Text>
                </View>
              );
            }
            return (
              <PersonRow
                item={item.person}
                onStartCall={handleStartDmCall}
                theme={theme}
              />
            );
          }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {query ? "No matching people" : "No people available"}
              </Text>
            </View>
          }
        />
      )}

      <Modal
        visible={groupPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setGroupPickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={{ flex: 1 }}
            onPress={() => setGroupPickerOpen(false)}
          />
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.surface,
                borderTopColor: theme.border,
                paddingBottom: Math.max(insets.bottom, 16) + 8,
              },
            ]}
          >
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              Start group call
            </Text>
            <FlatList
              data={groups}
              keyExtractor={(g) => g.id}
              renderItem={({ item }) => (
                <View
                  style={[
                    styles.groupPickRow,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <Avatar name={item.name} size="md" type="group" />
                  <Text
                    numberOfLines={1}
                    style={[styles.groupPickName, { color: theme.text }]}
                  >
                    {item.name}
                  </Text>
                  <Pressable
                    onPress={() => handleStartGroupCall(item, "voice")}
                    style={[
                      styles.roundCallBtn,
                      { backgroundColor: theme.accentSoft || theme.surfaceAlt },
                    ]}
                  >
                    <Ionicons
                      name="call-outline"
                      size={18}
                      color={theme.primary}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => handleStartGroupCall(item, "video")}
                    style={[
                      styles.roundCallBtn,
                      { backgroundColor: theme.accentSoft || theme.surfaceAlt },
                    ]}
                  >
                    <Ionicons
                      name="videocam-outline"
                      size={18}
                      color={theme.primary}
                    />
                  </Pressable>
                </View>
              )}
              ListEmptyComponent={
                <View style={styles.center}>
                  <Text
                    style={[styles.emptyText, { color: theme.textSecondary }]}
                  >
                    No groups available
                  </Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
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
  topTitle: {
    fontSize: 20,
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
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    padding: 0,
  },
  groupActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  groupActionCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  groupActionText: {
    fontSize: 15.5,
    fontWeight: "700",
  },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  letterHeader: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
  },
  letterText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  rowWrap: {},
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: ROW_HEIGHT,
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
  center: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 14,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  modalSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
    maxHeight: "65%",
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 8,
  },
  groupPickRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  groupPickName: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
  },
});
