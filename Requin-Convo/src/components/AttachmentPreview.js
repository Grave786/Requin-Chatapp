import React, { useEffect, useMemo, useState } from "react";
import {
  Dimensions,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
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

const SCREEN_WIDTH = Dimensions.get("window").width;

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function AttachmentPreview({
  visible = false,
  files = [],
  onClose,
  onSend,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();

  const [items, setItems] = useState([]);
  const [caption, setCaption] = useState("");
  const [maxBytes, setMaxBytes] = useState(FALLBACK_MAX_UPLOAD_BYTES);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (!visible) {
      setCaption("");
      setActiveIdx(0);
      return;
    }
    setItems(Array.isArray(files) ? files : []);
    fetchUploadConfig().then((limit) => {
      if (limit) setMaxBytes(limit);
    });
  }, [visible, files]);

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

  const handleRemove = (idx) => {
    setItems((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) {
        onClose?.();
      } else if (activeIdx >= next.length) {
        setActiveIdx(next.length - 1);
      }
      return next;
    });
  };

  const handleSendPress = () => {
    if (validFiles.length === 0) return;
    onSend?.({
      files: validFiles,
      caption: caption.trim(),
    });
  };

  const paddingTop = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.background,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <View
          style={[
            styles.topBar,
            {
              paddingTop,
              backgroundColor: theme.header,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <Pressable onPress={onClose} hitSlop={8} style={styles.topBtn}>
            <Ionicons name="close" size={24} color={theme.headerText} />
          </Pressable>
          <Text style={[styles.counter, { color: theme.headerText }]}>
            {items.length > 0 ? `${activeIdx + 1} / ${items.length}` : "Preview"}
          </Text>
          <View style={styles.topBtn} />
        </View>

        {rejectedCount > 0 ? (
          <View
            style={[
              styles.rejectBanner,
              { backgroundColor: theme.surfaceAlt, borderBottomColor: theme.border },
            ]}
          >
            <Ionicons name="warning-outline" size={16} color={theme.danger} />
            <Text style={[styles.rejectText, { color: theme.danger }]}>
              {rejectedCount} {rejectedCount === 1 ? "file exceeds" : "files exceed"} the 1 GB limit and will be skipped
            </Text>
          </View>
        ) : null}

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <FlatList
            data={validated}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(entry, idx) => `${entry.file.uri}-${idx}`}
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(
                (e.nativeEvent.contentOffset.x || 0) / SCREEN_WIDTH
              );
              setActiveIdx(idx);
            }}
            renderItem={({ item: entry, index }) => {
              const f = entry.file;
              const isRejected = !entry.validation.ok;
              return (
                <View style={[styles.slide, { width: SCREEN_WIDTH }]}>
                  <Pressable
                    onPress={() => handleRemove(index)}
                    style={[
                      styles.removeBtn,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}
                    hitSlop={8}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={18}
                      color={theme.danger}
                    />
                  </Pressable>

                  {f.kind === "image" ? (
                    <Image
                      source={{ uri: f.uri }}
                      style={styles.previewImage}
                      resizeMode="contain"
                    />
                  ) : f.kind === "video" ? (
                    <View
                      style={[
                        styles.docCard,
                        { backgroundColor: theme.surface, borderColor: theme.border },
                      ]}
                    >
                      <Ionicons
                        name="videocam-outline"
                        size={48}
                        color={theme.primary}
                      />
                      <Text
                        numberOfLines={2}
                        style={[styles.docName, { color: theme.text }]}
                      >
                        {f.name}
                      </Text>
                      <Text style={[styles.docMeta, { color: theme.textSecondary }]}>
                        {formatBytes(f.size)}
                      </Text>
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.docCard,
                        { backgroundColor: theme.surface, borderColor: theme.border },
                      ]}
                    >
                      <Ionicons
                        name="document-text-outline"
                        size={48}
                        color={theme.primary}
                      />
                      <Text
                        numberOfLines={2}
                        style={[styles.docName, { color: theme.text }]}
                      >
                        {f.name}
                      </Text>
                      <Text style={[styles.docMeta, { color: theme.textSecondary }]}>
                        {formatBytes(f.size) || "Document"}
                      </Text>
                    </View>
                  )}

                  {isRejected ? (
                    <Text style={[styles.itemError, { color: theme.danger }]}>
                      {entry.validation.error}
                    </Text>
                  ) : null}
                </View>
              );
            }}
          />

          <View
            style={[
              styles.bottomBar,
              { backgroundColor: theme.chatBg, borderTopColor: theme.border },
            ]}
          >
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder="Add a caption..."
              placeholderTextColor={theme.textSecondary}
              multiline
              maxLength={2000}
              style={[
                styles.captionInput,
                {
                  backgroundColor: theme.composerInput,
                  color: theme.text,
                  borderColor: theme.border,
                },
              ]}
            />
            <Pressable
              onPress={handleSendPress}
              disabled={validFiles.length === 0}
              style={[
                styles.sendBtn,
                {
                  backgroundColor:
                    validFiles.length > 0 ? theme.primary : theme.surfaceAlt,
                },
              ]}
              accessibilityLabel="Send attachments"
            >
              <Ionicons
                name="send"
                size={20}
                color={validFiles.length > 0 ? "#FFFFFF" : theme.textSecondary}
              />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  counter: {
    fontSize: 16,
    fontWeight: "700",
  },
  rejectBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
    padding: 20,
    position: "relative",
  },
  removeBtn: {
    position: "absolute",
    top: 16,
    right: 20,
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 5,
  },
  previewImage: {
    width: "100%",
    height: "80%",
    borderRadius: 12,
  },
  docCard: {
    width: "82%",
    padding: 24,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    gap: 10,
  },
  docName: {
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  docMeta: {
    fontSize: 13,
  },
  itemError: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: "600",
  },
  bottomBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  captionInput: {
    flex: 1,
    minHeight: 46,
    maxHeight: 110,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 15,
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
});
