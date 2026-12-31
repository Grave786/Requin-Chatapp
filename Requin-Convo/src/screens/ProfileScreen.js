import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Constants from "expo-constants";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import { removeAvatar, uploadAvatar } from "../api/profile";
import { fetchSavedIds } from "../api/saved";
import { clearCache } from "../utils/cache";
import { clearMessageCache } from "../utils/messageCache";
import {
  clearAllForUser as clearPersistentUserCache,
  getApproximateSizeBytes,
} from "../utils/persistentCache";
import { formatBytes } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";
import Avatar from "../components/Avatar";
import { SettingsRow, SettingsSection } from "../components/SettingsRow";
import { hasDiagnosticsPermission } from "./DiagnosticsScreen";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB (matches web)

const THEME_LABELS = {
  system: "System default",
  light: "Light",
  dark: "Dark",
  navy: "Navy Blue",
  black: "Black (AMOLED)",
};

export default function ProfileScreen({ navigation }) {
  const { user, logout, updateUser, isSuperAdmin } = useAuth();
  const { theme, preference } = useTheme();
  const { showAlert, confirm } = useAlert();
  const insets = useSafeAreaInsets();

  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savedCount, setSavedCount] = useState(null);
  const [cacheBytes, setCacheBytes] = useState(() => getApproximateSizeBytes());
  const [clearedNote, setClearedNote] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchSavedIds({ signal: controller.signal })
      .then((ids) => {
        if (!controller.signal.aborted) {
          setSavedCount(ids.length);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const roleLabel =
    user?.roleName || user?.designation || user?.role || "Employee";
  const appVersion = Constants?.expoConfig?.version || "1.0.0";

  const processSelectedAsset = async (asset) => {
    if (!asset?.uri || !user?._id || uploadingAvatar) return;
    if (asset.type && asset.type !== "image") {
      showAlert({
        type: "warning",
        title: "Invalid file",
        message: "Please select an image file.",
      });
      return;
    }
    if (asset.fileSize && asset.fileSize > MAX_AVATAR_BYTES) {
      showAlert({
        type: "warning",
        title: "Image too large",
        message: "Profile photo must be 5 MB or smaller.",
      });
      return;
    }

    setUploadingAvatar(true);
    try {
      const fileName =
        asset.fileName ||
        asset.uri.split("/").pop() ||
        `avatar-${Date.now()}.jpg`;
      const mimeType =
        asset.mimeType ||
        (fileName.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");

      const updated = await uploadAvatar(user._id, {
        uri: asset.uri,
        name: fileName,
        type: mimeType,
      });

      if (updated) {
        updateUser(updated);
      }
      showAlert({
        type: "success",
        title: "Photo updated",
        message: "Your profile photo has been updated.",
      });
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Upload failed",
        message: getFriendlyError(err),
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handlePickFromGallery = async () => {
    setPhotoSheetOpen(false);
    if (uploadingAvatar) return;

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAlert({
        type: "warning",
        title: "Photo permission needed",
        message:
          "Please allow photo library access in your phone Settings to choose a profile picture.",
      });
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled && result.assets?.[0]) {
      await processSelectedAsset(result.assets[0]);
    }
  };

  const handleTakePhoto = async () => {
    setPhotoSheetOpen(false);
    if (uploadingAvatar) return;

    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      showAlert({
        type: "warning",
        title: "Camera permission needed",
        message:
          "Please allow camera access in your phone Settings to take a profile photo.",
      });
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled && result.assets?.[0]) {
      await processSelectedAsset(result.assets[0]);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoSheetOpen(false);
    if (!user?._id || !user?.profilePicture || uploadingAvatar) return;
    setUploadingAvatar(true);
    try {
      const updated = await removeAvatar(user._id);
      if (updated) {
        updateUser(updated);
      } else {
        updateUser({ profilePicture: "" });
      }
      showAlert({
        type: "success",
        title: "Photo removed",
        message: "Your profile photo has been removed.",
      });
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Remove failed",
        message: getFriendlyError(err),
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleLogoutPress = async () => {
    const ok = await confirm({
      title: "Log out?",
      message: "You will need to sign in again.",
      confirmText: "Log out",
      cancelText: "Cancel",
      destructive: true,
    });
    if (ok) {
      logout();
    }
  };

  const handleClearCachedChats = async () => {
    const ok = await confirm({
      title: "Clear cached chats?",
      message:
        "Saved chats on this phone will be removed. They load again from the server.",
      confirmText: "Clear",
      cancelText: "Cancel",
      destructive: true,
    });
    if (!ok) return;
    await clearPersistentUserCache();
    clearCache();
    clearMessageCache();
    setCacheBytes(getApproximateSizeBytes());
    setClearedNote(true);
    setTimeout(() => setClearedNote(false), 3000);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Settings" />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
      >
        <View
          style={[
            styles.profileCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Pressable
            onPress={() => !uploadingAvatar && setPhotoSheetOpen(true)}
            style={styles.avatarWrap}
          >
            <Avatar
              src={user?.profilePicture}
              name={user?.username || "User"}
              size="xl"
            />
            {uploadingAvatar ? (
              <View
                style={[styles.avatarOverlay, { backgroundColor: theme.overlay }]}
              >
                <ActivityIndicator color="#FFFFFF" />
              </View>
            ) : (
              <View
                style={[
                  styles.cameraBadge,
                  {
                    backgroundColor: theme.primary,
                    borderColor: theme.surface,
                  },
                ]}
              >
                <Ionicons name="camera" size={14} color="#FFFFFF" />
              </View>
            )}
          </Pressable>

          <Text style={[styles.name, { color: theme.text }]}>
            {user?.username || "User"}
          </Text>

          <View
            style={[
              styles.roleChip,
              {
                backgroundColor: theme.accentSoft || theme.surfaceAlt,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.roleChipText, { color: theme.primary }]}>
              {roleLabel}
            </Text>
          </View>

          {user?.email ? (
            <Text style={[styles.email, { color: theme.textSecondary }]}>
              {user.email}
            </Text>
          ) : null}
        </View>

        <SettingsSection title="Account">
          <SettingsRow
            icon="person"
            iconBg="#0F766E"
            title="Name"
            subtitle="Managed in HRMS"
            value={user?.username || "User"}
            rightIcon="lock-closed"
          />
          <SettingsRow
            icon="mail"
            iconBg="#2563EB"
            title="Email"
            subtitle="Managed in HRMS"
            value={user?.email || "—"}
            rightIcon="lock-closed"
          />
          <SettingsRow
            icon="briefcase"
            iconBg="#7C3AED"
            title="Role"
            subtitle="Managed in HRMS"
            value={roleLabel}
            rightIcon="lock-closed"
            isLast
          />
        </SettingsSection>

        <SettingsSection title="Messages">
          <SettingsRow
            icon="bookmark-outline"
            iconBg="#0F766E"
            title="Saved messages"
            subtitle={savedCount !== null ? `${savedCount} saved` : undefined}
            showChevron
            onPress={() => navigation?.navigate("Saved")}
          />
          <SettingsRow
            icon="chatbubbles-outline"
            iconBg="#2563EB"
            title="Threads"
            showChevron
            onPress={() => navigation?.navigate("Threads")}
            isLast
          />
        </SettingsSection>

        <SettingsSection title="Preferences">
          <SettingsRow
            icon="color-palette"
            iconBg="#008069"
            title="App Appearance"
            value={THEME_LABELS[preference] || "System default"}
            showChevron
            onPress={() => navigation?.navigate("Appearance")}
          />
          <SettingsRow
            icon="notifications"
            iconBg="#D97706"
            title="Notifications"
            showChevron
            onPress={() => navigation?.navigate("NotificationSettings")}
            isLast={!hasDiagnosticsPermission(user)}
          />
          {hasDiagnosticsPermission(user) ? (
            <SettingsRow
              icon="pulse"
              iconBg="#0284C7"
              title="Diagnostics"
              subtitle="Push & call health"
              showChevron
              onPress={() => navigation?.navigate("Diagnostics")}
              isLast
            />
          ) : null}
        </SettingsSection>

        {isSuperAdmin ? (
          <SettingsSection title="Administration">
            <SettingsRow
              icon="shield-checkmark-outline"
              iconBg="#0F766E"
              title="Admin panel"
              subtitle="SuperAdmin only"
              showChevron
              onPress={() => navigation?.navigate("AdminHome")}
              isLast
            />
          </SettingsSection>
        ) : null}

        <SettingsSection title="Storage and data">
          <SettingsRow
            icon="trash-outline"
            iconBg="#DC2626"
            title="Clear cached chats"
            subtitle={
              clearedNote
                ? "Cache cleared"
                : cacheBytes > 0
                ? `${formatBytes(cacheBytes)} saved on this device`
                : "0 B saved on this device"
            }
            onPress={handleClearCachedChats}
            isLast
          />
        </SettingsSection>

        <SettingsSection title="About">
          <SettingsRow
            icon="information-circle"
            iconBg="#475569"
            title="App version"
            value={appVersion}
            isLast
          />
        </SettingsSection>

        <SettingsSection>
          <SettingsRow
            icon="log-out"
            title="Log out"
            danger
            onPress={handleLogoutPress}
            isLast
          />
        </SettingsSection>
      </ScrollView>

      <Modal
        visible={photoSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoSheetOpen(false)}
      >
        <Pressable
          style={[styles.sheetBackdrop, { backgroundColor: theme.overlay }]}
          onPress={() => setPhotoSheetOpen(false)}
        >
          <Pressable
            onPress={() => {}}
            style={[
              styles.sheet,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Pressable
              onPress={handlePickFromGallery}
              style={({ pressed }) => [
                styles.sheetRow,
                { backgroundColor: pressed ? theme.surfaceAlt : "transparent" },
              ]}
            >
              <Ionicons name="images-outline" size={20} color={theme.primary} />
              <Text style={[styles.sheetText, { color: theme.text }]}>
                Choose from gallery
              </Text>
            </Pressable>

            <Pressable
              onPress={handleTakePhoto}
              style={({ pressed }) => [
                styles.sheetRow,
                { backgroundColor: pressed ? theme.surfaceAlt : "transparent" },
              ]}
            >
              <Ionicons name="camera-outline" size={20} color={theme.primary} />
              <Text style={[styles.sheetText, { color: theme.text }]}>
                Take a photo
              </Text>
            </Pressable>

            {user?.profilePicture ? (
              <Pressable
                onPress={handleRemovePhoto}
                style={({ pressed }) => [
                  styles.sheetRow,
                  { backgroundColor: pressed ? theme.surfaceAlt : "transparent" },
                ]}
              >
                <Ionicons name="trash-outline" size={20} color={theme.danger} />
                <Text style={[styles.sheetText, { color: theme.danger }]}>
                  Remove photo
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => setPhotoSheetOpen(false)}
              style={[styles.sheetCancel, { borderTopColor: theme.border }]}
            >
              <Text style={[styles.sheetCancelText, { color: theme.textSecondary }]}>
                Cancel
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    padding: 16,
  },
  profileCard: {
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 22,
    paddingHorizontal: 16,
    alignItems: "center",
    marginBottom: 20,
  },
  avatarWrap: {
    position: "relative",
    marginBottom: 12,
  },
  avatarOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  cameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  roleChip: {
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  roleChipText: {
    fontSize: 12,
    fontWeight: "700",
  },
  email: {
    fontSize: 13,
    marginTop: 6,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 12,
  },
  sheet: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 15,
    gap: 12,
  },
  sheetText: {
    fontSize: 15,
    fontWeight: "600",
  },
  sheetCancel: {
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
  },
  sheetCancelText: {
    fontSize: 15,
    fontWeight: "600",
  },
});
