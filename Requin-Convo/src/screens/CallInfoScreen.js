import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { useCall } from "../calls/CallContext";
import { useGroupCall } from "../calls/GroupCallContext";
import { getFriendlyError } from "../api/client";
import { fetchCallHistory } from "../api/callHistory";
import { subscribeCallsStore } from "../state/callsStore";
import {
  formatCallDayLabel,
  formatCallTime,
  formatDurationLong,
  formatFullDateTime,
  getCallDayKey,
  resolveSenderName,
  toId,
} from "../utils/format";
import Avatar from "../components/Avatar";
import { SkeletonList } from "../components/Skeleton";

function matchesConversation(item, convType, convId) {
  if (!item || !convId) return false;
  const itemType = item.conversationType === "group" ? "group" : "dm";
  if (itemType !== convType) return false;
  const itemConvId = toId(
    itemType === "group"
      ? item.conversationId || item.group?.id
      : item.peer?.id || item.conversationId
  );
  return itemConvId === convId;
}

function getCallRowDetails(call) {
  const status = String(call?.status || "").toLowerCase();
  const direction = call?.direction === "outgoing" ? "outgoing" : "incoming";
  const isVideo = call?.callType === "video";
  const kindWord = isVideo ? "video" : "voice";

  let colorKey = "textSecondary";
  if (status === "completed") colorKey = "success";
  else if (status === "missed" || status === "declined" || status === "failed") {
    colorKey = "danger";
  }

  let title = "";
  let subtitle = "";
  if (status === "completed") {
    title = `${direction === "outgoing" ? "Outgoing" : "Incoming"} ${kindWord} call`;
    subtitle = `Duration ${formatDurationLong(call?.durationSec || 0)}`;
  } else if (status === "missed") {
    if (direction === "incoming") {
      title = `Missed ${kindWord} call`;
      subtitle = "The call was not answered";
    } else {
      title = "No answer";
      subtitle = "The call was not answered";
    }
  } else if (status === "declined") {
    title = `Declined ${kindWord} call`;
    subtitle = "Declined by them";
  } else if (status === "cancelled") {
    title = "Cancelled call";
    subtitle = "Cancelled before they answered";
  } else if (status === "failed") {
    title = `Failed ${kindWord} call`;
    subtitle = "Connection failed";
  } else {
    title = `${direction === "outgoing" ? "Outgoing" : "Incoming"} ${kindWord} call`;
    subtitle = status ? status.charAt(0).toUpperCase() + status.slice(1) : "";
  }

  const endedLine = call?.endedAt ? `Ended ${formatCallTime(call.endedAt)}` : "";

  return {
    iconName: isVideo ? "videocam" : "call",
    arrowName: direction === "outgoing" ? "arrow-up-outline" : "arrow-down-outline",
    colorKey,
    title,
    subtitle,
    endedLine,
    timeStr: formatCallTime(call?.createdAt),
  };
}

