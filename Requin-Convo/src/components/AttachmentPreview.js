import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Dimensions,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import {
  FALLBACK_MAX_UPLOAD_BYTES,
  fetchUploadConfig,
  validateAttachmentFile,
} from "../api/upload";
import AttachmentSheet from "./AttachmentSheet";

const SCREEN_WIDTH = Dimensions.get("window").width;
const MAX_PREVIEW_ITEMS = 10;

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getDocumentMeta(file) {
  const name = String(file?.name || "");
  const mime = String(file?.type || "").toLowerCase();
  const extMatch = name.match(/\.([a-z0-9]+)$/i);
  const ext = extMatch ? extMatch[1].toUpperCase() : "";

  if (ext === "PDF" || mime === "application/pdf") {
    return { icon: "document-text", color: "#EF4444", label: "PDF Document" };
  }
  if (["DOC", "DOCX"].includes(ext) || mime.includes("word")) {
    return { icon: "document-text", color: "#3B82F6", label: "Word Document" };
  }
  if (["XLS", "XLSX", "CSV"].includes(ext) || mime.includes("sheet") || mime.includes("excel")) {
    return { icon: "grid", color: "#10B981", label: ext === "CSV" ? "CSV File" : "Spreadsheet" };
  }
  if (["PPT", "PPTX"].includes(ext) || mime.includes("presentation")) {
    return { icon: "easel", color: "#F59E0B", label: "Presentation" };
  }
  if (["ZIP", "RAR", "7Z"].includes(ext) || mime.includes("zip")) {
    return { icon: "archive", color: "#A855F7", label: "Archive" };
  }
  return {
    icon: "document-text-outline",
    color: "#60A5FA",
    label: ext ? `${ext} File` : "Document",
  };
}

