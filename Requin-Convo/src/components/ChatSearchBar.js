import React, { useEffect, useRef } from "react";
import {
  FlatList,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { stripRichText } from "../utils/richText";
import Avatar from "./Avatar";
import { SkeletonList } from "./Skeleton";

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatTime12h(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function HighlightedSnippet({ text, query, theme }) {
  const raw = stripRichText(String(text || ""));
  const q = String(query || "").trim();
  if (!raw || q.length < 2) {
    return (
      <Text numberOfLines={2} style={[styles.snippet, { color: theme.textSecondary }]}>
        {raw}
      </Text>
    );
  }
  const re = new RegExp(`(${escapeRegExp(q)})`, "ig");
  const parts = raw.split(re);
  return (
    <Text numberOfLines={2} style={[styles.snippet, { color: theme.textSecondary }]}>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <Text
            key={idx}
            style={{
              backgroundColor: theme.accentSoft,
              color: theme.primary,
              fontWeight: "700",
            }}
          >
            {part}
          </Text>
        ) : (
          part
        )
      )}
    </Text>
  );
}

export default function ChatSearchBar({
  query = "",
  onChangeQuery,
  onClose,
  results = [],
  loading = false,
  error = "",
  hasSearched = false,
  onSelectResult,
  onRetry,
  keyboardHeight = 0,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const inputRef = useRef(null);
  const paddingTop = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;
  const bottomPad = keyboardHeight > 0 ? keyboardHeight : insets.bottom;

  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus?.();
    }, 60);
    return () => clearTimeout(timer);
  }, []);

  const trimmed = query.trim();

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.headerBar,
          {
            paddingTop,
            backgroundColor: theme.header,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <Pressable
          onPress={onClose}
          hitSlop={10}
          style={styles.iconBtn}
          accessibilityLabel="Close search"
        >
          <Ionicons name="arrow-back" size={22} color={theme.headerText} />
        </Pressable>

        <View
          style={[
            styles.inputWrap,
            {
              backgroundColor: theme.composerInput,
              borderColor: theme.border,
            },
          ]}
        >
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={onChangeQuery}
            placeholder="Search messages..."
            placeholderTextColor={theme.textSecondary}
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.input, { color: theme.text }]}
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => onChangeQuery?.("")}
              hitSlop={8}
              style={styles.clearBtn}
              accessibilityLabel="Clear search text"
            >
              <Ionicons name="close-circle" size={18} color={theme.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={[styles.resultsArea, { paddingBottom: bottomPad }]}>
        {trimmed.length === 0 ? (
          <View style={styles.centerState}>
            <Ionicons
              name="search-outline"
              size={38}
              color={theme.textSecondary}
            />
            <Text style={[styles.stateText, { color: theme.textSecondary }]}>
              Search messages in this conversation
            </Text>
          </View>
        ) : trimmed.length === 1 ? (
          <View style={styles.centerState}>
            <Text style={[styles.stateText, { color: theme.textSecondary }]}>
              Type at least 2 characters to search
            </Text>
          </View>
        ) : loading ? (
          <SkeletonList count={6} />
        ) : error ? (
          <View style={styles.centerState}>
            <Ionicons
              name="alert-circle-outline"
              size={36}
              color={theme.danger}
            />
            <Text style={[styles.errorText, { color: theme.danger }]}>
              {error}
            </Text>
            {onRetry ? (
              <Pressable
                onPress={onRetry}
                style={[styles.retryBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        ) : hasSearched && results.length === 0 ? (
          <View style={styles.centerState}>
            <Ionicons
              name="search-outline"
              size={38}
              color={theme.textSecondary}
            />
            <Text style={[styles.stateText, { color: theme.textSecondary }]}>
              No messages found
            </Text>
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item, idx) => String(item?.id || idx)}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              results.length > 0 ? (
                <Text
                  style={[
                    styles.countHeader,
                    { color: theme.textSecondary, borderBottomColor: theme.border },
                  ]}
                >
                  {results.length} {results.length === 1 ? "result" : "results"}
                </Text>
              ) : null
            }
            renderItem={({ item }) => {
              const senderName = item?.sender?.name || "Unknown member";
              return (
                <View>
                  <Pressable
                    onPress={() => onSelectResult?.(item)}
                    android_ripple={{ color: theme.surfaceAlt }}
                    style={({ pressed }) => [
                      styles.resultRow,
                      pressed ? { backgroundColor: theme.surfaceAlt } : null,
                    ]}
                  >
                    <Avatar
                      src={item?.sender?.avatar || ""}
                      name={senderName}
                      size="sm"
                    />
                    <View style={styles.rowBody}>
                      <View style={styles.resultTop}>
                        <Text
                          numberOfLines={1}
                          style={[styles.senderName, { color: theme.text }]}
                        >
                          {senderName}
                        </Text>
                        <Text
                          style={[
                            styles.timeText,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {formatTime12h(item?.createdAt)}
                        </Text>
                      </View>
                      <HighlightedSnippet
                        text={item?.fileName || item?.snippet || ""}
                        query={trimmed}
                        theme={theme}
                      />
                    </View>
                  </Pressable>
                  <View
                    style={[styles.divider, { backgroundColor: theme.border }]}
                  />
                </View>
              );
            }}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  headerBar: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    padding: 6,
  },
  inputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    height: 40,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  clearBtn: {
    paddingLeft: 6,
  },
  resultsArea: {
    flex: 1,
  },
  countHeader: {
    fontSize: 12,
    fontWeight: "600",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  resultTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 2,
  },
  senderName: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: "600",
  },
  timeText: {
    fontSize: 11.5,
  },
  snippet: {
    fontSize: 13.5,
    lineHeight: 18,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 64,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 10,
  },
  stateText: {
    fontSize: 14,
    textAlign: "center",
  },
  errorText: {
    fontSize: 13.5,
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 4,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "600",
  },
});
