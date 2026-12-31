import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Image,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  PinchGestureHandler,
  State as GestureState,
  TapGestureHandler,
} from "react-native-gesture-handler";
import { Ionicons } from "@expo/vector-icons";
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import { getSignedFileUrl } from "../api/messages";
import { sanitizeFileName } from "../api/upload";
import { formatChatListTime } from "../utils/format";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

let ExpoImage = null;
try {
  ExpoImage = require("expo-image")?.Image || null;
} catch {
  ExpoImage = null;
}

function safeLogUrl(url) {
  return String(url || "").split("?")[0].slice(0, 160);
}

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

function ZoomableImageSlide({ uri, thumbnailUri, onToggleChrome, onZoomChange }) {
  const [loading, setLoading] = useState(Boolean(uri));
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const baseScale = useRef(new Animated.Value(1)).current;
  const pinchScale = useRef(new Animated.Value(1)).current;
  const scale = useRef(Animated.multiply(baseScale, pinchScale)).current;
  const currentScaleRef = useRef(1);
  const pinchRef = useRef(null);
  const doubleTapRef = useRef(null);

  const onPinchEvent = Animated.event(
    [{ nativeEvent: { scale: pinchScale } }],
    { useNativeDriver: true }
  );

  const onPinchStateChange = (event) => {
    if (event.nativeEvent.oldState === GestureState.ACTIVE) {
      let next = currentScaleRef.current * event.nativeEvent.scale;
      next = Math.max(1, Math.min(3.5, next));
      currentScaleRef.current = next;
      baseScale.setValue(next);
      pinchScale.setValue(1);
      onZoomChange?.(next > 1.05);
    }
  };

  const onDoubleTap = (event) => {
    if (event.nativeEvent.state === GestureState.ACTIVE) {
      const next = currentScaleRef.current > 1.05 ? 1 : 2.2;
      currentScaleRef.current = next;
      Animated.spring(baseScale, {
        toValue: next,
        useNativeDriver: true,
      }).start();
      onZoomChange?.(next > 1.05);
    }
  };

  if (!uri) {
    return (
      <View style={styles.slide}>
        <Text style={styles.missing}>Media unavailable</Text>
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={styles.slide}>
        <Pressable
          onPress={() => {
            setLoadError(false);
            setLoading(true);
            setRetryTick((t) => t + 1);
          }}
          style={styles.errorBox}
        >
          <Ionicons name="refresh-circle-outline" size={40} color="#CCCCCC" />
          <Text style={styles.missing}>Failed to load image · Tap to retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.slide}>
      {loading && thumbnailUri && thumbnailUri !== uri ? (
        ExpoImage ? (
          <ExpoImage
            source={{ uri: thumbnailUri }}
            style={[styles.media, StyleSheet.absoluteFillObject]}
            contentFit="contain"
            cachePolicy="memory-disk"
          />
        ) : (
          <Image
            source={{ uri: thumbnailUri }}
            style={[styles.media, StyleSheet.absoluteFillObject]}
            resizeMode="contain"
          />
        )
      ) : null}

      <TapGestureHandler
        ref={doubleTapRef}
        numberOfTaps={2}
        onHandlerStateChange={onDoubleTap}
      >
        <Animated.View style={styles.slide}>
          <PinchGestureHandler
            ref={pinchRef}
            simultaneousHandlers={doubleTapRef}
            onGestureEvent={onPinchEvent}
            onHandlerStateChange={onPinchStateChange}
          >
            <Animated.View style={[styles.slide, { transform: [{ scale }] }]}>
              <Pressable style={styles.slide} onPress={onToggleChrome}>
                {ExpoImage ? (
                  <ExpoImage
                    key={`${uri}:${retryTick}`}
                    source={{ uri }}
                    style={styles.media}
                    contentFit="contain"
                    cachePolicy="memory-disk"
                    onLoadStart={() => {
                      setLoadError(false);
                      setLoading(true);
                    }}
                    onLoad={() => setLoading(false)}
                    onLoadEnd={() => setLoading(false)}
                    onError={(err) => {
                      const errMsg = err?.error || err?.nativeEvent?.error || "load failed";
                      console.warn("[media] viewer error:", safeLogUrl(uri), errMsg);
                      setLoading(false);
                      setLoadError(true);
                    }}
                  />
                ) : (
                  <Image
                    key={`${uri}:${retryTick}`}
                    source={{ uri }}
                    style={styles.media}
                    resizeMode="contain"
                    fadeDuration={120}
                    onLoadStart={() => {
                      setLoadError(false);
                      setLoading(true);
                    }}
                    onLoad={() => setLoading(false)}
                    onLoadEnd={() => setLoading(false)}
                    onError={(err) => {
                      const errMsg = err?.nativeEvent?.error || "load failed";
                      console.warn("[media] viewer error:", safeLogUrl(uri), errMsg);
                      setLoading(false);
                      setLoadError(true);
                    }}
                  />
                )}
              </Pressable>
            </Animated.View>
          </PinchGestureHandler>
        </Animated.View>
      </TapGestureHandler>

      {loading ? (
        <View style={styles.loaderOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : null}
    </View>
  );
}

export default function MediaViewerScreen({ route, navigation }) {
  const insets = useSafeAreaInsets();
  const { showAlert } = useAlert();
  const {
    kind = "image",
    uri = "",
    thumbnailUri = "",
    title = "",
    senderName = "",
    createdAt = "",
    items: paramItems,
    initialIndex = 0,
  } = route?.params || {};

  const slides = useMemo(() => {
    if (Array.isArray(paramItems) && paramItems.length > 0) {
      return paramItems;
    }
    return [{ id: "single", kind, uri, thumbnailUri, title, senderName, createdAt }];
  }, [paramItems, kind, uri, thumbnailUri, title, senderName, createdAt]);

  const safeInitial = Math.max(0, Math.min(slides.length - 1, Number(initialIndex) || 0));
  const [activeIndex, setActiveIndex] = useState(safeInitial);
  const [isZoomed, setIsZoomed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [signedCache, setSignedCache] = useState({});

  const currentSlide = slides[activeIndex] || slides[0] || {};
  const activeUri = signedCache[currentSlide.id] || currentSlide.uri || "";
  const topOffset = Math.max(insets.top, StatusBar.currentHeight || 0) + 10;

  const ensureSignedForIndex = useCallback(
    async (idx) => {
      const target = slides[idx];
      if (!target?.id || target.id === "single" || signedCache[target.id]) return;
      try {
        const signed = await getSignedFileUrl(target.id, "inline");
        if (signed) {
          setSignedCache((prev) => ({ ...prev, [target.id]: signed }));
        }
      } catch {
        // fallback to existing uri
      }
    },
    [slides, signedCache]
  );

  const handleDownload = async () => {
    if (!activeUri || downloading) return;
    setDownloading(true);
    try {
      const safeName = sanitizeFileName(
        currentSlide.title || (currentSlide.kind === "video" ? "video.mp4" : "image.jpg")
      );
      const localPath = `${FileSystem.cacheDirectory}${Date.now()}-${safeName}`;
      const result = await FileSystem.downloadAsync(activeUri, localPath);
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

  const dateLabel = currentSlide.createdAt
    ? formatChatListTime(currentSlide.createdAt)
    : "";

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <FlatList
        data={slides}
        keyExtractor={(item, idx) => String(item.id || idx)}
        horizontal
        pagingEnabled
        scrollEnabled={!isZoomed}
        initialScrollIndex={safeInitial}
        getItemLayout={(_, index) => ({
          length: SCREEN_W,
          offset: SCREEN_W * index,
          index,
        })}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const nextIdx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
          if (nextIdx >= 0 && nextIdx < slides.length) {
            setActiveIndex(nextIdx);
            setIsZoomed(false);
            ensureSignedForIndex(nextIdx);
          }
        }}
        renderItem={({ item }) => {
          const itemUri = signedCache[item.id] || item.uri || "";
          if (item.kind === "video" && itemUri) {
            return (
              <View style={styles.slide}>
                <VideoPlayerBox uri={itemUri} />
              </View>
            );
          }
          return (
            <ZoomableImageSlide
              uri={itemUri}
              thumbnailUri={item.thumbnailUri || item.uri || ""}
              onToggleChrome={() => setChromeVisible((v) => !v)}
              onZoomChange={setIsZoomed}
            />
          );
        }}
      />

      {chromeVisible ? (
        <View style={[styles.floatingBar, { top: topOffset }]} pointerEvents="box-none">
          <View style={styles.headerLeft}>
            <Pressable
              onPress={() => navigation.goBack()}
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityLabel="Close media viewer"
            >
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </Pressable>
            {(currentSlide.senderName || dateLabel) ? (
              <View style={styles.headerMeta}>
                {currentSlide.senderName ? (
                  <Text style={styles.headerName} numberOfLines={1}>
                    {currentSlide.senderName}
                  </Text>
                ) : null}
                {dateLabel ? (
                  <Text style={styles.headerDate} numberOfLines={1}>
                    {dateLabel}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {activeUri ? (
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
  slide: {
    width: SCREEN_W,
    height: SCREEN_H,
    alignItems: "center",
    justifyContent: "center",
  },
  media: {
    width: SCREEN_W,
    height: SCREEN_H,
  },
  floatingBar: {
    position: "absolute",
    left: 14,
    right: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
    marginRight: 10,
  },
  headerMeta: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  headerName: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "600",
  },
  headerDate: {
    color: "#D1D5DB",
    fontSize: 11.5,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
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
    padding: 20,
  },
  missing: {
    color: "#CCCCCC",
    fontSize: 15,
  },
});
