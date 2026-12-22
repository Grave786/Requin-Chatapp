import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "../theme/theme";

function formatSeparatorLabel(dateValue) {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return "";

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round(
    (startToday.getTime() - startTarget.getTime()) / (24 * 60 * 60 * 1000)
  );

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";

  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

export default function DateSeparator({ date }) {
  const { theme } = useTheme();
  const label = formatSeparatorLabel(date);
  if (!label) return null;

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.pill,
          { backgroundColor: theme.systemPill, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.text, { color: theme.textSecondary }]}>
          {label}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    marginVertical: 10,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: {
    fontSize: 11.5,
    fontWeight: "700",
  },
});
