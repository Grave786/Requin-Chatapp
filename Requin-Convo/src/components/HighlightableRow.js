import React, { memo, useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";

function HighlightableRow({
  isHighlighted = false,
  highlightColor = "rgba(0, 168, 132, 0.22)",
  rowRef,
  style,
  children,
}) {
  const overlayOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isHighlighted) {
      overlayOpacity.setValue(0);
      return undefined;
    }

    overlayOpacity.setValue(0);
    const seq = Animated.sequence([
      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.delay(500),
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 700,
        useNativeDriver: true,
      }),
    ]);
    seq.start();

    return () => {
      seq.stop();
    };
  }, [isHighlighted, overlayOpacity]);

  return (
    <View ref={rowRef} collapsable={false} style={style}>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFillObject,
          {
            backgroundColor: highlightColor,
            opacity: overlayOpacity,
          },
        ]}
      />
      {children}
    </View>
  );
}

export default memo(HighlightableRow);
