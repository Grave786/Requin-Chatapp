import React, { useEffect, useRef } from "react";
import {
  ActivityIndicator,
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
import { formatChatTime } from "../utils/format";

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function HighlightedSnippet({ text, query, theme }) {
  const raw = String(text || "");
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
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const inputRef = useRef(null);
  const paddingTop = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus?.();
    }, 60);
    return () => clearTimeout(timer);
  }, []);

  const trimmed = query.trim();

  return (
    <View style={styles.wrapper}>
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
            style={[styles.input, { color: theme.textPrimary }]}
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

      {(trimmed.length > 0 || loading || error || hasSearched) ? (
        <View
          style={[
            styles.resultsBox,
            {
              backgroundColor: theme.surface,
              borderBottomColor: theme.border,
            },
          ]}
        >
          {trimmed.length === 1 ? (
            <Text style={[styles.statusText, { color: theme.textSecondary }]}>
              Type at least 2 characters to search
            </Text>
          ) : loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={theme.accent} />
              <Text style={[styles.statusText, { color: theme.textSecondary }]}>
                Searching messages...
              </Text>
            </View>
          ) : error ? (
            <View style={styles.errorRow}>
              <Text style={[styles.errorText, { color: theme.danger }]}>
                {error}
              </Text>
              {onRetry ? (
                <Pressable onPress={onRetry} hitSlop={8}>
                  <Text style={[styles.retryText, { color: theme.primary }]}>
                    Retry
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : hasSearched && results.length === 0 ? (
            <Text style={[styles.statusText, { color: theme.textSecondary }]}>
              No messages found
            </Text>
          ) : (
            <FlatList
              data={results}
              keyExtractor={(item, idx) => String(item?.id || idx)}
              keyboardShouldPersistTaps="handled"
              style={styles.list}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => onSelectResult?.(item)}
                  android_ripple={{ color: theme.surfaceAlt }}
                  style={({ pressed }) => [
                    styles.resultRow,
                    { borderBottomColor: theme.border },
                    pressed ? { backgroundColor: theme.surfaceAlt } : null,
                  ]}
                >
                  <View style={styles.resultTop}>
                    <Text
                      numberOfLines={1}
                      style={[styles.senderName, { color: theme.textPrimary }]}
                    >
                      {item?.sender?.name || "Unknown member"}
                    </Text>
                    <Text style={[styles.timeText, { color: theme.textSecondary }]}>
                      {formatChatTime(item?.createdAt)}
                    </Text>
                  </View>
                  <HighlightedSnippet
                    text={item?.fileName || item?.snippet || ""}
                    query={trimmed}
                    theme={theme}
                  />
                </Pressable>
              )}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    zIndex: 20,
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
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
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
  resultsBox: {
    maxHeight: 280,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  list: {
    maxHeight: 280,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
  },
  retryText: {
    fontSize: 13,
    fontWeight: "600",
  },
  statusText: {
    fontSize: 13,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  resultRow: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
    fontSize: 14,
    fontWeight: "600",
  },
  timeText: {
    fontSize: 11,
  },
  snippet: {
    fontSize: 13,
    lineHeight: 18,
  },
});
