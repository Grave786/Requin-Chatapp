import React, { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../theme/theme";
import { getInitials } from "../utils/format";

const SIZE_MAP = {
  sm: 32,
  md: 44,
  lg: 64,
  xl: 92,
};

export default function Avatar({ src, name = "", size = "md", iconText = "" }) {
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

  return (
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
      ) : (
        <Text style={[styles.initials, { color: theme.primary, fontSize }]}>
          {iconText || getInitials(name)}
        </Text>
      )}
    </View>
  );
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
