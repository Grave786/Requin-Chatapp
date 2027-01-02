import React, { memo, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useAlert } from "./AppAlert";
import ScreenErrorBoundary from "./ScreenErrorBoundary";
import { getFriendlyError } from "../api/client";
import { getSignedFileUrl } from "../api/messages";
import { downloadToCache, openOrShare } from "../utils/fileOpen";
import { toId } from "../utils/format";

const SCREEN_WIDTH = Dimensions.get("window").width;
const MEDIA_WIDTH = Math.min(270, Math.round(SCREEN_WIDTH * 0.7));
const MIN_MEDIA_HEIGHT = Math.round(MEDIA_WIDTH * 0.75);
const MAX_MEDIA_HEIGHT = Math.round(MEDIA_WIDTH * 1.5);

function UploadProgressRing({ progress = 0, onCancel }) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(progress) || 0)));
  const isFinalizing = pct >= 100;
  const rightAngle = Math.min(pct, 50) * 3.6 - 180;
  const leftAngle = Math.max(0, pct - 50) * 3.6 - 180;

  return (
    <View style={styles.progressWrap}>
      <Pressable
        onPress={onCancel}
        hitSlop={10}
        style={styles.progressRingBox}
        accessibilityLabel="Cancel upload"
      >
        {isFinalizing ? (
          <ActivityIndicator size="large" color="#FFFFFF" />
        ) : (
          <>
            <View style={styles.ringTrack} />
            <View style={[styles.ringHalfClip, styles.ringHalfRight]}>
              <View
                style={[
                  styles.ringHalfCircle,
                  styles.ringHalfCircleRight,
                  { transform: [{ rotate: `${rightAngle}deg` }] },
                ]}
              />
            </View>
            {pct > 50 ? (
              <View style={[styles.ringHalfClip, styles.ringHalfLeft]}>
                <View
                  style={[
                    styles.ringHalfCircle,
                    styles.ringHalfCircleLeft,
                    { transform: [{ rotate: `${leftAngle}deg` }] },
                  ]}
                />
              </View>
            ) : null}
          </>
        )}
        <View style={styles.ringCenterBtn}>
          <Ionicons name="close" size={20} color="#FFFFFF" />
        </View>
      </Pressable>
      <Text style={styles.progressLabel}>
        {isFinalizing ? "Finishing..." : `${pct}%`}
      </Text>
    </View>
  );
}

