import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme";

const PLACEHOLDERS = [
  { out: false, width: "62%", height: 42 },
  { out: false, width: "44%", height: 34 },
  { out: true, width: "58%", height: 40 },
  { out: false, width: "70%", height: 52 },
  { out: true, width: "48%", height: 36 },
  { out: true, width: "66%", height: 46 },
  { out: false, width: "52%", height: 38 },
  { out: true, width: "40%", height: 34 },
  { out: false, width: "60%", height: 44 },
];

export default function ChatSkeleton() {
  const { theme } = useTheme();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.85,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={styles.container}>
      {PLACEHOLDERS.map((item, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.row,
            item.out ? styles.rowOut : styles.rowIn,
            { opacity: pulse },
          ]}
        >
          <View
            style={[
              styles.bubble,
              {
                width: item.width,
                height: item.height,
                backgroundColor: item.out ? theme.bubbleOut : theme.bubbleIn,
              },
            ]}
          />
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "flex-end",
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 10,
  },
  row: {
    flexDirection: "row",
  },
  rowOut: {
    justifyContent: "flex-end",
  },
  rowIn: {
    justifyContent: "flex-start",
  },
  bubble: {
    borderRadius: 18,
  },
});
