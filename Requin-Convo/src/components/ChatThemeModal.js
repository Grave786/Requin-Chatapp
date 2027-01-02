import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useAlert } from "./AppAlert";
import { getFriendlyError } from "../api/client";
import {
  removeConversationWallpaperApi,
  uploadConversationWallpaperApi,
} from "../api/chats";
import { applyPreferenceUpdate } from "../state/chatPrefsStore";
import {
  CHAT_COLOR_THEMES,
  CHAT_WALLPAPERS,
  resolveChatTheme,
} from "../theme/chatThemes";

const DIM_STEPS = [0, 20, 40, 60, 80];

export default function ChatThemeModal({
  visible = false,
  conversationType = "dm",
  conversationId = "",
  initialColorId = "default",
  initialWallpaperId = "none",
  initialCustomColor = "",
  initialCustomWallpaperUrl = "",
  initialDimStrength = null,
  onClose,
  onSave,
}) {
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();

  const defaultDim = theme?.mode === "dark" ? 48 : 42;
  const [colorId, setColorId] = useState(initialColorId || "default");
  const [wallpaperId, setWallpaperId] = useState(initialWallpaperId || "none");
  const [customColor, setCustomColor] = useState(initialCustomColor || "");
  const [hexInput, setHexInput] = useState(initialCustomColor || "");
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState(
    initialCustomWallpaperUrl || ""
  );
  const [dimStrength, setDimStrength] = useState(
    typeof initialDimStrength === "number" ? initialDimStrength : defaultDim
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setColorId(initialColorId || "default");
      setWallpaperId(initialWallpaperId || "none");
      setCustomColor(initialCustomColor || "");
      setHexInput(initialCustomColor || "");
      setCustomWallpaperUrl(initialCustomWallpaperUrl || "");
      setDimStrength(
        typeof initialDimStrength === "number" ? initialDimStrength : defaultDim
      );
    }
  }, [
    visible,
    initialColorId,
    initialWallpaperId,
    initialCustomColor,
    initialCustomWallpaperUrl,
    initialDimStrength,
    defaultDim,
  ]);

  const preview = resolveChatTheme({
    colorId,
    wallpaperId,
    customColor,
    customWallpaperUrl,
    dimStrength,
    baseTheme: theme,
  });

  const dimBg =
    theme?.mode === "dark"
      ? `rgba(0,0,0,${preview.dimOpacity})`
      : `rgba(255,255,255,${preview.dimOpacity})`;

  const handlePickWallpaper = async () => {
    if (uploading || !conversationId) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAlert({
        type: "warning",
        title: "Permission needed",
        message: "Allow photo library access in Settings to pick a wallpaper.",
      });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [9, 16],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const updated = await uploadConversationWallpaperApi({
        conversationType,
        conversationId,
        file: {
          uri: asset.uri,
          name: asset.fileName || "wallpaper.jpg",
          type: asset.mimeType || "image/jpeg",
        },
      });
      if (updated) {
        applyPreferenceUpdate(updated);
        setCustomWallpaperUrl(updated?.theme?.customWallpaperUrl || asset.uri);
        setWallpaperId("custom");
      }
    } catch (err) {
      console.warn("[theme] upload wallpaper failed:", err?.message || err);
      showAlert({
        type: "danger",
        title: "Upload failed",
        message: getFriendlyError(err),
      });
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveWallpaper = async () => {
    if (uploading || !conversationId) return;
    setUploading(true);
    try {
      const updated = await removeConversationWallpaperApi({
        conversationType,
        conversationId,
      });
      if (updated) applyPreferenceUpdate(updated);
      setCustomWallpaperUrl("");
      if (wallpaperId === "custom") setWallpaperId("none");
    } catch (err) {
      console.warn("[theme] remove wallpaper failed:", err?.message || err);
      showAlert({
        type: "danger",
        title: "Remove failed",
        message: getFriendlyError(err),
      });
    } finally {
      setUploading(false);
    }
  };

  const handleReset = async () => {
    if (saving || uploading) return;
    setSaving(true);
    try {
      if (customWallpaperUrl && conversationId) {
        await removeConversationWallpaperApi({
          conversationType,
          conversationId,
        }).catch(() => {});
      }
      await onSave?.({
        colorId: "default",
        wallpaperId: "none",
        customColor: "",
        customWallpaper: "",
        dimStrength: null,
      });
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  const handleApply = async () => {
    if (saving || uploading) return;
    setSaving(true);
    try {
      await onSave?.({
        colorId,
        wallpaperId,
        customColor,
        dimStrength,
      });
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  const renderPreviewContent = () => (
    <View
      style={[
        styles.previewInner,
        preview.wallpaperImage ? { backgroundColor: dimBg } : null,
      ]}
    >
      <View style={[styles.previewBubbleIn, { backgroundColor: theme.bubbleIn }]}>
        <Text style={{ color: theme.bubbleInText, fontSize: 13 }}>
          Hey! How does this theme look?
        </Text>
      </View>
      <View
        style={[styles.previewBubbleOut, { backgroundColor: preview.bubbleOut }]}
      >
        <Text style={{ color: preview.bubbleOutText, fontSize: 13 }}>
          Clean and easy to read!
        </Text>
      </View>
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>Chat theme</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={theme.textSecondary} />
            </Pressable>
          </View>

          <View
            style={[
              styles.previewBox,
              { backgroundColor: preview.chatBg, borderColor: theme.border },
            ]}
          >
            {preview.wallpaperImage ? (
              <ImageBackground
                source={preview.wallpaperImage}
                resizeMode="cover"
                style={styles.previewImg}
                onError={(e) => {
                  console.warn(
                    "[theme] preview wallpaper failed:",
                    e?.nativeEvent?.error || "load error"
                  );
                }}
              >
                {renderPreviewContent()}
              </ImageBackground>
            ) : (
              renderPreviewContent()
            )}
          </View>

          <View style={styles.rowBetween}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              COLOR THEME
            </Text>
            <TextInput
              value={hexInput}
              onChangeText={(txt) => {
                setHexInput(txt);
                const clean = txt.trim();
                if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
                  setCustomColor(clean);
                } else if (!clean) {
                  setCustomColor("");
                }
              }}
              placeholder="#RRGGBB"
              placeholderTextColor={theme.textSecondary}
              maxLength={7}
              autoCapitalize="none"
              style={[
                styles.hexInput,
                {
                  color: theme.text,
                  borderColor: theme.border,
                  backgroundColor: theme.surfaceAlt,
                },
              ]}
            />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {CHAT_COLOR_THEMES.map((c) => {
              const selected = !customColor && c.id === colorId;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    setColorId(c.id);
                    setCustomColor("");
                    setHexInput("");
                  }}
                  style={styles.swatchWrap}
                >
                  <View
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: c.swatch,
                        borderColor: selected ? theme.text : "transparent",
                      },
                    ]}
                  >
                    {selected ? (
                      <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    ) : null}
                  </View>
                  <Text style={[styles.swatchLabel, { color: theme.text }]}>
                    {c.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.rowBetween}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              WALLPAPER
            </Text>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Pressable onPress={handlePickWallpaper} disabled={uploading}>
                {uploading ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <Text style={{ color: theme.primary, fontSize: 12, fontWeight: "700" }}>
                    Upload photo
                  </Text>
                )}
              </Pressable>
              {customWallpaperUrl ? (
                <Pressable onPress={handleRemoveWallpaper} disabled={uploading}>
                  <Text style={{ color: theme.danger, fontSize: 12, fontWeight: "600" }}>
                    Remove
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {CHAT_WALLPAPERS.map((w) => {
              const selected = w.id === wallpaperId;
              return (
                <Pressable
                  key={w.id}
                  onPress={() => setWallpaperId(w.id)}
                  style={[
                    styles.wallThumb,
                    {
                      backgroundColor: theme.surfaceAlt,
                      borderColor: selected ? theme.primary : theme.border,
                      borderWidth: selected ? 2 : 1,
                    },
                  ]}
                >
                  {w.image ? (
                    <Image
                      source={w.image}
                      resizeMode="cover"
                      style={styles.wallImg}
                    />
                  ) : (
                    <Text
                      style={{
                        color: selected ? theme.primary : theme.textSecondary,
                        fontSize: 12,
                        fontWeight: "600",
                      }}
                    >
                      {w.label}
                    </Text>
                  )}
                </Pressable>
              );
            })}
            {customWallpaperUrl ? (
              <Pressable
                onPress={() => setWallpaperId("custom")}
                style={[
                  styles.wallThumb,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor:
                      wallpaperId === "custom" ? theme.primary : theme.border,
                    borderWidth: wallpaperId === "custom" ? 2 : 1,
                  },
                ]}
              >
                <Image
                  source={{ uri: customWallpaperUrl }}
                  resizeMode="cover"
                  style={styles.wallImg}
                />
              </Pressable>
            ) : null}
          </ScrollView>

          <View style={styles.rowBetween}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              DIM STRENGTH ({dimStrength}%)
            </Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {DIM_STEPS.map((step) => (
                <Pressable
                  key={step}
                  onPress={() => setDimStrength(step)}
                  style={[
                    styles.dimChip,
                    {
                      borderColor:
                        dimStrength === step ? theme.primary : theme.border,
                      backgroundColor:
                        dimStrength === step
                          ? theme.accentSoft || theme.surfaceAlt
                          : theme.surfaceAlt,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "600",
                      color: dimStrength === step ? theme.primary : theme.text,
                    }}
                  >
                    {step}%
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.footerRow}>
            <Pressable onPress={handleReset} disabled={saving || uploading}>
              <Text style={{ color: theme.textSecondary, fontSize: 13, fontWeight: "600" }}>
                Reset
              </Text>
            </Pressable>
            <Pressable
              onPress={handleApply}
              disabled={saving || uploading}
              style={[
                styles.applyBtn,
                { backgroundColor: preview.accent || theme.primary },
              ]}
            >
              <Text style={styles.applyText}>
                {saving ? "Saving..." : "Apply theme"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: { fontSize: 17, fontWeight: "700" },
  previewBox: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  previewImg: { width: "100%" },
  previewInner: { padding: 12, gap: 8 },
  previewBubbleIn: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    maxWidth: "82%",
  },
  previewBubbleOut: {
    alignSelf: "flex-end",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    maxWidth: "82%",
  },
  label: { fontSize: 11.5, fontWeight: "700", letterSpacing: 0.5 },
  hexInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12,
    width: 84,
    textAlign: "center",
  },
  row: { flexDirection: "row", gap: 10, paddingVertical: 2 },
  swatchWrap: { alignItems: "center", gap: 4 },
  swatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchLabel: { fontSize: 11, fontWeight: "500" },
  wallThumb: {
    width: 52,
    height: 68,
    borderRadius: 10,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  wallImg: { width: "100%", height: "100%" },
  dimChip: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  applyBtn: {
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: 10,
    alignItems: "center",
  },
  applyText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
});
