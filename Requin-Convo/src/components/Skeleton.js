import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme";

function usePulseOpacity() {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return opacity;
}

export function SkeletonBlock({
  width = "100%",
  height = 14,
  borderRadius = 8,
  style,
}) {
  const { theme } = useTheme();
  const opacity = usePulseOpacity();

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
          borderWidth: StyleSheet.hairlineWidth,
          opacity,
        },
        style,
      ]}
    />
  );
}

export function SkeletonListRow() {
  const { theme } = useTheme();
  const opacity = usePulseOpacity();

  return (
    <Animated.View style={[styles.row, { opacity }]}>
      <View
        style={[
          styles.avatar,
          { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
        ]}
      />
      <View style={styles.body}>
        <View
          style={[
            styles.lineLg,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        />
        <View
          style={[
            styles.lineSm,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        />
      </View>
      <View
        style={[
          styles.rightChip,
          { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
        ]}
      />
    </Animated.View>
  );
}

export function SkeletonList({ count = 8 }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, idx) => (
        <SkeletonListRow key={idx} />
      ))}
    </View>
  );
}

export function SkeletonMessageList({ count = 7 }) {
  const { theme } = useTheme();
  const opacity = usePulseOpacity();

  return (
    <View style={styles.msgList}>
      {Array.from({ length: count }).map((_, idx) => (
        <Animated.View key={idx} style={[styles.msgRow, { opacity }]}>
          <View
            style={[
              styles.msgAvatar,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          />
          <View
            style={[
              styles.msgBubble,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <View style={[styles.msgLineShort, { backgroundColor: theme.border }]} />
            <View
              style={[
                styles.msgLineLong,
                {
                  width: idx % 2 === 0 ? "85%" : "65%",
                  backgroundColor: theme.border,
                },
              ]}
            />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

export function SkeletonMediaGrid({ count = 6, tileSize = 100 }) {
  return (
    <View style={styles.grid}>
      {Array.from({ length: count }).map((_, idx) => (
        <SkeletonBlock
          key={idx}
          width={tileSize}
          height={tileSize}
          borderRadius={8}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingVertical: 6,
  },
  row: {
    height: 72,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
  },
  body: {
    flex: 1,
    gap: 8,
  },
  lineLg: {
    height: 13,
    width: "62%",
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  lineSm: {
    height: 11,
    width: "44%",
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rightChip: {
    width: 46,
    height: 18,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
  },
  msgList: {
    padding: 12,
    gap: 12,
  },
  msgRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  msgAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  msgBubble: {
    flex: 1,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 8,
  },
  msgLineShort: {
    height: 10,
    width: "35%",
    borderRadius: 5,
  },
  msgLineLong: {
    height: 12,
    borderRadius: 6,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
});
