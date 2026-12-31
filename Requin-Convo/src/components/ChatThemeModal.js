import React, { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import {
  CHAT_COLOR_THEMES,
  CHAT_WALLPAPERS,
  resolveChatTheme,
} from "../theme/chatThemes";

export default function ChatThemeModal({
  visible = false,
  initialColorId = "default",
  initialWallpaperId = "none",
  onClose,
  onSave,
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [colorId, setColorId] = useState(initialColorId || "default");
  const [wallpaperId, setWallpaperId] = useState(initialWallpaperId || "none");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setColorId(initialColorId || "default");
      setWallpaperId(initialWallpaperId || "none");
    }
  }, [visible, initialColorId, initialWallpaperId]);

  const preview = resolveChatTheme({ colorId, wallpaperId, baseTheme: theme });

  const handleApply = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave?.({ colorId, wallpaperId });
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>Chat theme</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={theme.textSecondary} />
            </Pressable>
          </View>

          <View
            style={[
              styles.previewBox,
              { backgroundColor: preview.chatBg, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.previewBubbleIn,
                { backgroundColor: theme.bubbleIn },
              ]}
            >
              <Text style={{ color: theme.bubbleInText, fontSize: 13 }}>
                Hey! How does this theme look?
              </Text>
            </View>
            <View
              style={[
                styles.previewBubbleOut,
                { backgroundColor: theme.bubbleOut },
              ]}
            >
              <Text style={{ color: theme.bubbleOutText, fontSize: 13 }}>
                Clean and easy to read!
              </Text>
            </View>
          </View>

          <Text style={[styles.label, { color: theme.textSecondary }]}>
            COLOR THEME
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {CHAT_COLOR_THEMES.map((c) => {
              const selected = c.id === colorId;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setColorId(c.id)}
                  style={styles.swatchWrap}
                >
                  <View
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: c.swatch,
                        borderColor: selected ? theme.text : "transparent",
                      },
                    ]}
                  >
                    {selected ? (
                      <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    ) : null}
                  </View>
                  <Text style={[styles.swatchLabel, { color: theme.text }]}>
                    {c.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={[styles.label, { color: theme.textSecondary }]}>
            WALLPAPER
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {CHAT_WALLPAPERS.map((w) => {
              const selected = w.id === wallpaperId;
              return (
                <Pressable
                  key={w.id}
                  onPress={() => setWallpaperId(w.id)}
                  style={[
                    styles.wallChip,
                    {
                      backgroundColor: selected
                        ? theme.accentSoft || theme.surfaceAlt
                        : theme.surfaceAlt,
                      borderColor: selected ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: selected ? theme.primary : theme.text,
                      fontSize: 12.5,
                      fontWeight: "600",
                    }}
                  >
                    {w.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            onPress={handleApply}
            disabled={saving}
            style={[styles.applyBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.applyText}>
              {saving ? "Saving..." : "Apply theme"}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 17, fontWeight: "700" },
  previewBox: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 8,
  },
  previewBubbleIn: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    maxWidth: "82%",
  },
  previewBubbleOut: {
    alignSelf: "flex-end",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    maxWidth: "82%",
  },
  label: { fontSize: 11.5, fontWeight: "700", letterSpacing: 0.5, marginTop: 2 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 4 },
  swatchWrap: { alignItems: "center", gap: 4 },
  swatch: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchLabel: { fontSize: 11.5, fontWeight: "500" },
  wallChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
  applyBtn: {
    marginTop: 6,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  applyText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
});
