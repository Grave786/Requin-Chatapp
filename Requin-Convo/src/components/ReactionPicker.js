import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const EMOJI_CATALOG = [
  { e: "👍", k: "thumbs up like yes ok" },
  { e: "❤️", k: "heart love red" },
  { e: "😂", k: "laugh joy tears funny lol" },
  { e: "😮", k: "wow surprised open mouth" },
  { e: "😢", k: "sad cry tear" },
  { e: "🙏", k: "pray thanks please namaste" },
  { e: "🔥", k: "fire lit hot" },
  { e: "👏", k: "clap bravo applause" },
  { e: "🎉", k: "party celebrate congrats" },
  { e: "💯", k: "100 hundred perfect" },
  { e: "😍", k: "heart eyes love" },
  { e: "🥰", k: "smiling hearts love" },
  { e: "😘", k: "kiss love" },
  { e: "😊", k: "smile happy blush" },
  { e: "😁", k: "grin happy" },
  { e: "🤣", k: "rofl laugh floor" },
  { e: "😉", k: "wink" },
  { e: "😎", k: "cool sunglasses" },
  { e: "🤩", k: "star struck amazed" },
  { e: "🥳", k: "party birthday" },
  { e: "🤔", k: "think hmm" },
  { e: "🤨", k: "raised eyebrow" },
  { e: "😐", k: "neutral" },
  { e: "🙄", k: "eye roll" },
  { e: "😴", k: "sleep tired" },
  { e: "🤯", k: "mind blown" },
  { e: "😭", k: "sob cry loud" },
  { e: "😡", k: "angry mad" },
  { e: "🤬", k: "swear angry" },
  { e: "😱", k: "scream shock" },
  { e: "🤗", k: "hug" },
  { e: "🤝", k: "handshake deal" },
  { e: "👌", k: "ok perfect" },
  { e: "✌️", k: "peace victory" },
  { e: "🤞", k: "fingers crossed luck" },
  { e: "💪", k: "strong muscle" },
  { e: "👎", k: "thumbs down dislike" },
  { e: "💔", k: "broken heart" },
  { e: "💖", k: "sparkling heart" },
  { e: "✨", k: "sparkles magic" },
  { e: "⭐", k: "star" },
  { e: "🚀", k: "rocket launch" },
  { e: "✅", k: "check done yes" },
  { e: "❌", k: "cross no wrong" },
  { e: "⚡", k: "lightning fast" },
  { e: "☕", k: "coffee tea" },
  { e: "🍕", k: "pizza food" },
  { e: "🎂", k: "cake birthday" },
];

const PILL_WIDTH = 320;
const PILL_HEIGHT = 50;

