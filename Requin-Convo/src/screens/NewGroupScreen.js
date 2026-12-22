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
import {
  createGroup,
  MIN_GROUP_OTHER_MEMBERS,
} from "../api/groups";
import { invalidateConversationsCache } from "../utils/cache";
import { toId } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";
import MemberPicker from "../components/MemberPicker";

export default function NewGroupScreen({ navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState(1);
  const [selectedIds, setSelectedIds] = useState([]);
  const [chatName, setChatName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const canProceed = selectedIds.length >= MIN_GROUP_OTHER_MEMBERS;
  const trimmedName = chatName.trim();
  const canCreate = Boolean(trimmedName) && canProceed && !submitting;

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
      const { group, message } = await createGroup({
        chatName: trimmedName,
        memberIds: selectedIds,
        groupAdmin: user?._id,
      });

      invalidateConversationsCache(user?.orgId, user?._id);
      DeviceEventEmitter.emit("rq-conversations-changed");

      const newId = toId(group?._id || group?.id);
      showAlert({
        type: "success",
        title: "Group created",
        message: message || "Group chat created successfully.",
      });

      if (newId) {
        navigation.replace("Chat", {
          conversationId: newId,
          type: "group",
          title: group?.chatName || trimmedName,
          avatar: group?.profilePic || "",
        });
      } else {
        navigation.goBack();
      }
    } catch (err) {
      const status = err?.response?.status;
      showAlert({
        type: "danger",
        title: status === 403 ? "Permission denied" : "Could not create group",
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
        title={step === 1 ? "New group" : "Group details"}
        subtitle={
          step === 1
            ? `${selectedIds.length} selected (min ${MIN_GROUP_OTHER_MEMBERS})`
            : `${selectedIds.length + 1} members`
        }
        onBack={handleBack}
      />

      {step === 1 ? (
        <View style={styles.flex}>
          <MemberPicker
            userId={user?._id}
            selectedIds={selectedIds}
            onChangeSelected={setSelectedIds}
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
            <Text style={[styles.hint, { color: theme.textSecondary }]}>
              Select at least {MIN_GROUP_OTHER_MEMBERS} people
            </Text>
            <Pressable
              onPress={() => canProceed && setStep(2)}
              disabled={!canProceed}
              style={[
                styles.roundBtn,
                {
                  backgroundColor: canProceed ? theme.primary : theme.surfaceAlt,
                },
              ]}
              accessibilityLabel="Next"
            >
              <Ionicons
                name="arrow-forward"
                size={22}
                color={canProceed ? "#FFFFFF" : theme.textSecondary}
              />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.detailsBody}>
          <View
            style={[
              styles.nameCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.groupIconCircle,
                { backgroundColor: theme.primary },
              ]}
            >
              <Ionicons name="people-outline" size={28} color="#FFFFFF" />
            </View>
            <TextInput
              value={chatName}
              onChangeText={setChatName}
              placeholder="Group name (required)"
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

          <View
            style={[
              styles.summaryCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.summaryTitle, { color: theme.textSecondary }]}>
              MEMBERS
            </Text>
            <Text style={[styles.summaryText, { color: theme.text }]}>
              You + {selectedIds.length} selected{" "}
              {selectedIds.length === 1 ? "person" : "people"}
            </Text>
          </View>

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
              accessibilityLabel="Create group"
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
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  hint: {
    fontSize: 13,
  },
  roundBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
  detailsBody: {
    flex: 1,
    padding: 16,
    gap: 16,
  },
  nameCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  groupIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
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
  summaryCard: {
    padding: 16,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  summaryTitle: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  summaryText: {
    fontSize: 14,
    fontWeight: "600",
  },
  createBtnWrap: {
    alignItems: "flex-end",
    marginTop: 8,
  },
  createRoundBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
});
