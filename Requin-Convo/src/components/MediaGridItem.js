import React, { memo } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

function formatDuration(sec) {
  const total = Math.max(0, Math.floor(Number(sec || 0)));
  if (!total) return "";
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function MediaGridItem({ item, size, opening = false, onPress }) {
  const { theme } = useTheme();
  const isVideo = item?.mediaKind === "video";
  const durLabel = isVideo ? formatDuration(item?.durationSec) : "";

  return (
    <Pressable
      onPress={() => onPress?.(item)}
      style={({ pressed }) => [
        styles.tile,
        {
          width: size,
          height: size,
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
      accessibilityLabel={isVideo ? "Open video" : "Open image"}
    >
      {item?.url ? (
        <Image
          source={{ uri: item.url }}
          style={styles.image}
          resizeMode="cover"
        />
      ) : (
        <View style={styles.placeholder}>
          <Ionicons
            name={isVideo ? "videocam-outline" : "image-outline"}
            size={26}
            color={theme.textSecondary}
          />
        </View>
      )}

      {isVideo ? (
        <View style={styles.playOverlay} pointerEvents="none">
          <View style={styles.playCircle}>
            <Ionicons name="play" size={18} color="#FFFFFF" />
          </View>
        </View>
      ) : null}

      {durLabel ? (
        <View style={styles.durPill} pointerEvents="none">
          <Ionicons name="videocam" size={10} color="#FFFFFF" />
          <Text style={styles.durText}>{durLabel}</Text>
        </View>
      ) : null}

      {opening ? (
        <View style={[styles.loadingOverlay, { backgroundColor: theme.overlay }]}>
          <ActivityIndicator size="small" color="#FFFFFF" />
        </View>
      ) : null}
    </Pressable>
  );
}

export default memo(MediaGridItem);

const styles = StyleSheet.create({
  tile: {
    borderRadius: 8,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  playCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  durPill: {
    position: "absolute",
    right: 5,
    bottom: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  durText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "600",
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
});
