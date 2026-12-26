import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, Platform, StyleSheet, Vibration, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

let RNGH = null;
try {
  RNGH = require("react-native-gesture-handler");
} catch {
  RNGH = null;
}

const USE_RNGH = Boolean(RNGH?.Gesture?.Pan && RNGH?.GestureDetector);
if (typeof __DEV__ !== "undefined" && __DEV__) {
  console.log(USE_RNGH ? "[swipe] engine=rngh" : "[swipe] engine=panresponder");
}

const TRIGGER_THRESHOLD = 48;
const MAX_TRANSLATE = 64;
const EDGE_GUARD_PX = 24;

function clampSwipeDx(rawDx) {
  const dx = Math.max(0, Number(rawDx) || 0);
  if (dx <= TRIGGER_THRESHOLD) return dx;
  return Math.min(
    MAX_TRANSLATE,
    TRIGGER_THRESHOLD + (dx - TRIGGER_THRESHOLD) * 0.35
  );
}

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

  const springBack = useCallback(() => {
    swipingRef.current = false;
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      friction: 7,
      tension: 80,
    }).start();
  }, [translateX]);

  const beginSwipe = useCallback(() => {
    swipingRef.current = true;
    triggeredRef.current = false;
    thresholdNotifiedRef.current = false;
    if (typeof __DEV__ !== "undefined" && __DEV__) {
      console.log("[swipe] begin");
    }
  }, []);

  const updateSwipe = useCallback(
    (rawDx) => {
      if (disabledRef.current) return;
      const dx = Math.max(0, Number(rawDx) || 0);
      if (dx >= TRIGGER_THRESHOLD && !thresholdNotifiedRef.current) {
        thresholdNotifiedRef.current = true;
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log("[swipe] threshold");
        }
        if (Platform.OS === "android") {
          try {
            Vibration.vibrate(10);
          } catch {
            // ignore
          }
        }
      } else if (dx < TRIGGER_THRESHOLD) {
        thresholdNotifiedRef.current = false;
      }
      translateX.setValue(clampSwipeDx(dx));
    },
    [translateX]
  );

  const endSwipe = useCallback(
    (rawDx) => {
      if (
        !disabledRef.current &&
        !triggeredRef.current &&
        Number(rawDx) >= TRIGGER_THRESHOLD
      ) {
        triggeredRef.current = true;
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log("[swipe] reply");
        }
        onReplyRef.current?.(messageRef.current);
      }
      springBack();
    },
    [springBack]
  );

  const rnghGesture = useMemo(() => {
    if (!USE_RNGH) return null;
    return RNGH.Gesture.Pan()
      .runOnJS(true)
      .activeOffsetX(10)
      .failOffsetY([-15, 15])
      .enabled(!disabled)
      .onBegin(() => {
        beginSwipe();
      })
      .onUpdate((e) => {
        updateSwipe(e?.translationX);
      })
      .onEnd((e) => {
        endSwipe(e?.translationX);
      })
      .onFinalize(() => {
        springBack();
      });
  }, [disabled, beginSwipe, updateSwipe, endSwipe, springBack]);

  const panResponder = useMemo(() => {
    if (USE_RNGH) return null;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponderCapture: (_, gs) => {
        if (disabledRef.current) return false;
        if (gs.x0 <= EDGE_GUARD_PX) return false;
        const shouldClaim =
          gs.dx > 10 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.5;
        if (shouldClaim) {
          beginSwipe();
        }
        return shouldClaim;
      },
      onMoveShouldSetPanResponder: (_, gs) => {
        if (disabledRef.current) return false;
        if (gs.x0 <= EDGE_GUARD_PX) return false;
        return gs.dx > 10 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.5;
      },
      onPanResponderGrant: () => {
        beginSwipe();
      },
      onPanResponderTerminationRequest: () => !swipingRef.current,
      onPanResponderMove: (_, gs) => {
        updateSwipe(gs.dx);
      },
      onPanResponderRelease: (_, gs) => {
        endSwipe(gs.dx);
      },
      onPanResponderTerminate: () => {
        springBack();
      },
    });
  }, [beginSwipe, updateSwipe, endSwipe, springBack]);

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

  const rowContent = USE_RNGH ? (
    <RNGH.GestureDetector gesture={rnghGesture}>
      <Animated.View style={{ transform: [{ translateX }] }}>
        {children}
      </Animated.View>
    </RNGH.GestureDetector>
  ) : (
    <Animated.View
      {...(panResponder ? panResponder.panHandlers : {})}
      style={{ transform: [{ translateX }] }}
    >
      {children}
    </Animated.View>
  );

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

      {rowContent}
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
