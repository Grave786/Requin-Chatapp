import React, { useEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, Platform, StyleSheet, Vibration, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

const TRIGGER_THRESHOLD = 42;
const MAX_TRANSLATE = 64;
const EDGE_GUARD_PX = 8;

function SwipeableMessage({
  message,
  disabled = false,
  onReply,
  children,
}) {
  const { theme } = useTheme();
  const translateX = useRef(new Animated.Value(0)).current;
  const disabledRef = useRef(disabled);
  const messageRef = useRef(message);
  const onReplyRef = useRef(onReply);
  const swipingRef = useRef(false);
  const triggeredRef = useRef(false);
  const thresholdNotifiedRef = useRef(false);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    messageRef.current = message;
  }, [message]);

  useEffect(() => {
    onReplyRef.current = onReply;
  }, [onReply]);

  const springBack = () => {
    swipingRef.current = false;
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      friction: 7,
      tension: 80,
    }).start();
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponderCapture: (_, gs) => {
          if (disabledRef.current) return false;
          if (gs.x0 <= EDGE_GUARD_PX) return false;
          const shouldClaim =
            gs.dx > 6 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2;
          if (shouldClaim) {
            swipingRef.current = true;
            triggeredRef.current = false;
            thresholdNotifiedRef.current = false;
          }
          return shouldClaim;
        },
        onMoveShouldSetPanResponder: (_, gs) => {
          if (disabledRef.current) return false;
          if (gs.x0 <= EDGE_GUARD_PX) return false;
          return gs.dx > 6 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2;
        },
        onPanResponderGrant: () => {
          swipingRef.current = true;
          triggeredRef.current = false;
          thresholdNotifiedRef.current = false;
        },
        onPanResponderTerminationRequest: () => !swipingRef.current,
        onPanResponderMove: (_, gs) => {
          if (disabledRef.current) return;
          const dx = Math.max(0, gs.dx);
          if (dx >= TRIGGER_THRESHOLD && !thresholdNotifiedRef.current) {
            thresholdNotifiedRef.current = true;
            if (Platform.OS === "android") {
              try {
                Vibration.vibrate(12);
              } catch {
                // ignore
              }
            }
          } else if (dx < TRIGGER_THRESHOLD) {
            thresholdNotifiedRef.current = false;
          }
          const clamped =
            dx <= TRIGGER_THRESHOLD
              ? dx
              : Math.min(
                  MAX_TRANSLATE,
                  TRIGGER_THRESHOLD + (dx - TRIGGER_THRESHOLD) * 0.35
                );
          translateX.setValue(clamped);
        },
        onPanResponderRelease: (_, gs) => {
          console.log("[swipe-reply] release", {
            dx: Math.round(gs.dx),
            dy: Math.round(gs.dy),
            disabled: disabledRef.current,
          });
          if (
            !disabledRef.current &&
            !triggeredRef.current &&
            gs.dx >= TRIGGER_THRESHOLD
          ) {
            triggeredRef.current = true;
            onReplyRef.current?.(messageRef.current);
          }
          springBack();
        },
        onPanResponderTerminate: () => {
          springBack();
        },
      }),
    [translateX]
  );

  const iconOpacity = translateX.interpolate({
    inputRange: [0, 20, TRIGGER_THRESHOLD],
    outputRange: [0, 0.4, 1],
    extrapolate: "clamp",
  });

  const iconScale = translateX.interpolate({
    inputRange: [0, 24, TRIGGER_THRESHOLD, MAX_TRANSLATE],
    outputRange: [0.6, 0.85, 1, 1.08],
    extrapolate: "clamp",
  });

  return (
    <View style={styles.wrap}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.replyBadge,
          {
            backgroundColor: theme.surfaceAlt,
            opacity: iconOpacity,
            transform: [{ scale: iconScale }],
          },
        ]}
      >
        <Ionicons
          name="arrow-undo"
          size={17}
          color={theme.textSecondary}
        />
      </Animated.View>

      <Animated.View
        {...panResponder.panHandlers}
        style={{ transform: [{ translateX }] }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

export default React.memo(SwipeableMessage);

const styles = StyleSheet.create({
  wrap: {
    position: "relative",
    justifyContent: "center",
  },
  replyBadge: {
    position: "absolute",
    left: 16,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});
