import React, { useEffect, useRef, useState } from "react";
import { Animated, Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import Avatar from "./Avatar";

const INCOMING_AWAKE_TAG = "requin-incoming-call";

export default function IncomingCallModal({
  visible = false,
  caller = null,
  callType = "voice",
  timeoutMs = 45000,
  onAccept,
  onDecline,
  onTimeout,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const slideAnim = useRef(new Animated.Value(80)).current;
  const ringAnim = useRef(new Animated.Value(0)).current;
  const acceptPulse = useRef(new Animated.Value(1)).current;
  const [acted, setActed] = useState(false);

  useEffect(() => {
    setActed(false);
  }, [visible, caller?.name]);

  useEffect(() => {
    if (!visible) return undefined;
    activateKeepAwakeAsync(INCOMING_AWAKE_TAG).catch(() => {});
    const timer = setTimeout(() => {
      onTimeout?.();
    }, timeoutMs);
    return () => {
      clearTimeout(timer);
      try {
        deactivateKeepAwake(INCOMING_AWAKE_TAG);
      } catch {
        // ignore
      }
    };
  }, [visible, timeoutMs, onTimeout]);

  useEffect(() => {
    if (!visible) return undefined;
    slideAnim.setValue(80);
    Animated.spring(slideAnim, {
      toValue: 0,
      damping: 18,
      stiffness: 160,
      useNativeDriver: true,
    }).start();

    const ringLoop = Animated.loop(
      Animated.timing(ringAnim, {
        toValue: 1,
        duration: 1700,
        useNativeDriver: true,
      })
    );
    const btnLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(acceptPulse, {
          toValue: 1.07,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(acceptPulse, {
          toValue: 1,
          duration: 650,
          useNativeDriver: true,
        }),
      ])
    );
    ringLoop.start();
    btnLoop.start();
    return () => {
      ringLoop.stop();
      btnLoop.stop();
    };
  }, [visible, slideAnim, ringAnim, acceptPulse]);

  if (!visible) return null;

  const callerName = caller?.name || "Incoming caller";
  const callerAvatar = caller?.avatar || "";
  const subtitle =
    callType === "video" ? "Incoming video call" : "Incoming voice call";

  const ringScale = ringAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.45],
  });
  const ringOpacity = ringAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 0],
  });

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDecline}
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.chatBg,
            paddingTop: Math.max(insets.top, 24) + 24,
            paddingBottom: Math.max(insets.bottom, 24) + 28,
          },
        ]}
      >
        {callerAvatar ? (
          <Image
            source={{ uri: callerAvatar }}
            blurRadius={40}
            style={[StyleSheet.absoluteFill, { opacity: 0.35 }]}
            resizeMode="cover"
          />
        ) : null}

        <Animated.View
          style={[
            styles.topInfo,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          <View style={styles.ringStage}>
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  borderColor: theme.primary,
                  opacity: ringOpacity,
                  transform: [{ scale: ringScale }],
                },
              ]}
            />
            <View
              style={[
                styles.avatarRing,
                {
                  borderColor: theme.accentSoft,
                  backgroundColor: theme.surfaceAlt,
                },
              ]}
            >
              <Avatar src={callerAvatar} name={callerName} size={120} />
            </View>
          </View>

          <Text
            numberOfLines={2}
            style={[styles.callerName, { color: theme.text }]}
          >
            {callerName}
          </Text>
          <View style={styles.subtitleRow}>
            <Ionicons
              name={callType === "video" ? "videocam" : "call-outline"}
              size={16}
              color={theme.textSecondary}
            />
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {subtitle}
            </Text>
          </View>
        </Animated.View>

        <View style={styles.actionsRow}>
          <View style={styles.actionCol}>
            <Pressable
              onPress={() => {
                if (acted) return;
                setActed(true);
                onDecline?.();
              }}
              disabled={acted}
              hitSlop={12}
              style={({ pressed }) => [
                styles.roundBtn,
                {
                  backgroundColor: theme.danger,
                  opacity: acted ? 0.5 : pressed ? 0.85 : 1,
                },
              ]}
              accessibilityLabel="Decline call"
            >
              <Ionicons
                name="call-outline"
                size={30}
                color="#FFFFFF"
                style={{ transform: [{ rotate: "135deg" }] }}
              />
            </Pressable>
            <Text style={[styles.actionLabel, { color: theme.textSecondary }]}>
              Decline
            </Text>
          </View>

          <View style={styles.actionCol}>
            <Animated.View style={{ transform: [{ scale: acceptPulse }] }}>
              <Pressable
                onPress={() => {
                  if (acted) return;
                  setActed(true);
                  onAccept?.();
                }}
                disabled={acted}
                hitSlop={12}
                style={({ pressed }) => [
                  styles.roundBtn,
                  {
                    backgroundColor: theme.success,
                    opacity: acted ? 0.5 : pressed ? 0.85 : 1,
                  },
                ]}
                accessibilityLabel="Accept call"
              >
                <Ionicons name="call-outline" size={30} color="#FFFFFF" />
              </Pressable>
            </Animated.View>
            <Text style={[styles.actionLabel, { color: theme.textSecondary }]}>
              Accept
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  topInfo: {
    alignItems: "center",
    marginTop: 32,
    gap: 12,
  },
  ringStage: {
    width: 156,
    height: 156,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  pulseRing: {
    position: "absolute",
    width: 136,
    height: 136,
    borderRadius: 68,
    borderWidth: 2.5,
  },
  avatarRing: {
    padding: 6,
    borderRadius: 72,
    borderWidth: 4,
  },
  callerName: {
    fontSize: 28,
    fontWeight: "700",
    textAlign: "center",
  },
  subtitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  subtitle: {
    fontSize: 15,
    fontWeight: "500",
  },
  actionsRow: {
    width: "100%",
    maxWidth: 300,
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    marginBottom: 24,
  },
  actionCol: {
    alignItems: "center",
    gap: 10,
  },
  roundBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  actionLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
});
