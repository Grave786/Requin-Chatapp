import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

// Static asset map for Requin-Convo/assets/images/
// No image files exist in assets/images/, so BrandLogo renders the themed fallback mark.
const LOGO_ASSETS = {};

export default function BrandLogo({ size = 110, showLabel = true }) {
  const { theme } = useTheme();
  const px = typeof size === "number" ? size : size === "small" ? 44 : 110;
  const isDarkVariant = theme.mode === "dark";
  const asset = isDarkVariant
    ? LOGO_ASSETS.dark || LOGO_ASSETS.light
    : LOGO_ASSETS.light || LOGO_ASSETS.dark;

  if (asset) {
    return (
      <Image
        source={asset}
        style={{ width: px, height: px }}
        resizeMode="contain"
        accessibilityLabel="Requin Chat"
        accessibilityRole="image"
      />
    );
  }

  const markSize = Math.round(px * 0.72);
  const radius = Math.round(markSize * 0.28);
  const iconSize = Math.round(markSize * 0.54);
  const compact = px <= 56;

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Requin Chat"
    >
      <View
        style={[
          styles.mark,
          {
            width: markSize,
            height: markSize,
            borderRadius: radius,
            backgroundColor: theme.primary,
          },
        ]}
      >
        <Ionicons name="chatbubbles" size={iconSize} color="#FFFFFF" />
      </View>
      {showLabel && !compact ? (
        <Text
          style={[
            styles.wordmark,
            { color: theme.text },
          ]}
        >
          REQUIN CHAT
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  mark: {
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    shadowColor: "#000000",
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  wordmark: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 1.6,
  },
});
