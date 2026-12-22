import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  DeviceEventEmitter,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import { createChannel } from "../api/groups";
import { getSocket } from "../socket/socket";
import { invalidateConversationsCache } from "../utils/cache";
import { toId } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";
import MemberPicker from "../components/MemberPicker";

export default function NewChannelScreen({ navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [privacy, setPrivacy] = useState("public");
  const [participantIds, setParticipantIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const trimmedName = name.trim();
  const canCreate = Boolean(trimmedName) && !submitting;

  const handleBack = () => {
    if (step === 2 && !submitting) {
      setStep(1);
      return;
    }
    navigation.goBack();
  };

  const handleCreate = async () => {
    if (!canCreate || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const { channel, message } = await createChannel({
        userId: user?._id,
        name: trimmedName,
        description,
        privacy,
        participantIds,
      });

      invalidateConversationsCache(user?.orgId, user?._id);
      DeviceEventEmitter.emit("rq-conversations-changed");

      const channelId = toId(channel?._id || channel?.id);
      const status = String(channel?.status || "").toLowerCase();

      if (status === "pending") {
        const sock = getSocket();
        sock?.emit("channel-approval-request", {
          channelId,
          channelName: trimmedName,
          createdBy: user?.username,
          creatorRole: user?.role,
        });
        showAlert({
          type: "info",
          title: "Approval requested",
          message:
            message || "Channel created! Awaiting admin approval.",
        });
        navigation.goBack();
        return;
      }

      showAlert({
        type: "success",
        title: "Channel created",
        message: message || "Channel created successfully.",
      });

      if (channelId) {
        navigation.replace("Chat", {
          conversationId: channelId,
          type: "channel",
          title: channel?.name || trimmedName,
          avatar: "",
        });
      } else {
        navigation.goBack();
      }
    } catch (err) {
      const status = err?.response?.status;
      showAlert({
        type: "danger",
        title: status === 403 ? "Permission denied" : "Could not create channel",
        message:
          err?.response?.data?.message ||
          err?.response?.data?.msg ||
          getFriendlyError(err),
      });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScreenHeader
        title={step === 1 ? "New channel" : "Add members (optional)"}
        subtitle={
          step === 2 ? `${participantIds.length} selected` : undefined
        }
        onBack={handleBack}
      />

      {step === 1 ? (
        <View style={styles.body}>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.titleRow}>
              <View
                style={[styles.iconCircle, { backgroundColor: theme.primary }]}
              >
                <Ionicons name="megaphone-outline" size={26} color="#FFFFFF" />
              </View>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Channel name (required)"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.nameInput,
                  { color: theme.text, borderBottomColor: theme.primary },
                ]}
                maxLength={80}
                autoFocus
                editable={!submitting}
              />
            </View>

            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Description (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.descInput,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
              multiline
              maxLength={300}
              editable={!submitting}
            />
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
              PRIVACY
            </Text>
            <View style={styles.privacyRow}>
              {[
                {
                  id: "public",
                  label: "Public",
                  icon: "globe-outline",
                  hint: "Visible to workspace",
                },
                {
                  id: "private",
                  label: "Private",
                  icon: "lock-closed-outline",
                  hint: "Invited members only",
                },
              ].map((opt) => {
                const active = privacy === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setPrivacy(opt.id)}
                    style={[
                      styles.privacyOpt,
                      {
                        backgroundColor: active
                          ? `${theme.primary}1A`
                          : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={18}
                      color={active ? theme.primary : theme.textSecondary}
                    />
                    <Text
                      style={[
                        styles.privacyLabel,
                        { color: active ? theme.primary : theme.text },
                      ]}
                    >
                      {opt.label}
                    </Text>
                    <Text
                      style={[
                        styles.privacyHint,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {opt.hint}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Pressable
            onPress={() => setStep(2)}
            style={[
              styles.membersBtn,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.membersLeft}>
              <Ionicons
                name="person-add-outline"
                size={20}
                color={theme.primary}
              />
              <Text style={[styles.membersText, { color: theme.text }]}>
                Initial members
              </Text>
            </View>
            <View style={styles.membersRight}>
              <Text style={[styles.membersCount, { color: theme.textSecondary }]}>
                {participantIds.length}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.textSecondary}
              />
            </View>
          </Pressable>

          <View style={styles.createBtnWrap}>
            <Pressable
              onPress={handleCreate}
              disabled={!canCreate}
              style={[
                styles.createRoundBtn,
                {
                  backgroundColor: canCreate ? theme.primary : theme.surfaceAlt,
                },
              ]}
              accessibilityLabel="Create channel"
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons
                  name="checkmark"
                  size={26}
                  color={canCreate ? "#FFFFFF" : theme.textSecondary}
                />
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.flex}>
          <MemberPicker
            userId={user?._id}
            selectedIds={participantIds}
            onChangeSelected={setParticipantIds}
          />
          <View
            style={[
              styles.footer,
              {
                backgroundColor: theme.surface,
                borderTopColor: theme.border,
                paddingBottom: Math.max(insets.bottom, 12),
              },
            ]}
          >
            <Text style={[styles.membersCount, { color: theme.textSecondary }]}>
              {participantIds.length} selected
            </Text>
            <Pressable
              onPress={() => setStep(1)}
              style={[styles.doneBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  body: {
    flex: 1,
    padding: 16,
    gap: 14,
  },
  card: {
    padding: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 14,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  nameInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    paddingVertical: 8,
    borderBottomWidth: 1.5,
  },
  descInput: {
    minHeight: 72,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    fontSize: 14,
    textAlignVertical: "top",
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  privacyRow: {
    flexDirection: "row",
    gap: 10,
  },
  privacyOpt: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  privacyLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  privacyHint: {
    fontSize: 11,
  },
  membersBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  membersLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  membersText: {
    fontSize: 15,
    fontWeight: "600",
  },
  membersRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  membersCount: {
    fontSize: 13,
  },
  createBtnWrap: {
    alignItems: "flex-end",
    marginTop: 6,
  },
  createRoundBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  doneBtn: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 20,
  },
  doneText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});
