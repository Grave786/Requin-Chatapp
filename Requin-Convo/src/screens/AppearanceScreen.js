import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { THEMES, useTheme } from "../theme/theme";
import ScreenHeader from "../components/ScreenHeader";

const OPTIONS = [
  { id: "system", label: "System default", previewTheme: null },
  { id: "light", label: "Light", previewTheme: THEMES.light },
  { id: "dark", label: "Dark", previewTheme: THEMES.dark },
  { id: "navy", label: "Navy Blue", previewTheme: THEMES.navy },
  { id: "black", label: "Black (AMOLED)", previewTheme: THEMES.black },
];

export default function AppearanceScreen({ navigation }) {
  const { theme, themeId, preference, setPreference } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="App Appearance"
        onBack={() => navigation?.goBack()}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
      >
        <Text style={[styles.caption, { color: theme.textSecondary }]}>
          Choose how Requin Chat looks on this device.
        </Text>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          {OPTIONS.map((opt, idx) => {
            const selected = preference === opt.id;
            const swatch = opt.previewTheme || THEMES[themeId] || THEMES.light;
            const isLast = idx === OPTIONS.length - 1;

            return (
              <Pressable
                key={opt.id}
                onPress={() => setPreference(opt.id)}
                style={({ pressed }) => [
                  styles.row,
                  !isLast && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.border,
                  },
                  { backgroundColor: pressed ? theme.surfaceAlt : "transparent" },
                ]}
              >
                <View
                  style={[
                    styles.miniPreview,
                    {
                      backgroundColor: swatch.chatBg,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.miniBubbleIn,
                      { backgroundColor: swatch.bubbleIn },
                    ]}
                  />
                  <View
                    style={[
                      styles.miniBubbleOut,
                      { backgroundColor: swatch.bubbleOut },
                    ]}
                  />
                </View>

                <View style={styles.labelWrap}>
                  <Text style={[styles.label, { color: theme.text }]}>
                    {opt.label}
                  </Text>
                  {opt.id === "system" ? (
                    <Text
                      style={[styles.sublabel, { color: theme.textSecondary }]}
                    >
                      Matches your device light or dark mode
                    </Text>
                  ) : null}
                </View>

                {selected ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={22}
                    color={theme.primary}
                  />
                ) : (
                  <Ionicons
                    name="ellipse-outline"
                    size={22}
                    color={theme.textSecondary}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16 },
  caption: {
    fontSize: 13,
    marginBottom: 14,
    paddingHorizontal: 4,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 14,
  },
  miniPreview: {
    width: 44,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    padding: 5,
    justifyContent: "space-between",
  },
  miniBubbleIn: {
    width: 22,
    height: 8,
    borderRadius: 4,
    alignSelf: "flex-start",
  },
  miniBubbleOut: {
    width: 22,
    height: 8,
    borderRadius: 4,
    alignSelf: "flex-end",
  },
  labelWrap: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    fontSize: 15,
    fontWeight: "600",
  },
  sublabel: {
    fontSize: 12,
    marginTop: 2,
  },
});