function clampMediaHeight(aspectRatio) {
  const ratio = Number(aspectRatio);
  if (!Number.isFinite(ratio) || ratio <= 0) {
    return Math.round(MEDIA_WIDTH * 0.75);
  }
  const rawH = Math.round(MEDIA_WIDTH / ratio);
  return Math.max(MIN_MEDIA_HEIGHT, Math.min(MAX_MEDIA_HEIGHT, rawH));
}

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getFileKind(message) {
  const url = String(message?.localUri || message?.message || "").trim();
  const mime = String(
    message?.messageDetails?.mimeType ||
      message?.messageDetails?.files?.type ||
      ""
  ).toLowerCase();
  const explicitKind = message?.messageDetails?.kind;
  if (explicitKind === "image" || mime.startsWith("image/")) return "image";
  if (explicitKind === "video" || mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";

  const path = url.split("?")[0].split("#")[0].toLowerCase();
  if (/\.(jpe?g|png|webp|gif)$/i.test(path)) return "image";
  if (/\.(mp4|mov)$/i.test(path)) return "video";
  if (/\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(path)) return "audio";
  return "document";
}

function getDocIcon(kind, fileName = "") {
  if (kind === "audio") return "musical-notes-outline";
  if (String(fileName).toLowerCase().endsWith(".pdf")) {
    return "document-text-outline";
  }
  return "document-outline";
}

function FileMessage({
  message,
  isSelf = false,
  selectionMode = false,
  onPressSelect,
  onLongPress,
  onCancelUpload,
  onRetry,
  onOpenMedia,
}) {
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const [downloading, setDownloading] = useState(false);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [imgRetryTick, setImgRetryTick] = useState(0);
  const [resignedUri, setResignedUri] = useState("");
  const resignAttemptedRef = React.useRef(false);
  const initialWidth = Number(message?.messageDetails?.width || 0);
  const initialHeight = Number(message?.messageDetails?.height || 0);
  const [aspectRatio, setAspectRatio] = useState(
    initialWidth > 0 && initialHeight > 0 ? initialWidth / initialHeight : 4 / 3
  );
  const mediaHeight = clampMediaHeight(aspectRatio);

  const uri = String(message?.localUri || message?.message || "").trim();
  const thumbUri = String(
    message?.thumbnailUri ||
      message?.messageDetails?.thumbnailUrl ||
      message?.messageDetails?.thumbUrl ||
      uri
  ).trim();
  const kind = getFileKind(message);
  const fileName =
    message?.messageDetails?.fileName ||
    message?.messageDetails?.files?.name ||
    (kind === "image"
      ? "Photo"
      : kind === "video"
      ? "Video"
      : kind === "audio"
      ? "Voice message"
      : "Document");
  const fileSize = Number(
    message?.messageDetails?.fileSize ||
      message?.messageDetails?.files?.size ||
      0
  );
  const durationSec = Number(message?.messageDetails?.durationSec || 0);
  const isUploading = message?.status === "uploading";
  const isFailed = message?.status === "failed";
  const progress = Math.max(0, Math.min(100, Number(message?.uploadProgress || 0)));

  const handleOpenDocument = async () => {
    if (selectionMode) {
      onPressSelect?.(message);
      return;
    }
    if (isUploading || downloading) return;
    if (isFailed) {
      onRetry?.(message);
      return;
    }

    setDownloading(true);
    try {
      const msgId = toId(message?.id || message?.Id || message?._id);
      let signedUrl = "";
      if (msgId && !msgId.startsWith("temp-")) {
        signedUrl = await getSignedFileUrl(msgId, "attachment");
      }
      const targetUrl = signedUrl || uri;
      if (!targetUrl) throw new Error("Download link unavailable");

      const dl = await downloadToCache(targetUrl, fileName);
      if (!dl.ok || !dl.uri) {
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log("[viewer] open kind=file failed");
        }
        throw new Error(dl.error || "Could not open this file");
      }

      const shared = await openOrShare(
        dl.uri,
        message?.messageDetails?.mimeType || message?.messageDetails?.files?.type
      );
      if (typeof __DEV__ !== "undefined" && __DEV__) {
        console.log(`[viewer] open kind=file ${shared.ok ? "ok" : "failed"}`);
      }
      if (!shared.ok) {
        showAlert({
          type: "info",
          title: "Downloaded",
          message: shared.error || "Saved to app cache.",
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

  const handleMediaPress = () => {
    if (selectionMode) {
      onPressSelect?.(message);
      return;
    }
    if (isUploading) return;
    if (isFailed) {
      onRetry?.(message);
      return;
    }
    onOpenMedia?.({ kind, uri, title: fileName });
  };

  const renderUploadOverlay = () => {
    if (!isUploading && !isFailed) return null;
    return (
      <View style={[styles.uploadOverlay, { backgroundColor: "rgba(0,0,0,0.32)" }]}>
        {isUploading ? (
          <UploadProgressRing
            progress={progress}
            onCancel={() => onCancelUpload?.(message)}
          />
        ) : (
          <View style={styles.failedActions}>
            <Pressable onPress={() => onRetry?.(message)} style={styles.retryPill}>
              <Ionicons name="refresh" size={16} color="#FFFFFF" />
              <Text style={styles.retryPillText}>Retry</Text>
            </Pressable>
            {onCancelUpload ? (
              <Pressable
                onPress={() => onCancelUpload?.(message)}
                style={styles.removePill}
              >
                <Ionicons name="trash-outline" size={15} color="#FFFFFF" />
                <Text style={styles.retryPillText}>Remove</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </View>
    );
  };

  const caption = String(message?.messageDetails?.caption || "").trim();
  const captionColor = isSelf ? theme.bubbleOutText : theme.bubbleInText;

  if (kind === "image") {
    const localFirst = String(message?.localUri || "").trim();
    const displayUri =
      resignedUri ||
      (isUploading || isFailed ? localFirst || thumbUri || uri : thumbUri || uri || localFirst);
    const handleImagePress = async () => {
      if (selectionMode) {
        onPressSelect?.(message);
        return;
      }
      if (imgError) {
        setImgError(false);
        setImgLoading(true);
        const msgId = toId(message?.id || message?.Id || message?._id);
        if (msgId && !msgId.startsWith("temp-")) {
          const fresh = await getSignedFileUrl(msgId, "inline").catch(() => "");
          if (fresh) setResignedUri(fresh);
        }
        setImgRetryTick((t) => t + 1);
        return;
      }
      handleMediaPress();
    };

    return (
      <View style={styles.mediaOuter}>
        <Pressable
          onPress={handleImagePress}
          onLongPress={() => onLongPress?.(message)}
          delayLongPress={300}
          style={styles.mediaWrap}
        >
          {displayUri && !imgError ? (
            <Image
              key={`${displayUri}:${imgRetryTick}`}
              source={{ uri: displayUri, cache: "force-cache" }}
              style={[
                styles.imageThumb,
                {
                  width: MEDIA_WIDTH,
                  height: mediaHeight,
                  backgroundColor: theme.surfaceAlt,
                },
              ]}
              resizeMode="cover"
              fadeDuration={120}
              onLoadStart={() => {
                setImgError(false);
                if (!localFirst) setImgLoading(true);
              }}
              onLoad={(e) => {
                setImgLoading(false);
                const w = Number(e?.nativeEvent?.source?.width || 0);
                const h = Number(e?.nativeEvent?.source?.height || 0);
                if (w > 0 && h > 0) {
                  setAspectRatio(w / h);
                }
              }}
              onError={async (e) => {
                const errMsg = String(e?.nativeEvent?.error || "load failed").slice(0, 80);
                console.warn(`[media] status=error error=${errMsg}`);
                const msgId = toId(message?.id || message?.Id || message?._id);
                if (!resignAttemptedRef.current && msgId && !msgId.startsWith("temp-")) {
                  resignAttemptedRef.current = true;
                  const fresh = await getSignedFileUrl(msgId, "inline").catch(() => "");
                  if (fresh) {
                    setResignedUri(fresh);
                    setImgRetryTick((t) => t + 1);
                    return;
                  }
                }
                setImgLoading(false);
                setImgError(true);
              }}
            />
          ) : (
            <View
              style={[
                styles.imageThumb,
                styles.imageFallback,
                {
                  width: MEDIA_WIDTH,
                  height: mediaHeight,
                  backgroundColor: theme.surfaceAlt,
                },
              ]}
            >
              <Ionicons
                name={imgError ? "refresh-circle-outline" : "image-outline"}
                size={28}
                color={theme.textSecondary}
              />
              <Text style={[styles.imageFallbackText, { color: theme.textSecondary }]}>
                {imgError ? "Tap to retry" : "Image unavailable"}
              </Text>
            </View>
          )}
          {imgLoading && !isUploading && !isFailed && !imgError ? (
            <View
              style={[
                styles.imageLoadingOverlay,
                { backgroundColor: theme.surfaceAlt },
              ]}
              pointerEvents="none"
            >
              <ActivityIndicator size="small" color={theme.textSecondary} />
            </View>
          ) : null}
          {renderUploadOverlay()}
        </Pressable>
        {caption ? (
          <Text style={[styles.mediaCaption, { color: captionColor }]}>
            {caption}
          </Text>
        ) : null}
      </View>
    );
  }

  if (kind === "video") {
    const videoThumb =
      String(message?.thumbnailUri || message?.messageDetails?.thumbnailUrl || "").trim();
    return (
      <View style={styles.mediaOuter}>
        <Pressable
          onPress={handleMediaPress}
          onLongPress={() => onLongPress?.(message)}
          delayLongPress={300}
          style={[
            styles.videoBox,
            {
              width: MEDIA_WIDTH,
              height: mediaHeight,
              backgroundColor: theme.surfaceAlt,
              borderColor: theme.border,
            },
          ]}
        >
          {videoThumb ? (
            <Image
              source={{ uri: videoThumb, cache: "force-cache" }}
              style={StyleSheet.absoluteFillObject}
              resizeMode="cover"
            />
          ) : null}
          <View style={styles.playCircle}>
            <Ionicons name="play" size={24} color="#FFFFFF" style={{ marginLeft: 2 }} />
          </View>
          {durationSec > 0 ? (
            <View style={styles.durationBadge}>
              <Text style={styles.durationText}>
                {Math.floor(durationSec / 60)}:
                {String(durationSec % 60).padStart(2, "0")}
              </Text>
            </View>
          ) : null}
          {renderUploadOverlay()}
        </Pressable>
        {caption ? (
          <Text style={[styles.mediaCaption, { color: captionColor }]}>
            {caption}
          </Text>
        ) : null}
      </View>
    );
  }

  const sizeText = formatBytes(fileSize);

  return (
    <Pressable
      onPress={handleOpenDocument}
      onLongPress={() => onLongPress?.(message)}
      delayLongPress={300}
      style={[
        styles.docCard,
        {
          backgroundColor: isSelf ? theme.surfaceAlt : theme.surfaceAlt,
          borderColor: theme.border,
        },
      ]}
    >
      <View style={[styles.docIconBox, { backgroundColor: theme.accentSoft }]}>
        {isUploading ? (
          <Pressable
            onPress={() => onCancelUpload?.(message)}
            hitSlop={8}
            style={styles.docCancelWrap}
          >
            <ActivityIndicator size="small" color={theme.primary} />
            <Ionicons name="close" size={11} color={theme.primary} />
          </Pressable>
        ) : (
          <Ionicons
            name={getDocIcon(kind, fileName)}
            size={20}
            color={theme.primary}
          />
        )}
      </View>

      <View style={styles.docInfo}>
        <Text numberOfLines={1} style={[styles.docName, { color: theme.text }]}>
          {fileName}
        </Text>
        <Text numberOfLines={1} style={[styles.docMeta, { color: theme.textSecondary }]}>
          {isUploading
            ? `Uploading ${progress}%`
            : isFailed
            ? "Upload failed · Tap to retry"
            : sizeText || "Tap to open"}
        </Text>
      </View>

      {!isUploading && !isFailed ? (
        downloading ? (
          <ActivityIndicator size="small" color={theme.primary} />
        ) : (
          <Ionicons
            name="download-outline"
            size={18}
            color={theme.textSecondary}
          />
        )
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  mediaOuter: {
    width: MEDIA_WIDTH,
  },
  mediaWrap: {
    position: "relative",
    width: MEDIA_WIDTH,
    borderRadius: 15,
    overflow: "hidden",
  },
  imageThumb: {
    width: MEDIA_WIDTH,
    height: MIN_MEDIA_HEIGHT,
    borderRadius: 15,
  },
  mediaCaption: {
    fontSize: 14.5,
    lineHeight: 20,
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 2,
  },
  progressWrap: {
    alignItems: "center",
    gap: 6,
  },
  progressRingBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(0,0,0,0.52)",
    alignItems: "center",
    justifyContent: "center",
  },
  ringTrack: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 28,
    borderWidth: 3.5,
    borderColor: "rgba(255,255,255,0.28)",
  },
  ringHalfClip: {
    position: "absolute",
    top: 0,
    width: 28,
    height: 56,
    overflow: "hidden",
  },
  ringHalfRight: {
    right: 0,
  },
  ringHalfLeft: {
    left: 0,
  },
  ringHalfCircle: {
    position: "absolute",
    top: 0,
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3.5,
    borderColor: "transparent",
  },
  ringHalfCircleRight: {
    right: 0,
    borderTopColor: "#FFFFFF",
    borderRightColor: "#FFFFFF",
  },
  ringHalfCircleLeft: {
    left: 0,
    borderBottomColor: "#FFFFFF",
    borderLeftColor: "#FFFFFF",
  },
  ringCenterBtn: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  progressLabel: {
    color: "#FFFFFF",
    fontSize: 11.5,
    fontWeight: "700",
    backgroundColor: "rgba(0,0,0,0.52)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  failedActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  removePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(220,38,38,0.85)",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  imageFallback: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  imageFallbackText: {
    fontSize: 12,
    fontWeight: "600",
  },
  imageLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  videoBox: {
    position: "relative",
    width: MEDIA_WIDTH,
    height: MIN_MEDIA_HEIGHT,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  playCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  durationBadge: {
    position: "absolute",
    bottom: 8,
    left: 8,
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  durationText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },
  uploadOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  progressCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  progressText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  retryPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.7)",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  retryPillText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  docCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 190,
    maxWidth: 240,
    marginBottom: 4,
  },
  docIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  docCancelWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  docInfo: {
    flex: 1,
    minWidth: 0,
  },
  docName: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  docMeta: {
    fontSize: 11,
    marginTop: 2,
  },
});

function SafeFileMessage(props) {
  return (
    <ScreenErrorBoundary title="Could not open this file">
      <FileMessage {...props} />
    </ScreenErrorBoundary>
  );
}

export default memo(SafeFileMessage);