export default function AttachmentPreview({
  visible = false,
  files = [],
  initialCaption = "",
  onClose,
  onSend,
  onAddMore,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const listRef = useRef(null);

  const [items, setItems] = useState([]);
  const [caption, setCaption] = useState("");
  const [maxBytes, setMaxBytes] = useState(FALLBACK_MAX_UPLOAD_BYTES);
  const [activeIdx, setActiveIdx] = useState(0);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);

  useEffect(() => {
    if (!visible) {
      setCaption("");
      setActiveIdx(0);
      setBannerDismissed(false);
      setAddSheetOpen(false);
      return;
    }
    const initial = Array.isArray(files) ? files.slice(0, MAX_PREVIEW_ITEMS) : [];
    setItems(initial);
    setCaption(String(initialCaption || ""));
    setActiveIdx(0);
    setBannerDismissed(false);
    fetchUploadConfig().then((limit) => {
      if (limit) setMaxBytes(limit);
    });
  }, [visible, files, initialCaption]);

  const validated = useMemo(
    () =>
      items.map((f) => ({
        file: f,
        validation: validateAttachmentFile(f, maxBytes),
      })),
    [items, maxBytes]
  );

  const validFiles = useMemo(
    () => validated.filter((v) => v.validation.ok).map((v) => v.file),
    [validated]
  );
  const rejectedCount = validated.length - validFiles.length;

  useEffect(() => {
    if (rejectedCount > 0) {
      setBannerDismissed(false);
    }
  }, [rejectedCount]);

  const selectIndex = (idx) => {
    if (idx < 0 || idx >= items.length) return;
    setActiveIdx(idx);
    listRef.current?.scrollToIndex?.({ index: idx, animated: true });
  };

  const handleRemove = (idx) => {
    setItems((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) {
        onClose?.();
      } else {
        const nextIdx = Math.min(idx, next.length - 1);
        setActiveIdx(nextIdx);
        requestAnimationFrame(() => {
          listRef.current?.scrollToIndex?.({ index: nextIdx, animated: false });
        });
      }
      return next;
    });
  };

  const handleOpenAddMore = () => {
    if (items.length >= MAX_PREVIEW_ITEMS) return;
    if (onAddMore) {
      onAddMore();
    } else {
      setAddSheetOpen(true);
    }
  };

  const handlePickedMore = (picked) => {
    if (!Array.isArray(picked) || picked.length === 0) return;
    setItems((prev) => {
      const combined = [...prev, ...picked].slice(0, MAX_PREVIEW_ITEMS);
      const nextIdx = Math.min(prev.length, combined.length - 1);
      setActiveIdx(nextIdx);
      requestAnimationFrame(() => {
        listRef.current?.scrollToIndex?.({ index: nextIdx, animated: true });
      });
      return combined;
    });
  };

  const handleSendPress = () => {
    if (validFiles.length === 0) return;
    onSend?.({
      files: validFiles,
      caption: caption.trim(),
    });
  };

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;
  const topBarHeight = topPad + 48;
  const canAddMore = items.length < MAX_PREVIEW_ITEMS;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor="#000000" translucent />

        {/* Overlaid transparent camera-safe top bar */}
        <View style={[styles.topBar, { paddingTop: topPad }]}>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            style={styles.circleBtn}
            accessibilityLabel="Close preview"
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </Pressable>

          {items.length > 1 ? (
            <View style={styles.counterPill}>
              <Text style={styles.counterText}>
                {activeIdx + 1} / {items.length}
              </Text>
            </View>
          ) : (
            <View />
          )}

          {items.length > 0 ? (
            <Pressable
              onPress={() => handleRemove(activeIdx)}
              hitSlop={8}
              style={styles.circleBtn}
              accessibilityLabel="Delete attachment"
            >
              <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
            </Pressable>
          ) : (
            <View style={styles.circlePlaceholder} />
          )}
        </View>

        {/* Dismissible rejected-items banner */}
        {rejectedCount > 0 && !bannerDismissed ? (
          <View
            style={[
              styles.rejectBanner,
              {
                top: topBarHeight + 4,
                backgroundColor: "#2B1518",
                borderColor: theme.danger,
              },
            ]}
          >
            <Ionicons name="warning-outline" size={16} color={theme.danger} />
            <Text style={[styles.rejectText, { color: "#FCA5A5" }]}>
              {rejectedCount} {rejectedCount === 1 ? "item" : "items"} cannot be sent (unsupported or too large) and will be skipped.
            </Text>
            <Pressable
              onPress={() => setBannerDismissed(true)}
              hitSlop={8}
              accessibilityLabel="Dismiss warning"
            >
              <Ionicons name="close" size={16} color="#FCA5A5" />
            </Pressable>
          </View>
        ) : null}

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          {/* Media viewer area */}
          <FlatList
            ref={listRef}
            data={validated}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(entry, idx) => `${entry.file.uri}-${idx}`}
            getItemLayout={(_, index) => ({
              length: SCREEN_WIDTH,
              offset: SCREEN_WIDTH * index,
              index,
            })}
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(
                (e.nativeEvent.contentOffset.x || 0) / SCREEN_WIDTH
              );
              if (idx >= 0 && idx < items.length) {
                setActiveIdx(idx);
              }
            }}
            renderItem={({ item: entry }) => {
              const f = entry.file;
              const isRejected = !entry.validation.ok;
              const docMeta = getDocumentMeta(f);

              return (
                <View
                  style={[
                    styles.slide,
                    { width: SCREEN_WIDTH, paddingTop: topBarHeight + 8 },
                  ]}
                >
                  {f.kind === "image" ? (
                    <Image
                      source={{ uri: f.uri }}
                      style={styles.previewImage}
                      resizeMode="contain"
                    />
                  ) : f.kind === "video" ? (
                    <View style={styles.videoWrap}>
                      {f.uri ? (
                        <Image
                          source={{ uri: f.uri }}
                          style={styles.previewImage}
                          resizeMode="contain"
                        />
                      ) : null}
                      <View style={styles.playOverlay}>
                        <View style={styles.playCircle}>
                          <Ionicons name="play" size={32} color="#FFFFFF" />
                        </View>
                        <Text style={styles.videoName} numberOfLines={1}>
                          {f.name}
                        </Text>
                        {formatBytes(f.size) ? (
                          <Text style={styles.videoMeta}>
                            {formatBytes(f.size)}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ) : (
                    <View style={styles.docCard}>
                      <View
                        style={[
                          styles.docIconWrap,
                          { backgroundColor: "rgba(255,255,255,0.08)" },
                        ]}
                      >
                        <Ionicons
                          name={docMeta.icon}
                          size={44}
                          color={docMeta.color}
                        />
                      </View>
                      <Text numberOfLines={2} style={styles.docName}>
                        {f.name || "Document"}
                      </Text>
                      <Text style={styles.docMeta}>
                        {[docMeta.label, formatBytes(f.size)]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </View>
                  )}

                  {isRejected ? (
                    <View style={styles.itemErrorPill}>
                      <Text style={[styles.itemErrorText, { color: "#FCA5A5" }]}>
                        {entry.validation.error}
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            }}
          />

          {/* Bottom controls on pure black */}
          <View
            style={[
              styles.bottomWrap,
              { paddingBottom: insets.bottom + 8 },
            ]}
          >
            {items.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbStrip}
              >
                {items.map((f, idx) => {
                  const selected = idx === activeIdx;
                  const docMeta = getDocumentMeta(f);
                  return (
                    <Pressable
                      key={`${f.uri}-${idx}`}
                      onPress={() => selectIndex(idx)}
                      style={[
                        styles.thumbTile,
                        selected
                          ? { borderWidth: 2, borderColor: theme.primary }
                          : { borderWidth: 1, borderColor: "rgba(255,255,255,0.22)" },
                      ]}
                    >
                      {f.kind === "image" || f.kind === "video" ? (
                        <>
                          <Image
                            source={{ uri: f.uri }}
                            style={styles.thumbImg}
                            resizeMode="cover"
                          />
                          {f.kind === "video" ? (
                            <View style={styles.thumbPlayBadge}>
                              <Ionicons name="play" size={14} color="#FFFFFF" />
                            </View>
                          ) : null}
                        </>
                      ) : (
                        <View style={styles.thumbDoc}>
                          <Ionicons
                            name={docMeta.icon}
                            size={24}
                            color={docMeta.color}
                          />
                        </View>
                      )}
                    </Pressable>
                  );
                })}

                {canAddMore ? (
                  <Pressable
                    onPress={handleOpenAddMore}
                    style={styles.addTile}
                    accessibilityLabel="Add more attachments"
                  >
                    <Ionicons name="add" size={24} color="#FFFFFF" />
                  </Pressable>
                ) : null}
              </ScrollView>
            ) : null}

            <View style={styles.captionRow}>
              {items.length === 1 && canAddMore ? (
                <Pressable
                  onPress={handleOpenAddMore}
                  style={styles.inlineAddBtn}
                  accessibilityLabel="Add more attachments"
                >
                  <Ionicons name="add" size={22} color="#FFFFFF" />
                </Pressable>
              ) : null}

              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Add a caption..."
                placeholderTextColor="#9CA3AF"
                multiline
                maxLength={2000}
                style={styles.captionInput}
              />

              <Pressable
                onPress={handleSendPress}
                disabled={validFiles.length === 0}
                style={[
                  styles.sendBtn,
                  {
                    backgroundColor:
                      validFiles.length > 0 ? theme.primary : "#262626",
                  },
                ]}
                accessibilityLabel="Send attachments"
              >
                <Ionicons
                  name="send"
                  size={19}
                  color={validFiles.length > 0 ? "#FFFFFF" : "#6B7280"}
                />
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>

        <AttachmentSheet
          visible={addSheetOpen}
          onClose={() => setAddSheetOpen(false)}
          onPicked={handlePickedMore}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000000",
  },
  flex: {
    flex: 1,
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  circlePlaceholder: {
    width: 40,
    height: 40,
  },
  counterPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
  },
  counterText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  rejectBanner: {
    position: "absolute",
    left: 14,
    right: 14,
    zIndex: 19,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rejectText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  slide: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  videoWrap: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "rgba(0, 0, 0, 0.28)",
  },
  playCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.35)",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 4,
  },
  videoName: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
    maxWidth: "80%",
  },
  videoMeta: {
    color: "#D1D5DB",
    fontSize: 12,
  },
  docCard: {
    width: "82%",
    maxWidth: 320,
    paddingHorizontal: 24,
    paddingVertical: 28,
    borderRadius: 20,
    backgroundColor: "#141414",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.16)",
    alignItems: "center",
    gap: 12,
  },
  docIconWrap: {
    width: 78,
    height: 78,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  docName: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  docMeta: {
    color: "#9CA3AF",
    fontSize: 13,
    textAlign: "center",
  },
  itemErrorPill: {
    position: "absolute",
    bottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(127, 29, 29, 0.85)",
  },
  itemErrorText: {
    fontSize: 12,
    fontWeight: "600",
  },
  bottomWrap: {
    backgroundColor: "#000000",
    paddingTop: 6,
    gap: 8,
  },
  thumbStrip: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: "center",
  },
  thumbTile: {
    width: 56,
    height: 56,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#141414",
  },
  thumbImg: {
    width: "100%",
    height: "100%",
  },
  thumbPlayBadge: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbDoc: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  addTile: {
    width: 56,
    height: 56,
    borderRadius: 10,
    backgroundColor: "#1F2429",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  captionRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
  },
  inlineAddBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#1F2429",
    alignItems: "center",
    justifyContent: "center",
  },
  captionInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    borderRadius: 24,
    backgroundColor: "#1F2429",
    color: "#FFFFFF",
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 15,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
});
