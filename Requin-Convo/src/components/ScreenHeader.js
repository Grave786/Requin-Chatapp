import React from "react";
import { Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useCall } from "../calls/CallContext";

export default function ScreenHeader({
  title,
  subtitle = "",
  largeTitle = false,
  onBack,
  left = null,
  right = [],
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { callBannerVisible } = useCall();
  const paddingTop = callBannerVisible
    ? 8
    : Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop,
          backgroundColor: theme.header,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <View style={styles.row}>
        <View style={styles.leftArea}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={22} color={theme.headerText} />
            </Pressable>
          ) : null}
          {left}
          <View style={styles.titleWrap}>
            <Text
              numberOfLines={1}
              style={[
                styles.title,
                largeTitle ? styles.largeTitle : null,
                { color: theme.headerText },
              ]}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                numberOfLines={1}
                style={[styles.subtitle, { color: theme.textSecondary }]}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {Array.isArray(right) && right.length > 0 ? (
          <View style={styles.rightArea}>
            {right.map((action, idx) => (
              <Pressable
                key={action.key || `${action.icon}-${idx}`}
                onPress={action.onPress}
                hitSlop={8}
                style={styles.iconBtn}
                accessibilityLabel={action.label || "Action"}
              >
                <Ionicons
                  name={action.icon}
                  size={action.size || 22}
                  color={action.color || theme.headerText}
                />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  leftArea: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
  },
  largeTitle: {
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  rightArea: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
