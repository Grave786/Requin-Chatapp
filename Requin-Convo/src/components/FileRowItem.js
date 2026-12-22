import React, { memo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { formatBytes, formatFullDateTime } from "../utils/format";

export const FILE_ROW_HEIGHT = 74;

function getFileTypeVisual(mediaKind, accentColor) {
  switch (mediaKind) {
    case "pdf":
      return { icon: "document-text", color: "#EF4444" };
    case "doc":
      return { icon: "document-text", color: "#3B82F6" };
    case "sheet":
      return { icon: "grid", color: "#10B981" };
    case "ppt":
      return { icon: "easel", color: "#F59E0B" };
    case "zip":
      return { icon: "archive", color: "#A855F7" };
    case "audio":
      return { icon: "musical-notes", color: "#14B8A6" };
    default:
      return { icon: "document-outline", color: accentColor || "#60A5FA" };
  }
}

function FileRowItem({
  item,
  downloading = false,
  progress = 0,
  onPress,
  onPressConversation,
}) {
  const { theme } = useTheme();
  const visual = getFileTypeVisual(item?.mediaKind, theme.accent);
  const sizeLabel = formatBytes(item?.fileSize);
  const dateLabel = formatFullDateTime(item?.createdAt);
  const metaText = [sizeLabel, dateLabel].filter(Boolean).join(" • ");
  const senderLabel = item?.senderName || "Unknown member";
  const convName = item?.conversationName || "";
  const canOpenChat = Boolean(item?.conversationId);

  return (
    <Pressable
      onPress={() => onPress?.(item)}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? theme.surfaceAlt : theme.surface,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <View
        style={[
          styles.iconBox,
          { backgroundColor: `${visual.color}1A`, borderColor: `${visual.color}33` },
        ]}
      >
        <Ionicons name={visual.icon} size={22} color={visual.color} />
      </View>

      <View style={styles.body}>
        <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
          {item?.fileName || "File"}
        </Text>
        {metaText ? (
          <Text
            numberOfLines={1}
            style={[styles.meta, { color: theme.textSecondary }]}
          >
            {metaText}
          </Text>
        ) : null}
        <View style={styles.subRow}>
          <Text
            numberOfLines={1}
            style={[styles.subText, { color: theme.textSecondary }]}
          >
            {senderLabel}
          </Text>
          {convName ? (
            <>
              <Text style={[styles.subText, { color: theme.textSecondary }]}>
                {" • "}
              </Text>
              {canOpenChat ? (
                <Pressable
                  onPress={(e) => {
                    e?.stopPropagation?.();
                    onPressConversation?.(item);
                  }}
                  hitSlop={6}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.convLink, { color: theme.accent }]}
                  >
                    {convName}
                  </Text>
                </Pressable>
              ) : (
                <Text
                  numberOfLines={1}
                  style={[styles.subText, { color: theme.textSecondary }]}
                >
                  {convName}
                </Text>
              )}
            </>
          ) : null}
        </View>
      </View>

      <View style={styles.right}>
        {downloading ? (
          <View style={styles.progressWrap}>
            <ActivityIndicator size="small" color={theme.accent} />
            {progress > 0 && progress < 100 ? (
              <Text style={[styles.progressText, { color: theme.textSecondary }]}>
                {progress}%
              </Text>
            ) : null}
          </View>
        ) : (
          <Ionicons
            name="download-outline"
            size={20}
            color={theme.textSecondary}
          />
        )}
      </View>
    </Pressable>
  );
}

export default memo(FileRowItem);

const styles = StyleSheet.create({
  row: {
    height: FILE_ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flex: 1,
    justifyContent: "center",
    gap: 2,
  },
  name: {
    fontSize: 14,
    fontWeight: "600",
  },
  meta: {
    fontSize: 12,
  },
  subRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  subText: {
    fontSize: 11,
    flexShrink: 1,
  },
  convLink: {
    fontSize: 11,
    fontWeight: "600",
    maxWidth: 140,
  },
  right: {
    width: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  progressWrap: {
    alignItems: "center",
    gap: 2,
  },
  progressText: {
    fontSize: 10,
    fontWeight: "600",
  },
});
