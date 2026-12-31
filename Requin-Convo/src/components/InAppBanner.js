import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { getDevicePrefsApi } from "../api/devices";
import { getDeviceId } from "../notifications/pushClient";
import { subscribeInAppBanner } from "../state/unreadStore";
import { isConversationMuted } from "../state/chatPrefsStore";
import { stripRichText } from "../utils/richText";
import { toId } from "../utils/format";
import Avatar from "./Avatar";

const AUTO_DISMISS_MS = 4000;
const COALESCE_WINDOW_MS = 1500;

function getPreviewDisplay(rawPreview = "") {
  const text = stripRichText(String(rawPreview || "")).trim();
  if (!text) return { icon: null, text: "New message" };
  if (text === "Photo") return { icon: "image-outline", text: "Photo" };
  if (text === "Video") return { icon: "videocam-outline", text: "Video" };
  if (text === "Voice message") return { icon: "mic-outline", text: "Voice message" };
  if (text === "Call") return { icon: "call-outline", text: "Call" };
  if (text === "File" || text === "Document") {
    return { icon: "document-outline", text: "Document" };
  }
  return { icon: null, text };
}

export default function InAppBanner({ navigationRef, callActive = false }) {
  const { user, token } = useAuth();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  const [banner, setBanner] = useState(null);
  const translateY = useRef(new Animated.Value(-140)).current;
  const dismissTimerRef = useRef(null);
  const lastShownRef = useRef({ cid: "", at: 0 });
  const prefsRef = useRef({ messages: true });
  const callActiveRef = useRef(callActive);
  callActiveRef.current = callActive;

  useEffect(() => {
    if (!user?._id || !token) return;
    getDeviceId()
      .then((did) => getDevicePrefsApi(did))
      .then((p) => {
        if (p && typeof p.messages === "boolean") {
          prefsRef.current = p;
        }
      })
      .catch(() => {});
  }, [user?._id, token]);

  const hideBanner = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    Animated.timing(translateY, {
      toValue: -140,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      setBanner(null);
    });
  }, [translateY]);

  const scheduleDismiss = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
    }
    dismissTimerRef.current = setTimeout(() => {
      hideBanner();
    }, AUTO_DISMISS_MS);
  }, [hideBanner]);

  useEffect(() => {
    return subscribeInAppBanner((payload) => {
      if (!payload?.conversationId) return;
      if (AppState.currentState !== "active") return;
      if (callActiveRef.current) return;
      if (prefsRef.current?.messages === false) return;
      if (isConversationMuted(payload.type || "dm", payload.conversationId)) return;

      try {
        const route = navigationRef?.current?.getCurrentRoute?.() || navigationRef?.getCurrentRoute?.();
        if (
          route?.name === "Chat" &&
          toId(route?.params?.conversationId) === toId(payload.conversationId)
        ) {
          return;
        }
      } catch {
        // ignore
      }

      const cid = toId(payload.conversationId);
      const now = Date.now();
      const sameRecent =
        lastShownRef.current.cid === cid &&
        now - lastShownRef.current.at < COALESCE_WINDOW_MS;

      lastShownRef.current = { cid, at: now };
      setBanner(payload);
      scheduleDismiss();

      if (!sameRecent) {
        translateY.setValue(-140);
        Animated.spring(translateY, {
          toValue: 0,
          damping: 18,
          stiffness: 180,
          useNativeDriver: true,
        }).start();
      }
    });
  }, [navigationRef, scheduleDismiss, translateY]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy < -8,
      onPanResponderRelease: (_, g) => {
        if (g.dy < -16) {
          hideBanner();
        }
      },
    })
  ).current;

  if (!banner) return null;

  const preview = getPreviewDisplay(banner.preview);
  const topOffset = Math.max(insets.top, 12) + 8;
  const headerName =
    banner.type === "dm"
      ? banner.title || banner.senderName || "New message"
      : banner.senderName && banner.title && banner.senderName !== banner.title
      ? `${banner.senderName} in ${banner.title}`
      : banner.title || banner.senderName || "New message";

  const handlePress = () => {
    const target = banner;
    hideBanner();
    try {
      const nav = navigationRef?.current || navigationRef;
      if (nav?.isReady?.()) {
        nav.navigate("Chat", {
          conversationId: toId(target.conversationId),
          type: target.type || "dm",
          title: target.title || target.senderName || "Chat",
          avatar: target.avatar || "",
        });
      }
    } catch {
      // ignore
    }
  };

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        styles.wrap,
        {
          top: topOffset,
          transform: [{ translateY }],
        },
      ]}
    >
      <Pressable
        onPress={handlePress}
        style={[
          styles.card,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        <Avatar
          src={banner.avatar || ""}
          name={banner.title || banner.senderName || "Chat"}
          size="sm"
          type={banner.type || "dm"}
        />
        <View style={styles.body}>
          <View style={styles.topRow}>
            <Text
              numberOfLines={1}
              style={[styles.title, { color: theme.text }]}
            >
              {headerName}
            </Text>
            <Text style={[styles.now, { color: theme.textSecondary }]}>
              now
            </Text>
          </View>
          <View style={styles.previewRow}>
            {preview.icon ? (
              <Ionicons
                name={preview.icon}
                size={13}
                color={theme.textSecondary}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={[styles.preview, { color: theme.textSecondary }]}
            >
              {preview.text}
            </Text>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 9999,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 8,
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
  },
  now: {
    fontSize: 11,
    fontWeight: "500",
  },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  preview: {
    flex: 1,
    fontSize: 13,
  },
});
