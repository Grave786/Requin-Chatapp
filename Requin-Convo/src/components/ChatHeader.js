import React, { useRef } from "react";
import { Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useCall } from "../calls/CallContext";
import Avatar from "./Avatar";

export default function ChatHeader({
  title = "Chat",
  avatar = "",
  type = "dm",
  subtitle = "",
  isTyping = false,
  onBack,
  onPressTitle,
  onVoiceCall,
  onVideoCall,
  onPressMenu,
  right = null,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { callBannerVisible } = useCall();
  const menuBtnRef = useRef(null);
  const paddingTop = callBannerVisible
    ? 8
    : Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  const handlePressMenu = () => {
    if (!onPressMenu) return;
    if (menuBtnRef.current?.measureInWindow) {
      menuBtnRef.current.measureInWindow((x, y, width, height) => {
        onPressMenu({ x, y, width, height, bottom: y + height });
      });
    } else {
      onPressMenu(null);
    }
  };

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
        {onBack ? (
          <Pressable
            onPress={onBack}
            hitSlop={8}
            android_ripple={{ color: theme.surfaceAlt, borderless: true }}
            style={({ pressed }) => [
              styles.backBtn,
              pressed ? { opacity: 0.65 } : null,
            ]}
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={24} color={theme.headerText} />
          </Pressable>
        ) : null}

        <Pressable
          onPress={onPressTitle}
          disabled={!onPressTitle}
          android_ripple={{ color: theme.surfaceAlt }}
          style={({ pressed }) => [
            styles.titlePress,
            pressed && onPressTitle ? { opacity: 0.75 } : null,
          ]}
        >
          <Avatar
            src={avatar}
            name={title}
            size="sm"
            type={type}
          />
          <View style={styles.textWrap}>
            <Text
              numberOfLines={1}
              style={[styles.title, { color: theme.headerText }]}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                numberOfLines={1}
                style={[
                  styles.subtitle,
                  { color: isTyping ? theme.primary : theme.textSecondary },
                ]}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </Pressable>

        {(right || onPressMenu || ((type === "dm" || type === "group") && (onVoiceCall || onVideoCall))) ? (
          <View style={styles.rightSlot}>
            {right}
            {(type === "dm" || type === "group") && onVoiceCall ? (
              <Pressable
                onPress={onVoiceCall}
                hitSlop={6}
                android_ripple={{ color: theme.surfaceAlt, borderless: true }}
                style={({ pressed }) => [
                  styles.actionBtn,
                  pressed ? { opacity: 0.65 } : null,
                ]}
                accessibilityLabel="Voice call"
              >
                <Ionicons
                  name="call-outline"
                  size={22}
                  color={theme.headerText}
                />
              </Pressable>
            ) : null}
            {(type === "dm" || type === "group") && onVideoCall ? (
              <Pressable
                onPress={onVideoCall}
                hitSlop={6}
                android_ripple={{ color: theme.surfaceAlt, borderless: true }}
                style={({ pressed }) => [
                  styles.actionBtn,
                  pressed ? { opacity: 0.65 } : null,
                ]}
                accessibilityLabel="Video call"
              >
                <Ionicons
                  name="videocam-outline"
                  size={22}
                  color={theme.headerText}
                />
              </Pressable>
            ) : null}
            {onPressMenu ? (
              <Pressable
                ref={menuBtnRef}
                onPress={handlePressMenu}
                hitSlop={6}
                android_ripple={{ color: theme.surfaceAlt, borderless: true }}
                style={({ pressed }) => [
                  styles.menuBtn,
                  pressed ? { opacity: 0.65 } : null,
                ]}
                accessibilityLabel="Conversation menu"
              >
                <Ionicons
                  name="ellipsis-vertical"
                  size={20}
                  color={theme.headerText}
                />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  backBtn: {
    width: 44,
    height: 44,
    marginLeft: -8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  titlePress: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 12,
    fontWeight: "500",
    marginTop: 1,
  },
  rightSlot: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    zIndex: 2,
    gap: 0,
  },
  actionBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  menuBtn: {
    width: 44,
    height: 44,
    marginRight: -8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
});
