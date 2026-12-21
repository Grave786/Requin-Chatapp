import React from "react";
import {
  Image,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { VideoView, useVideoPlayer } from "expo-video";
import { Ionicons } from "@expo/vector-icons";

function VideoPlayerBox({ uri }) {
  const player = useVideoPlayer(uri, (p) => {
    p.play();
  });

  return (
    <VideoView
      player={player}
      style={styles.media}
      nativeControls
      contentFit="contain"
    />
  );
}

export default function MediaViewerScreen({ route, navigation }) {
  const insets = useSafeAreaInsets();
  const { kind = "image", uri = "", title = "" } = route?.params || {};
  const paddingTop = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      <View style={[styles.topBar, { paddingTop }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={10}
          style={styles.closeBtn}
          accessibilityLabel="Close media viewer"
        >
          <Ionicons name="close" size={26} color="#FFFFFF" />
        </Pressable>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <View style={styles.closeBtn} />
      </View>

      <View style={styles.body}>
        {kind === "video" && uri ? (
          <VideoPlayerBox uri={uri} />
        ) : uri ? (
          <Image
            source={{ uri }}
            style={styles.media}
            resizeMode="contain"
          />
        ) : (
          <Text style={styles.missing}>Media unavailable</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000000",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
  },
  body: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  media: {
    width: "100%",
    height: "100%",
  },
  missing: {
    color: "#CCCCCC",
    fontSize: 14,
  },
});
