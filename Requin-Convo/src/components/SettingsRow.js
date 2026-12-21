import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

export function SettingsSection({ title, children }) {
  const { theme } = useTheme();
  return (
    <View style={styles.section}>
      {title ? (
        <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
          {title}
        </Text>
      ) : null}
      <View
        style={[
          styles.sectionCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

export function SettingsRow({
  icon,
  iconBg,
  title,
  subtitle = "",
  value = "",
  onPress,
  showChevron = false,
  rightIcon = null,
  danger = false,
  isLast = false,
}) {
  const { theme } = useTheme();
  const content = (
    <View
      style={[
        styles.row,
        !isLast && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor:
              iconBg || (danger ? theme.danger : theme.primary),
          },
        ]}
      >
        <Ionicons name={icon} size={18} color="#FFFFFF" />
      </View>

      <View style={styles.body}>
        <Text
          numberOfLines={1}
          style={[
            styles.title,
            { color: danger ? theme.danger : theme.text },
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

      {value ? (
        <Text
          numberOfLines={1}
          style={[styles.value, { color: theme.textSecondary }]}
        >
          {value}
        </Text>
      ) : null}

      {rightIcon ? (
        <Ionicons
          name={rightIcon}
          size={16}
          color={theme.textSecondary}
        />
      ) : null}

      {showChevron ? (
        <Ionicons
          name="chevron-forward"
          size={18}
          color={theme.textSecondary}
        />
      ) : null}
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => ({
          backgroundColor: pressed ? theme.surfaceAlt : "transparent",
        })}
      >
        {content}
      </Pressable>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 18,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 15,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  value: {
    fontSize: 13,
    maxWidth: 120,
  },
});
