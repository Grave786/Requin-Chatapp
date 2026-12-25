import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { VideoView, useVideoPlayer } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import { sanitizeFileName } from "../api/upload";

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
  const { showAlert } = useAlert();
  const { kind = "image", uri = "", title = "" } = route?.params || {};
  const [loading, setLoading] = useState(kind === "image" && Boolean(uri));
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);

  const topOffset = Math.max(insets.top, StatusBar.currentHeight || 0) + 10;

  const handleDownload = async () => {
    if (!uri || downloading) return;
    setDownloading(true);
    try {
      const safeName = sanitizeFileName(
        title || (kind === "video" ? "video.mp4" : "image.jpg")
      );
      const localPath = `${FileSystem.cacheDirectory}${Date.now()}-${safeName}`;
      const result = await FileSystem.downloadAsync(uri, localPath);
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(result.uri);
      } else {
        showAlert({
          type: "info",
          title: "Saved",
          message: `${safeName} saved to app cache.`,
        });
      }
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Download failed",
        message: getFriendlyError(err),
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <View style={styles.body}>
        {kind === "video" && uri ? (
          <VideoPlayerBox uri={uri} />
        ) : uri && !loadError ? (
          <ScrollView
            style={styles.zoomScroll}
            contentContainerStyle={styles.zoomContent}
            maximumZoomScale={3}
            minimumZoomScale={1}
            centerContent
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              style={styles.mediaTap}
              onPress={() => setChromeVisible((v) => !v)}
            >
              <Image
                key={`${uri}:${retryTick}`}
                source={{ uri, cache: "force-cache" }}
                style={styles.media}
                resizeMode="contain"
                fadeDuration={120}
                onLoadStart={() => {
                  setLoadError(false);
                  setLoading(true);
                }}
                onLoad={() => setLoading(false)}
                onError={() => {
                  setLoading(false);
                  setLoadError(true);
                }}
              />
            </Pressable>
          </ScrollView>
        ) : loadError ? (
          <Pressable
            onPress={() => {
              setLoadError(false);
              setLoading(true);
              setRetryTick((t) => t + 1);
            }}
            style={styles.errorBox}
          >
            <Ionicons name="refresh-circle-outline" size={38} color="#CCCCCC" />
            <Text style={styles.missing}>Failed to load image · Tap to retry</Text>
          </Pressable>
        ) : (
          <Text style={styles.missing}>Media unavailable</Text>
        )}

        {loading && !loadError ? (
          <View style={styles.loaderOverlay} pointerEvents="none">
            <ActivityIndicator size="large" color="#FFFFFF" />
          </View>
        ) : null}
      </View>

      {chromeVisible ? (
        <View style={[styles.floatingBar, { top: topOffset }]} pointerEvents="box-none">
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={10}
            style={styles.iconBtn}
            accessibilityLabel="Close media viewer"
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>

          {uri ? (
            <Pressable
              onPress={handleDownload}
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityLabel="Save or share media"
            >
              {downloading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="download-outline" size={22} color="#FFFFFF" />
              )}
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000000",
  },
  floatingBar: {
    position: "absolute",
    left: 14,
    right: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomScroll: {
    width: "100%",
    height: "100%",
  },
  zoomContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  mediaTap: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  media: {
    width: "100%",
    height: "100%",
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  errorBox: {
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  missing: {
    color: "#CCCCCC",
    fontSize: 14,
  },
});
