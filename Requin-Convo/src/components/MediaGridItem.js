import React, { memo, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

let ExpoImage = null;
try {
  ExpoImage = require("expo-image")?.Image || null;
} catch {
  ExpoImage = null;
}

function safeLogUrl(url) {
  return String(url || "").split("?")[0].slice(0, 160);
}

function formatDuration(sec) {
  const total = Math.max(0, Math.floor(Number(sec || 0)));
  if (!total) return "";
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function MediaGridItem({ item, size, opening = false, onPress }) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);
  const [imgLoading, setImgLoading] = useState(Boolean(item?.thumbnailUrl || item?.url));
  const [retryTick, setRetryTick] = useState(0);
  const isVideo = item?.mediaKind === "video";
  const durLabel = isVideo ? formatDuration(item?.durationSec) : "";
  const thumbUri = item?.thumbnailUrl || item?.url || "";

  const handleImageError = (err) => {
    const errMsg = err?.error || err?.nativeEvent?.error || "load failed";
    console.warn("[files] thumb error:", safeLogUrl(thumbUri), errMsg);
    setImgLoading(false);
    setFailed(true);
  };

  const handlePress = () => {
    if (failed) {
      setFailed(false);
      setImgLoading(true);
      setRetryTick((t) => t + 1);
      return;
    }
    onPress?.(item);
  };

  return (
    <Pressable
      onPress={handlePress}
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
      accessibilityLabel={failed ? "Retry thumbnail" : isVideo ? "Open video" : "Open image"}
    >
      {thumbUri && !failed ? (
        ExpoImage ? (
          <ExpoImage
            key={`${thumbUri}:${retryTick}`}
            source={{ uri: thumbUri }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={String(item?.id || thumbUri)}
            onLoadStart={() => setImgLoading(true)}
            onLoadEnd={() => setImgLoading(false)}
            onError={handleImageError}
          />
        ) : (
          <Image
            key={`${thumbUri}:${retryTick}`}
            source={{ uri: thumbUri }}
            style={styles.image}
            resizeMode="cover"
            onLoadStart={() => setImgLoading(true)}
            onLoadEnd={() => setImgLoading(false)}
            onError={handleImageError}
          />
        )
      ) : (
        <View style={styles.placeholder}>
          <Ionicons
            name={failed ? "refresh-circle-outline" : isVideo ? "videocam-outline" : "image-outline"}
            size={24}
            color={theme.textSecondary}
          />
          {failed ? (
            <Text style={[styles.retryHint, { color: theme.textSecondary }]}>
              Tap to retry
            </Text>
          ) : null}
        </View>
      )}

      {imgLoading && thumbUri && !failed ? (
        <View
          style={[
            StyleSheet.absoluteFillObject,
            { backgroundColor: theme.surfaceAlt, opacity: 0.65 },
          ]}
          pointerEvents="none"
        />
      ) : null}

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
    gap: 3,
    paddingHorizontal: 4,
  },
  retryHint: {
    fontSize: 10,
    fontWeight: "600",
    textAlign: "center",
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