export default function ReactionPicker({
  activeEmoji = "",
  anchor = null,
  onSelect,
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");

  const filteredEmojis = useMemo(() => {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return EMOJI_CATALOG;
    return EMOJI_CATALOG.filter(
      (item) => item.k.includes(q) || item.e.includes(q)
    );
  }, [query]);

  const positionStyle = useMemo(() => {
    if (!anchor || !anchor.areaWidth || !anchor.areaHeight) {
      return { top: 10, alignSelf: "center" };
    }
    const maxLeft = Math.max(10, anchor.areaWidth - PILL_WIDTH - 10);
    const preferredLeft = anchor.fromSelf
      ? anchor.areaWidth - PILL_WIDTH - 12
      : 12;
    const left = Math.max(10, Math.min(maxLeft, preferredLeft));

    const aboveTop = anchor.top - PILL_HEIGHT - 8;
    const belowTop = anchor.top + anchor.height + 8;
    const maxTop = Math.max(8, anchor.areaHeight - PILL_HEIGHT - 8);
    const top =
      aboveTop >= 8 ? Math.min(maxTop, aboveTop) : Math.min(maxTop, belowTop);

    return { top, left };
  }, [anchor]);

  const handleChoose = (emoji) => {
    const clean = String(emoji || "").trim();
    if (!clean) return;
    setPickerOpen(false);
    setQuery("");
    onSelect?.(clean);
  };

  return (
    <>
      <View
        style={[
          styles.pill,
          positionStyle,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        {REACTION_EMOJIS.map((emoji) => {
          const isActive = activeEmoji === emoji;
          return (
            <Pressable
              key={emoji}
              onPress={() => handleChoose(emoji)}
              android_ripple={{ color: theme.surfaceAlt, borderless: true }}
              style={({ pressed }) => [
                styles.emojiBtn,
                isActive
                  ? {
                      backgroundColor: theme.accentSoft,
                      borderColor: theme.primary,
                      borderWidth: 1,
                    }
                  : null,
                pressed ? { transform: [{ scale: 1.12 }] } : null,
              ]}
              accessibilityLabel={`React with ${emoji}`}
            >
              <Text style={styles.emoji}>{emoji}</Text>
            </Pressable>
          );
        })}

        <Pressable
          onPress={() => setPickerOpen(true)}
          android_ripple={{ color: theme.surfaceAlt, borderless: true }}
          style={({ pressed }) => [
            styles.plusBtn,
            { backgroundColor: theme.surfaceAlt },
            pressed ? { opacity: 0.75 } : null,
          ]}
          accessibilityLabel="More emojis"
        >
          <Ionicons name="add" size={20} color={theme.textSecondary} />
        </Pressable>
      </View>

      <Modal
        visible={pickerOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setPickerOpen(false)}
      >
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}
          onPress={() => setPickerOpen(false)}
        >
          <Pressable
            onPress={() => {}}
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                paddingBottom: Math.max(insets.bottom, 14) + 10,
              },
            ]}
          >
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                Choose reaction
              </Text>
              <Pressable
                onPress={() => setPickerOpen(false)}
                hitSlop={8}
                accessibilityLabel="Close emoji picker"
              >
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </Pressable>
            </View>

            <View
              style={[
                styles.searchRow,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <Ionicons
                name="search"
                size={16}
                color={theme.textSecondary}
              />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search or paste any emoji"
                placeholderTextColor={theme.textSecondary}
                style={[styles.searchInput, { color: theme.text }]}
                returnKeyType="done"
                onSubmitEditing={() => {
                  const trimmed = query.trim();
                  if (trimmed && !/^[a-z0-9\s]+$/i.test(trimmed)) {
                    handleChoose(trimmed);
                  }
                }}
              />
              {query.trim() && !/^[a-z0-9\s]+$/i.test(query.trim()) ? (
                <Pressable
                  onPress={() => handleChoose(query.trim())}
                  style={[styles.useBtn, { backgroundColor: theme.primary }]}
                >
                  <Text style={styles.useBtnText}>Use</Text>
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              style={styles.gridScroll}
              contentContainerStyle={styles.grid}
              keyboardShouldPersistTaps="handled"
            >
              {filteredEmojis.map((item) => {
                const isActive = activeEmoji === item.e;
                return (
                  <Pressable
                    key={item.e}
                    onPress={() => handleChoose(item.e)}
                    style={({ pressed }) => [
                      styles.gridBtn,
                      isActive
                        ? {
                            backgroundColor: theme.accentSoft,
                            borderColor: theme.primary,
                            borderWidth: 1,
                          }
                        : null,
                      pressed ? { opacity: 0.7 } : null,
                    ]}
                  >
                    <Text style={styles.gridEmoji}>{item.e}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: "absolute",
    zIndex: 25,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 6,
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  emojiBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  emoji: {
    fontSize: 21,
  },
  plusBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 2,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    paddingHorizontal: 16,
    maxHeight: "62%",
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 10,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 2,
  },
  useBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  useBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  gridScroll: {
    flexGrow: 0,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 6,
    paddingBottom: 8,
  },
  gridBtn: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  gridEmoji: {
    fontSize: 25,
  },
});
