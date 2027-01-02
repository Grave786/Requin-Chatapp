import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useAlert } from "./AppAlert";
import { MAX_UPLOAD_FILES } from "../api/upload";
import { getClipboardImage, hasClipboardImage } from "../utils/clipboardImage";

function mapImageAsset(a, idx) {
  const isVideo = a.type === "video";
  const ext = isVideo ? "mp4" : "jpg";
  const fallbackName = `${isVideo ? "video" : "photo"}-${Date.now()}-${idx}.${ext}`;
  return {
    uri: a.uri,
    name: a.fileName || a.uri?.split("/").pop() || fallbackName,
    size: Number(a.fileSize || 0),
    type: a.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
    kind: isVideo ? "video" : "image",
    durationSec: a.duration ? Math.round(a.duration / 1000) : 0,
  };
}

export default function AttachmentSheet({
  visible = false,
  onClose,
  onPicked,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const slideAnim = useRef(new Animated.Value(260)).current;
  const [hasClipboard, setHasClipboard] = useState(false);

  useEffect(() => {
    let active = true;
    if (visible) {
      slideAnim.setValue(260);
      Animated.spring(slideAnim, {
        toValue: 0,
        damping: 22,
        stiffness: 220,
        useNativeDriver: true,
      }).start();
      hasClipboardImage().then((ok) => {
        if (active) setHasClipboard(ok);
      });
    } else {
      setHasClipboard(false);
    }
    return () => {
      active = false;
    };
  }, [visible, slideAnim]);

  const handlePickGallery = async () => {
    onClose?.();
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAlert({
        type: "warning",
        title: "Gallery permission needed",
        message:
          "Please allow photo & video library access in your phone Settings to attach media.",
      });
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      selectionLimit: MAX_UPLOAD_FILES,
      quality: 0.85,
    });
    if (!res.canceled && Array.isArray(res.assets) && res.assets.length > 0) {
      onPicked?.(res.assets.slice(0, MAX_UPLOAD_FILES).map(mapImageAsset));
    }
  };

  const handlePickCamera = async () => {
    onClose?.();
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      showAlert({
        type: "warning",
        title: "Camera permission needed",
        message:
          "Please allow camera access in your phone Settings to capture photos or videos.",
      });
      return;
    }

    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images", "videos"],
      quality: 0.85,
    });
    if (!res.canceled && Array.isArray(res.assets) && res.assets.length > 0) {
      onPicked?.(res.assets.slice(0, 1).map(mapImageAsset));
    }
  };

  const handlePickDocuments = async () => {
    onClose?.();
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (!res.canceled && Array.isArray(res.assets) && res.assets.length > 0) {
        const mapped = res.assets.slice(0, MAX_UPLOAD_FILES).map((doc, idx) => ({
          uri: doc.uri,
          name: doc.name || `document-${Date.now()}-${idx}`,
          size: Number(doc.size || 0),
          type: doc.mimeType || "application/octet-stream",
          kind: "document",
          durationSec: 0,
        }));
        onPicked?.(mapped);
      }
    } catch {
      showAlert({
        type: "danger",
        title: "Document picker failed",
        message: "Could not open document picker. Please try again.",
      });
    }
  };

  const handlePickClipboard = async () => {
    onClose?.();
    const item = await getClipboardImage();
    if (item) {
      onPicked?.([item]);
    } else {
      showAlert({
        type: "warning",
        title: "Clipboard empty",
        message: "No image was found in the clipboard.",
      });
    }
  };

  const options = [
    {
      key: "gallery",
      label: "Gallery",
      icon: "images-outline",
      bg: "#7C3AED",
      onPress: handlePickGallery,
    },
    {
      key: "camera",
      label: "Camera",
      icon: "camera-outline",
      bg: "#DB2777",
      onPress: handlePickCamera,
    },
    {
      key: "document",
      label: "Document",
      icon: "document-text-outline",
      bg: "#2563EB",
      onPress: handlePickDocuments,
    },
    ...(hasClipboard
      ? [
          {
            key: "clipboard",
            label: "Clipboard",
            icon: "clipboard-outline",
            bg: "#0EA5E9",
            onPress: handlePickClipboard,
          },
        ]
      : []),
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.overlay }]}
        onPress={onClose}
      >
        <Animated.View
          style={{ transform: [{ translateY: slideAnim }] }}
        >
          <Pressable
            onPress={() => {}}
            style={[
              styles.sheet,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                paddingBottom: Math.max(insets.bottom, 16) + 12,
              },
            ]}
          >
            <View
              style={[
                styles.dragHandle,
                { backgroundColor: theme.border },
              ]}
            />

            <View style={styles.grid}>
              {options.map((opt) => (
                <Pressable
                  key={opt.key}
                  onPress={opt.onPress}
                  style={({ pressed }) => [
                    styles.item,
                    pressed ? { opacity: 0.78 } : null,
                  ]}
                >
                  <View style={[styles.circle, { backgroundColor: opt.bg }]}>
                    <Ionicons name={opt.icon} size={26} color="#FFFFFF" />
                  </View>
                  <Text style={[styles.label, { color: theme.text }]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    paddingHorizontal: 20,
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 18,
  },
  grid: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
  },
  item: {
    flex: 1,
    alignItems: "center",
    gap: 8,
  },
  circle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
  },
});
