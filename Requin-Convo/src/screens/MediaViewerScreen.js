import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  PinchGestureHandler,
  State as GestureState,
  TapGestureHandler,
} from "react-native-gesture-handler";
import { Ionicons } from "@expo/vector-icons";
import { useAlert } from "../components/AppAlert";
import ScreenErrorBoundary from "../components/ScreenErrorBoundary";
import { getSignedFileUrl } from "../api/messages";
import { formatChatListTime } from "../utils/format";
import { downloadToCache, openOrShare } from "../utils/fileOpen";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

let ExpoImage = null;
try {
  ExpoImage = require("expo-image")?.Image || null;
} catch {
  ExpoImage = null;
}

function logViewerOpen(kind, ok) {
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    const safeKind =
      kind === "video" ? "video" : kind === "file" ? "file" : "image";
    console.log(`[viewer] open kind=${safeKind} ${ok ? "ok" : "failed"}`);
  }
}

function VideoPlayerBox({ uri, onClose }) {
  const [videoError, setVideoError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const player = useVideoPlayer(uri || null, (p) => {
    try {
      p.play();
    } catch {
      // ignore autoplay failure
    }
  });

  useEffect(() => {
    if (!player) {
      setVideoError(true);
      logViewerOpen("video", false);
      return;
    }
    logViewerOpen("video", true);
    let sub = null;
    try {
      sub = player.addListener?.("statusChange", (payload) => {
        if (payload?.status === "error") {
          setVideoError(true);
          logViewerOpen("video", false);
        }
      });
    } catch {
      // ignore listener errors
    }
    return () => {
      try {
        sub?.remove?.();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [player, retryTick]);

  if (!uri || videoError) {
    return (
      <View style={styles.errorCard}>
        <Ionicons name="alert-circle-outline" size={40} color="#F87171" />
        <Text style={styles.errorTitle}>Could not open this file</Text>
        <View style={styles.errorActions}>
          <Pressable
            onPress={() => {
              setVideoError(false);
              setRetryTick((t) => t + 1);
              try {
                player?.play?.();
              } catch {
                // ignore
              }
            }}
            style={styles.retryBtn}
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeBtnText}>Close</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <VideoView
      key={`${uri}:${retryTick}`}
      player={player}
      style={styles.media}
      nativeControls
      contentFit="contain"
    />
  );
}

const IMAGE_LOAD_TIMEOUT_MS = 20000;

function ZoomableImageSlide({
  uri,
  thumbnailUri,
  onToggleChrome,
  onZoomChange,
  onClose,
  onResign,
}) {
  const [loading, setLoading] = useState(Boolean(uri));
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const resignedOnceRef = useRef(false);

  useEffect(() => {
    if (!uri || !loading || loadError) return undefined;
    const timer = setTimeout(() => {
      console.warn("[media] status=timeout error=image load timed out (20s)");
      setLoading(false);
      setLoadError(true);
      logViewerOpen("image", false);
    }, IMAGE_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [uri, loading, loadError, retryTick]);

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

  if (!uri || loadError) {
    return (
      <View style={styles.slide}>
        <View style={styles.errorCard}>
          <Ionicons name="alert-circle-outline" size={40} color="#F87171" />
          <Text style={styles.errorTitle}>Could not open this file</Text>
          <View style={styles.errorActions}>
            {uri ? (
              <Pressable
                onPress={() => {
                  setLoadError(false);
                  setLoading(true);
                  setRetryTick((t) => t + 1);
                }}
                style={styles.retryBtn}
              >
                <Text style={styles.retryBtnText}>Retry</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>Close</Text>
            </Pressable>
          </View>
        </View>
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
                    onLoad={() => {
                      setLoading(false);
                      logViewerOpen("image", true);
                    }}
                    onLoadEnd={() => setLoading(false)}
                    onError={async (err) => {
                      const errMsg = String(
                        err?.error || err?.nativeEvent?.error || "load failed"
                      ).slice(0, 80);
                      console.warn(`[media] status=error error=${errMsg}`);
                      if (!resignedOnceRef.current && onResign) {
                        resignedOnceRef.current = true;
                        const fresh = await onResign().catch(() => "");
                        if (fresh) {
                          setRetryTick((t) => t + 1);
                          return;
                        }
                      }
                      setLoading(false);
                      setLoadError(true);
                      logViewerOpen("image", false);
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
                    onLoad={() => {
                      setLoading(false);
                      logViewerOpen("image", true);
                    }}
                    onLoadEnd={() => setLoading(false)}
                    onError={async (err) => {
                      const errMsg = String(
                        err?.nativeEvent?.error || "load failed"
                      ).slice(0, 80);
                      console.warn(`[media] status=error error=${errMsg}`);
                      if (!resignedOnceRef.current && onResign) {
                        resignedOnceRef.current = true;
                        const fresh = await onResign().catch(() => "");
                        if (fresh) {
                          setRetryTick((t) => t + 1);
                          return;
                        }
                      }
                      setLoading(false);
                      setLoadError(true);
                      logViewerOpen("image", false);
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

function MediaViewerContent({ route, navigation }) {
  const insets = useSafeAreaInsets();
  const { showAlert } = useAlert();
  const {
    kind = "image",
    uri = "",
    thumbnailUri = "",
    title = "",
    senderName = "",
    createdAt = "",
    messageId = "",
    items: paramItems,
    initialIndex = 0,
  } = route?.params || {};

  const slides = useMemo(() => {
    if (Array.isArray(paramItems) && paramItems.length > 0) {
      return paramItems;
    }
    return [
      {
        id: messageId || "single",
        kind,
        uri,
        thumbnailUri,
        title,
        senderName,
        createdAt,
      },
    ];
  }, [paramItems, messageId, kind, uri, thumbnailUri, title, senderName, createdAt]);

  const safeInitial = Math.max(
    0,
    Math.min(slides.length - 1, Number(initialIndex) || 0)
  );
  const [activeIndex, setActiveIndex] = useState(safeInitial);
  const [isZoomed, setIsZoomed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [signedCache, setSignedCache] = useState({});

  const currentSlide = slides[activeIndex] || slides[0] || {};
  const activeUri = signedCache[currentSlide.id] || currentSlide.uri || "";
  const topOffset = Math.max(insets.top, StatusBar.currentHeight || 0) + 10;

  const handleClose = useCallback(() => {
    try {
      navigation?.goBack?.();
    } catch {
      // ignore navigation errors
    }
  }, [navigation]);

  const ensureSignedForIndex = useCallback(
    async (idx, force = false) => {
      const target = slides[idx];
      if (!target?.id || target.id === "single") return "";
      if (!force && signedCache[target.id]) return signedCache[target.id];
      try {
        const signed = await getSignedFileUrl(target.id, "inline");
        if (signed) {
          setSignedCache((prev) => ({ ...prev, [target.id]: signed }));
          return signed;
        }
      } catch (err) {
        const status = err?.response?.status ?? "none";
        console.warn(`[media] resign status=${status} error=sign failed`);
      }
      return "";
    },
    [slides, signedCache]
  );

  useEffect(() => {
    const initialSlide = slides[safeInitial];
    if (initialSlide?.id && initialSlide.id !== "single" && !initialSlide.uri) {
      ensureSignedForIndex(safeInitial);
    }
  }, [safeInitial, slides, ensureSignedForIndex]);

  const handleShare = async () => {
    if (!activeUri || sharing) return;
    setSharing(true);
    try {
      const fallbackName =
        currentSlide.kind === "video" ? "video.mp4" : "image.jpg";
      const dl = await downloadToCache(
        activeUri,
        currentSlide.title || fallbackName
      );
      if (!dl.ok || !dl.uri) {
        showAlert({
          type: "danger",
          title: "Could not open this file",
          message: dl.error || "Download failed.",
        });
        return;
      }

      const shared = await openOrShare(dl.uri);
      if (!shared.ok) {
        showAlert({
          type: "info",
          title: "Saved",
          message: shared.error || "Saved to app cache.",
        });
      }
    } catch {
      showAlert({
        type: "danger",
        title: "Could not open this file",
        message: "Unable to share this file right now.",
      });
    } finally {
      setSharing(false);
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
        renderItem={({ item, index }) => {
          const itemUri = signedCache[item.id] || item.uri || "";
          if (item.kind === "video") {
            return (
              <View style={styles.slide}>
                <VideoPlayerBox uri={itemUri} onClose={handleClose} />
              </View>
            );
          }
          return (
            <ZoomableImageSlide
              uri={itemUri}
              thumbnailUri={item.thumbnailUri || item.uri || ""}
              onToggleChrome={() => setChromeVisible((v) => !v)}
              onZoomChange={setIsZoomed}
              onClose={handleClose}
              onResign={
                item.id && item.id !== "single"
                  ? () => ensureSignedForIndex(index, true)
                  : undefined
              }
            />
          );
        }}
      />

      {chromeVisible ? (
        <View
          style={[
            styles.floatingBar,
            { top: topOffset, paddingLeft: insets.left, paddingRight: insets.right },
          ]}
          pointerEvents="box-none"
        >
          <View style={styles.headerLeft}>
            <Pressable
              onPress={handleClose}
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityLabel="Close media viewer"
            >
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </Pressable>
            {currentSlide.senderName || dateLabel ? (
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
              onPress={handleShare}
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityLabel="Share media"
            >
              {sharing ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="share-outline" size={22} color="#FFFFFF" />
              )}
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export default function MediaViewerScreen(props) {
  const [retryKey, setRetryKey] = useState(0);
  const handleClose = useCallback(() => {
    try {
      props.navigation?.goBack?.();
    } catch {
      // ignore
    }
  }, [props.navigation]);

  return (
    <ScreenErrorBoundary
      title="Could not open this file"
      onClose={handleClose}
      onRetry={() => setRetryKey((k) => k + 1)}
      onError={() => logViewerOpen(props.route?.params?.kind || "image", false)}
    >
      <MediaViewerContent key={retryKey} {...props} />
    </ScreenErrorBoundary>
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
  errorCard: {
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 28,
  },
  errorTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
  },
  errorActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 4,
  },
  retryBtn: {
    backgroundColor: "#2563EB",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  closeBtn: {
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  closeBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
