import React, { useEffect, useRef } from "react";
import {
  Animated,
  Dimensions,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

const CARD_WIDTH = 216;
const ITEM_HEIGHT = 48;

export default function ChatsMenu({
  visible = false,
  anchor = null,
  onClose,
  canCreateGroup = false,
  canCreateChannel = false,
  onNewGroup,
  onNewChannel,
  onSelectChats,
  onClearAllChats,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      anim.setValue(0);
      Animated.timing(anim, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, anim]);

  const items = [
    ...(canCreateGroup
      ? [
          {
            key: "newGroup",
            label: "New group",
            icon: "people-outline",
            onPress: onNewGroup,
            danger: false,
          },
        ]
      : []),
    ...(canCreateChannel
      ? [
          {
            key: "newChannel",
            label: "New channel",
            icon: "megaphone-outline",
            onPress: onNewChannel,
            danger: false,
          },
        ]
      : []),
    {
      key: "select",
      label: "Select chats",
      icon: "checkmark-circle-outline",
      onPress: onSelectChats,
      danger: false,
    },
    {
      key: "clearAll",
      label: "Clear all chats",
      icon: "trash-outline",
      onPress: onClearAllChats,
      danger: true,
    },
  ];

  const screenHeight = Dimensions.get("window").height;
  const safeTop = Math.max(insets.top, StatusBar.currentHeight || 0);
  const estimatedHeight = items.length * ITEM_HEIGHT + 8;
  const rawTop = anchor?.bottom ? anchor.bottom + 4 : safeTop + 56;
  const topOffset = Math.max(
    safeTop + 4,
    Math.min(rawTop, screenHeight - insets.bottom - estimatedHeight - 8)
  );

  const handleSelect = (action) => {
    onClose?.();
    if (typeof action === "function") {
      setTimeout(() => {
        action();
      }, 80);
    }
  };

  const scale = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.9, 1],
  });
  const translateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [CARD_WIDTH * 0.05, 0],
  });
  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-estimatedHeight * 0.05, 0],
  });

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Animated.View
          style={[
            styles.cardWrap,
            {
              top: topOffset,
              opacity: anim,
              transform: [{ translateX }, { translateY }, { scale }],
            },
          ]}
        >
          <Pressable
            onPress={() => {}}
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            {items.map((item, idx) => {
              const color = item.danger ? theme.danger : theme.text;
              const prevNonDanger = idx > 0 && !items[idx - 1].danger;
              return (
                <React.Fragment key={item.key}>
                  {item.danger && prevNonDanger ? (
                    <View
                      style={[
                        styles.divider,
                        { backgroundColor: theme.border },
                      ]}
                    />
                  ) : null}
                  <Pressable
                    onPress={() => handleSelect(item.onPress)}
                    android_ripple={{ color: theme.surfaceAlt }}
                    style={({ pressed }) => [
                      styles.item,
                      pressed ? { backgroundColor: theme.surfaceAlt } : null,
                    ]}
                  >
                    <Ionicons name={item.icon} size={19} color={color} />
                    <Text style={[styles.label, { color }]}>{item.label}</Text>
                  </Pressable>
                </React.Fragment>
              );
            })}
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  cardWrap: {
    position: "absolute",
    right: 8,
    minWidth: 200,
    maxWidth: 240,
    width: CARD_WIDTH,
  },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    elevation: 8,
    shadowColor: "#000000",
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  item: {
    height: ITEM_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
  },
  label: {
    fontSize: 15,
    fontWeight: "500",
  },
});
