import React, { useEffect, useState } from "react";
import {
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { useCall } from "../calls/CallContext";
import { useGroupCall } from "../calls/GroupCallContext";
import { getCachedUserProfile, getUserProfile } from "../api/users";
import { fetchConversationFiles } from "../api/chatInfo";
import { resolveSenderName, toId } from "../utils/format";
import Avatar from "../components/Avatar";
import { SkeletonBlock } from "../components/Skeleton";

export default function UserProfileScreen({ navigation, route }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();
  const { startCall, isCallBusy } = useCall();
  const { groupCall } = useGroupCall();

  const params = route?.params || {};
  const uid = toId(params.userId || params.id);
  const myId = toId(user?._id);
  const isSelf = Boolean(uid && myId && uid === myId);

  const cachedProfile = uid ? getCachedUserProfile(uid) : null;
  const [profile, setProfile] = useState(() => ({
    id: uid,
    name: resolveSenderName(cachedProfile?.name || params.name),
    avatar: String(cachedProfile?.avatar || params.avatar || ""),
    role: String(cachedProfile?.role || params.role || ""),
    department: String(cachedProfile?.department || params.department || ""),
    designation: String(cachedProfile?.designation || params.designation || ""),
    email: String(cachedProfile?.email || params.email || ""),
  }));
  const [loading, setLoading] = useState(() => Boolean(uid && !cachedProfile));
  const [copied, setCopied] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [sharedMedia, setSharedMedia] = useState([]);

  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    getUserProfile(uid)
      .then((fresh) => {
        if (!active || !fresh) return;
        setProfile((prev) => ({
          ...prev,
          ...fresh,
          name: resolveSenderName(fresh.name || prev.name),
        }));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [uid]);

  useEffect(() => {
    if (!uid || isSelf) return undefined;
    const controller = new AbortController();
    fetchConversationFiles({
      type: "dm",
      conversationId: uid,
      tab: "media",
      page: 1,
      limit: 12,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        const list = (res?.items || [])
          .filter((it) => it?.isMedia && it?.url)
          .slice(0, 12);
        setSharedMedia(list);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [uid, isSelf]);

  const isAnyCallBusy =
    Boolean(isCallBusy) ||
    (groupCall?.status && groupCall.status !== "idle");

  const handleMessage = () => {
    if (!uid) return;
    navigation.navigate("Chat", {
      conversationId: uid,
      type: "dm",
      title: profile.name,
      avatar: profile.avatar,
    });
  };

  const handleCall = (callType) => {
    if (isAnyCallBusy) {
      showAlert({
        type: "info",
        title: "Call in progress",
        message: "You are already in an active call.",
      });
      return;
    }
    if (!uid || profile.name === "Unknown member") {
      showAlert({
        type: "warning",
        title: "Unavailable",
        message: "This user is no longer available for calls.",
      });
      return;
    }
    startCall({
      conversationId: uid,
      peerUser: {
        id: uid,
        name: profile.name,
        avatar: profile.avatar,
      },
      type: callType,
    });
  };

  const handleEmailPress = () => {
    if (!profile.email) return;
    Linking.openURL(`mailto:${profile.email}`).catch(() => {});
  };

  const handleCopyEmail = async () => {
    if (!profile.email) return;
    try {
      await Clipboard.setStringAsync(profile.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;
  const subParts = [profile.designation, profile.department]
    .map((s) => String(s || "").trim())
    .filter(Boolean);
  const subtitle = Array.from(new Set(subParts)).join(" · ");

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 20) + 24,
        }}
      >
        {/* Soft gradient-like banner using two stacked views with opacity */}
        <View style={[styles.banner, { paddingTop: topPad }]}>
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: theme.primary, opacity: 0.16 },
            ]}
          />
          <View
            style={[
              styles.bannerOverlay,
              { backgroundColor: theme.primary, opacity: 0.1 },
            ]}
          />
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={10}
            style={[
              styles.backBtn,
              { backgroundColor: theme.surface + "CC" },
            ]}
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={22} color={theme.text} />
          </Pressable>
        </View>

        <View style={styles.identitySection}>
          <View
            style={[
              styles.avatarRing,
              {
                borderColor: theme.background,
                backgroundColor: theme.background,
              },
            ]}
          >
            <Avatar
              src={profile.avatar}
              name={profile.name}
              size={120}
              onPress={profile.avatar ? () => setLightboxOpen(true) : undefined}
            />
          </View>

          <Text style={[styles.name, { color: theme.text }]}>
            {profile.name}
          </Text>

          {profile.role ? (
            <View
              style={[
                styles.roleChip,
                { backgroundColor: theme.accentSoft || theme.surfaceAlt },
              ]}
            >
              <Text style={[styles.roleText, { color: theme.primary }]}>
                {profile.role}
              </Text>
            </View>
          ) : loading ? (
            <SkeletonBlock
              width={96}
              height={24}
              borderRadius={12}
              style={{ marginTop: 8 }}
            />
          ) : null}

          {subtitle ? (
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {subtitle}
            </Text>
          ) : loading ? (
            <SkeletonBlock
              width={160}
              height={14}
              borderRadius={7}
              style={{ marginTop: 8 }}
            />
          ) : null}

          {!isSelf ? (
            <View style={styles.actionsRow}>
              <Pressable onPress={handleMessage} style={styles.actionCol}>
                <View
                  style={[
                    styles.roundBtn,
                    {
                      backgroundColor: theme.accentSoft || theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="chatbubble-outline"
                    size={21}
                    color={theme.primary}
                  />
                </View>
                <Text style={[styles.actionLabel, { color: theme.text }]}>
                  Message
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleCall("voice")}
                style={styles.actionCol}
              >
                <View
                  style={[
                    styles.roundBtn,
                    {
                      backgroundColor: theme.accentSoft || theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons name="call-outline" size={21} color={theme.primary} />
                </View>
                <Text style={[styles.actionLabel, { color: theme.text }]}>
                  Voice call
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleCall("video")}
                style={styles.actionCol}
              >
                <View
                  style={[
                    styles.roundBtn,
                    {
                      backgroundColor: theme.accentSoft || theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="videocam-outline"
                    size={21}
                    color={theme.primary}
                  />
                </View>
                <Text style={[styles.actionLabel, { color: theme.text }]}>
                  Video call
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {profile.email ? (
          <View style={styles.cardWrap}>
            <Pressable
              onPress={handleEmailPress}
              onLongPress={handleCopyEmail}
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Ionicons
                name="mail-outline"
                size={20}
                color={theme.primary}
              />
              <View style={styles.cardBody}>
                <Text style={[styles.cardLabel, { color: theme.textSecondary }]}>
                  Email
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.cardValue, { color: theme.text }]}
                >
                  {profile.email}
                </Text>
              </View>
              <Pressable
                onPress={handleCopyEmail}
                hitSlop={8}
                style={styles.copyBtn}
                accessibilityLabel="Copy email"
              >
                <Ionicons
                  name={copied ? "checkmark" : "copy-outline"}
                  size={18}
                  color={copied ? theme.success : theme.textSecondary}
                />
                {copied ? (
                  <Text style={[styles.copiedText, { color: theme.success }]}>
                    Copied
                  </Text>
                ) : null}
              </Pressable>
            </Pressable>
          </View>
        ) : loading ? (
          <View style={styles.cardWrap}>
            <SkeletonBlock width="100%" height={60} borderRadius={14} />
          </View>
        ) : null}

        {!isSelf && sharedMedia.length > 0 ? (
          <View style={styles.cardWrap}>
            <View
              style={[
                styles.mediaCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.mediaHeader}>
                <Text style={[styles.mediaTitle, { color: theme.text }]}>
                  Shared media
                </Text>
                <Pressable
                  onPress={() =>
                    navigation.navigate("ChatInfo", {
                      conversationId: uid,
                      type: "dm",
                      title: profile.name,
                      avatar: profile.avatar,
                    })
                  }
                  hitSlop={8}
                >
                  <Text style={[styles.viewAll, { color: theme.primary }]}>
                    View all
                  </Text>
                </Pressable>
              </View>
              <FlatList
                horizontal
                data={sharedMedia}
                keyExtractor={(item, idx) => String(item.id || idx)}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.mediaList}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() =>
                      navigation.navigate("MediaViewer", {
                        kind: item.mediaKind === "video" ? "video" : "image",
                        uri: item.url,
                        title: item.fileName || "Media",
                      })
                    }
                    style={[
                      styles.mediaThumbWrap,
                      { backgroundColor: theme.surfaceAlt },
                    ]}
                  >
                    <Image
                      source={{ uri: item.url }}
                      style={styles.mediaThumb}
                      resizeMode="cover"
                    />
                  </Pressable>
                )}
              />
            </View>
          </View>
        ) : null}
      </ScrollView>

      <Modal
        visible={lightboxOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxOpen(false)}
      >
        <Pressable
          onPress={() => setLightboxOpen(false)}
          style={styles.lightboxBackdrop}
        >
          {profile.avatar ? (
            <Image
              source={{ uri: profile.avatar }}
              style={styles.lightboxImg}
              resizeMode="contain"
            />
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  banner: {
    height: 132,
    paddingHorizontal: 16,
    overflow: "hidden",
  },
  bannerOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 60,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  identitySection: {
    alignItems: "center",
    paddingHorizontal: 20,
    marginTop: -60,
  },
  avatarRing: {
    borderRadius: 64,
    borderWidth: 4,
  },
  name: {
    fontSize: 24,
    fontWeight: "700",
    marginTop: 12,
    textAlign: "center",
  },
  roleChip: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  roleText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 13.5,
    marginTop: 6,
    textAlign: "center",
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 24,
    marginTop: 20,
  },
  actionCol: {
    alignItems: "center",
    gap: 6,
    minWidth: 68,
  },
  roundBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  cardWrap: {
    paddingHorizontal: 16,
    marginTop: 16,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
  },
  cardLabel: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  cardValue: {
    fontSize: 14.5,
    fontWeight: "600",
    marginTop: 2,
  },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    padding: 4,
  },
  copiedText: {
    fontSize: 12,
    fontWeight: "700",
  },
  mediaCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
  },
  mediaHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  mediaTitle: {
    fontSize: 14.5,
    fontWeight: "700",
  },
  viewAll: {
    fontSize: 13,
    fontWeight: "700",
  },
  mediaList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  mediaThumbWrap: {
    width: 72,
    height: 72,
    borderRadius: 10,
    overflow: "hidden",
  },
  mediaThumb: {
    width: 72,
    height: 72,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.9)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  lightboxImg: {
    width: "100%",
    height: "80%",
  },
});
