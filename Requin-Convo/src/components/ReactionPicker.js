import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../theme/theme";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export default function ReactionPicker({
  activeEmoji = "",
  onSelect,
}) {
  const { theme } = useTheme();

  return (
    <View
      style={[
        styles.pill,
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
            onPress={() => onSelect?.(emoji)}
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
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: "absolute",
    top: 10,
    alignSelf: "center",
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
});
