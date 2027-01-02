import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

export default function PasteImageChip({ item, onPress, onDismiss }) {
  const { theme } = useTheme();
  if (!item?.uri) return null;

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => onPress?.(item)}
        style={({ pressed }) => [
          styles.chip,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
        accessibilityLabel="Paste image from clipboard"
      >
        <Image
          source={{ uri: item.uri }}
          style={[styles.thumb, { backgroundColor: theme.surfaceAlt }]}
          resizeMode="cover"
        />
        <Text numberOfLines={1} style={[styles.label, { color: theme.text }]}>
          Paste image from clipboard
        </Text>
        <Pressable
          onPress={(e) => {
            e?.stopPropagation?.();
            onDismiss?.(item.fingerprint);
          }}
          hitSlop={8}
          style={styles.closeBtn}
          accessibilityLabel="Dismiss clipboard image"
        >
          <Ionicons name="close" size={16} color={theme.textSecondary} />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 2,
    alignItems: "flex-start",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 6,
    paddingRight: 8,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: "92%",
  },
  thumb: {
    width: 36,
    height: 36,
    borderRadius: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
  closeBtn: {
    padding: 4,
    marginLeft: 2,
  },
});
