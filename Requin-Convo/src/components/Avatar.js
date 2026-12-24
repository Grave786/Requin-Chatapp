import React, { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { getInitials } from "../utils/format";
import { getTypeIcon } from "../utils/icons";

const SIZE_MAP = {
  sm: 32,
  md: 44,
  lg: 64,
  xl: 92,
};

export default function Avatar({
  src,
  name = "",
  size = "md",
  type = "dm",
  iconText = "",
  onPress,
}) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);

  const pxSize = typeof size === "number" ? size : SIZE_MAP[size] || SIZE_MAP.md;

  const normalizedSrc =
    typeof src === "string" &&
    src.trim() !== "" &&
    src.trim().toLowerCase() !== "null" &&
    src.trim().toLowerCase() !== "undefined"
      ? src.trim()
      : "";

  useEffect(() => {
    setFailed(false);
  }, [normalizedSrc]);

  const showImg = Boolean(normalizedSrc) && !failed;
  const fontSize = Math.max(12, Math.round(pxSize * 0.36));
  const iconSize = Math.max(16, Math.round(pxSize * 0.5));
  const isGroupOrChannel = type === "group" || type === "channel";
  const customTypeIcon = isGroupOrChannel ? getTypeIcon(type) : null;

  const content = (
    <View
      style={[
        styles.wrap,
        {
          width: pxSize,
          height: pxSize,
          borderRadius: pxSize / 2,
          backgroundColor: theme.accentSoft || theme.surfaceAlt,
          borderColor: theme.border,
        },
      ]}
    >
      {showImg ? (
        <Image
          source={{ uri: normalizedSrc }}
          onError={() => setFailed(true)}
          style={{ width: pxSize, height: pxSize, borderRadius: pxSize / 2 }}
        />
      ) : customTypeIcon ? (
        <Image
          source={customTypeIcon}
          style={{ width: iconSize, height: iconSize }}
          resizeMode="contain"
        />
      ) : isGroupOrChannel ? (
        <Ionicons
          name={type === "channel" ? "megaphone-outline" : "people-outline"}
          size={iconSize}
          color={theme.primary}
        />
      ) : (
        <Text style={[styles.initials, { color: theme.primary, fontSize }]}>
          {iconText || getInitials(name)}
        </Text>
      )}
    </View>
  );

  if (typeof onPress === "function") {
    return (
      <Pressable
        onPress={onPress}
        hitSlop={6}
        style={({ pressed }) => (pressed ? { opacity: 0.78 } : null)}
        accessibilityRole="button"
        accessibilityLabel={name ? `View profile of ${name}` : "View profile"}
      >
        {content}
      </Pressable>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
  },
  initials: {
    fontWeight: "700",
  },
});