export default function CallInfoScreen({ navigation, route }) {
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();
  const { startCall, isCallBusy } = useCall();
  const { startGroupCall, groupCall } = useGroupCall();

  const params = route?.params || {};
  const convType = params.conversationType === "group" || params.group ? "group" : "dm";
  const convId = toId(
    params.conversationId ||
      (convType === "group" ? params.group?.id : params.peer?.id)
  );
  const peer = params.peer || null;
  const group = params.group || null;
  const seedItems = useMemo(
    () => (Array.isArray(params.items) ? params.items : []),
    [params.items]
  );

  const displayName =
    convType === "group"
      ? String(group?.name || "").trim() || "Group"
      : resolveSenderName(peer?.name);
  const avatar = convType === "group" ? "" : String(peer?.avatar || "");
  const subtitle =
    convType === "group"
      ? "Group call"
      : String(peer?.role || peer?.department || "").trim();

  const [calls, setCalls] = useState(seedItems);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(seedItems.length === 0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const loadingMoreRef = useRef(false);
  const serverSupportsConvFilterRef = useRef(true);

  const loadHistory = useCallback(async () => {
    if (!convId) {
      setLoading(false);
      return;
    }
    if (seedItems.length === 0) setLoading(true);
    setError("");
    try {
      const res = await fetchCallHistory({
        limit: 30,
        conversationId: convId,
      });
      const raw = res.items || [];
      const matching = raw.filter((it) => matchesConversation(it, convType, convId));
      const serverFiltered = raw.length > 0 && matching.length === raw.length;
      serverSupportsConvFilterRef.current = serverFiltered;

      if (matching.length > 0) {
        const mergedMap = new Map();
        for (const it of [...matching, ...seedItems]) {
          if (it?.id) mergedMap.set(String(it.id), it);
        }
        const merged = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setCalls(merged);
        setNextCursor(serverFiltered ? res.nextCursor : null);
      } else if (seedItems.length > 0) {
        setCalls(seedItems);
        setNextCursor(null);
      } else {
        setCalls([]);
        setNextCursor(null);
      }
    } catch (err) {
      if (seedItems.length > 0) {
        setCalls(seedItems);
      } else {
        setError(getFriendlyError(err, "Could not load call details."));
      }
    } finally {
      setLoading(false);
    }
  }, [convId, convType, seedItems]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    return subscribeCallsStore((snap) => {
      const cached = (snap?.allItems || []).filter((it) =>
        matchesConversation(it, convType, convId)
      );
      if (cached.length === 0) return;
      setCalls((prev) => {
        const map = new Map();
        for (const it of [...prev, ...cached]) {
          if (it?.id) map.set(String(it.id), it);
        }
        return Array.from(map.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      });
    });
  }, [convId, convType]);

  const loadMore = useCallback(async () => {
    if (
      !nextCursor ||
      !serverSupportsConvFilterRef.current ||
      loadingMoreRef.current ||
      loading
    ) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await fetchCallHistory({
        limit: 30,
        cursor: nextCursor,
        conversationId: convId,
      });
      const matching = (res.items || []).filter((it) =>
        matchesConversation(it, convType, convId)
      );
      setCalls((prev) => {
        const seen = new Set(prev.map((p) => String(p.id)));
        const next = [...prev];
        for (const it of matching) {
          if (!seen.has(String(it.id))) {
            seen.add(String(it.id));
            next.push(it);
          }
        }
        return next;
      });
      setNextCursor(res.nextCursor);
    } catch {
      // ignore pagination error
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [nextCursor, loading, convId, convType]);

  const isAnyCallBusy =
    Boolean(isCallBusy) ||
    (groupCall?.status && groupCall.status !== "idle");

  const handleCall = useCallback(
    (callType) => {
      if (isAnyCallBusy) {
        showAlert({
          type: "info",
          title: "Call in progress",
          message: "You are already in an active call.",
        });
        return;
      }
      if (convType === "group") {
        if (!convId) return;
        startGroupCall({
          chatId: convId,
          type: callType,
          groupName: displayName,
        });
        return;
      }
      if (!convId || displayName === "Unknown member") {
        showAlert({
          type: "warning",
          title: "Unavailable",
          message: "This user is no longer available for calls.",
        });
        return;
      }
      startCall({
        conversationId: convId,
        peerUser: {
          id: convId,
          name: displayName,
          avatar,
        },
        type: callType,
      });
    },
    [
      isAnyCallBusy,
      showAlert,
      convType,
      convId,
      displayName,
      avatar,
      startCall,
      startGroupCall,
    ]
  );

  const handleOpenChat = useCallback(() => {
    if (!convId) return;
    navigation.navigate("Chat", {
      conversationId: convId,
      type: convType,
      title: displayName,
      avatar,
    });
  }, [navigation, convId, convType, displayName, avatar]);

  const summary = useMemo(() => {
    const totalCalls = calls.length;
    const totalSec = calls.reduce(
      (sum, c) =>
        sum + (c?.status === "completed" ? Math.max(0, Number(c.durationSec) || 0) : 0),
      0
    );
    const lastCallAt = calls[0]?.createdAt || null;
    return {
      totalCalls,
      totalTalkTime: formatDurationLong(totalSec),
      lastCall: lastCallAt ? formatFullDateTime(lastCallAt) : "—",
    };
  }, [calls]);

  const rows = useMemo(() => {
    const out = [];
    let curDay = "";
    for (const c of calls) {
      if (!c) continue;
      const dayKey = getCallDayKey(c.createdAt);
      if (dayKey && dayKey !== curDay) {
        curDay = dayKey;
        out.push({
          kind: "header",
          key: `hdr-${dayKey}-${out.length}`,
          label: formatCallDayLabel(c.createdAt),
        });
      }
      out.push({
        kind: "call",
        key: `call-${String(c.id || out.length)}`,
        call: c,
      });
    }
    return out;
  }, [calls]);

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  const listHeader = (
    <View style={styles.headerSections}>
      <View
        style={[
          styles.contactCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Avatar
          src={avatar}
          name={displayName}
          size="xl"
          type={convType}
          onPress={
            convType === "dm" &&
            convId &&
            displayName &&
            displayName.toLowerCase() !== "unknown member"
              ? () =>
                  navigation.navigate("UserProfile", {
                    userId: convId,
                    name: displayName,
                    avatar,
                  })
              : undefined
          }
        />
        <Text numberOfLines={2} style={[styles.contactName, { color: theme.text }]}>
          {displayName}
        </Text>
        {subtitle ? (
          <Text style={[styles.contactSub, { color: theme.textSecondary }]}>
            {subtitle}
          </Text>
        ) : null}

        <View style={styles.actionRow}>
          {convId ? (
            <Pressable onPress={handleOpenChat} style={styles.actionCol}>
              <View
                style={[
                  styles.roundBtn,
                  {
                    backgroundColor: theme.accentSoft || theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Ionicons
                  name="chatbubble-outline"
                  size={21}
                  color={theme.primary}
                />
              </View>
              <Text style={[styles.actionLabel, { color: theme.text }]}>
                Message
              </Text>
            </Pressable>
          ) : null}

          <Pressable onPress={() => handleCall("voice")} style={styles.actionCol}>
            <View
              style={[
                styles.roundBtn,
                {
                  backgroundColor: theme.accentSoft || theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <Ionicons name="call-outline" size={21} color={theme.primary} />
            </View>
            <Text style={[styles.actionLabel, { color: theme.text }]}>
              Voice call
            </Text>
          </Pressable>

          <Pressable onPress={() => handleCall("video")} style={styles.actionCol}>
            <View
              style={[
                styles.roundBtn,
                {
                  backgroundColor: theme.accentSoft || theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <Ionicons
                name="videocam-outline"
                size={21}
                color={theme.primary}
              />
            </View>
            <Text style={[styles.actionLabel, { color: theme.text }]}>
              Video call
            </Text>
          </Pressable>
        </View>
      </View>

      <View
        style={[
          styles.summaryCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.summaryItem}>
          <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
            Total calls
          </Text>
          <Text style={[styles.summaryValue, { color: theme.text }]}>
            {summary.totalCalls}
          </Text>
        </View>
        <View style={[styles.summaryDivider, { backgroundColor: theme.border }]} />
        <View style={styles.summaryItem}>
          <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
            Total talk time
          </Text>
          <Text style={[styles.summaryValue, { color: theme.text }]}>
            {summary.totalTalkTime}
          </Text>
        </View>
        <View style={[styles.summaryDivider, { backgroundColor: theme.border }]} />
        <View style={styles.summaryItem}>
          <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
            Last call
          </Text>
          <Text style={[styles.summaryValue, { color: theme.text }]}>
            {summary.lastCall}
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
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
          accessibilityLabel="Back"
        >
          <Ionicons name="arrow-back" size={22} color={theme.headerText} />
        </Pressable>
        <Text style={[styles.topTitle, { color: theme.headerText }]}>
          Call info
        </Text>
      </View>

      {loading && rows.length === 0 ? (
        <View style={{ flex: 1 }}>
          {listHeader}
          <SkeletonList count={5} />
        </View>
      ) : error && rows.length === 0 ? (
        <View style={{ flex: 1 }}>
          {listHeader}
          <View style={styles.centerState}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              Could not load calls
            </Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              {error}
            </Text>
            <Pressable
              onPress={loadHistory}
              style={[styles.retryBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.key}
          ListHeaderComponent={listHeader}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          contentContainerStyle={{
            paddingBottom: Math.max(insets.bottom, 16) + 16,
          }}
          renderItem={({ item }) => {
            if (item.kind === "header") {
              return (
                <View style={styles.dayHeader}>
                  <Text style={[styles.dayHeaderText, { color: theme.textSecondary }]}>
                    {item.label}
                  </Text>
                </View>
              );
            }
            const d = getCallRowDetails(item.call);
            const tint =
              d.colorKey === "success"
                ? theme.success
                : d.colorKey === "danger"
                ? theme.danger
                : theme.textSecondary;

            return (
              <View
                style={[
                  styles.callRow,
                  {
                    backgroundColor: theme.surface,
                    borderBottomColor: theme.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.callIconCircle,
                    { backgroundColor: `${tint}1F` },
                  ]}
                >
                  <Ionicons name={d.iconName} size={19} color={tint} />
                  <View
                    style={[
                      styles.dirBadge,
                      { backgroundColor: theme.surface },
                    ]}
                  >
                    <Ionicons name={d.arrowName} size={11} color={tint} />
                  </View>
                </View>

                <View style={styles.callBody}>
                  <View style={styles.callTitleRow}>
                    <Text
                      numberOfLines={1}
                      style={[styles.callTitle, { color: theme.text }]}
                    >
                      {d.title}
                    </Text>
                    <Text style={[styles.callTime, { color: theme.textSecondary }]}>
                      {d.timeStr}
                    </Text>
                  </View>
                  <Text style={[styles.callSub, { color: theme.textSecondary }]}>
                    {d.subtitle}
                  </Text>
                  {d.endedLine ? (
                    <Text style={[styles.callEnded, { color: theme.textSecondary }]}>
                      {d.endedLine}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          }}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={theme.primary} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.centerState}>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No calls recorded
              </Text>
            </View>
          }
        />
      )}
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
  headerSections: {
    padding: 16,
    gap: 12,
  },
  contactCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  contactName: {
    fontSize: 22,
    fontWeight: "700",
    marginTop: 12,
    textAlign: "center",
  },
  contactSub: {
    fontSize: 13.5,
    marginTop: 4,
    textAlign: "center",
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 24,
    marginTop: 18,
  },
  actionCol: {
    alignItems: "center",
    gap: 6,
    minWidth: 68,
  },
  roundBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  summaryCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  summaryItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
  },
  summaryLabel: {
    fontSize: 13.5,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: "700",
  },
  dayHeader: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  dayHeaderText: {
    fontSize: 13,
    fontWeight: "700",
  },
  callRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  callIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  dirBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  callBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  callTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  callTitle: {
    fontSize: 15,
    fontWeight: "700",
    flex: 1,
  },
  callTime: {
    fontSize: 12.5,
  },
  callSub: {
    fontSize: 13,
  },
  callEnded: {
    fontSize: 12,
  },
  centerState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 32,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15.5,
    fontWeight: "700",
  },
  emptySub: {
    fontSize: 13,
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 6,
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 20,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "700",
  },
  footerLoader: {
    paddingVertical: 16,
    alignItems: "center",
  },
});
