import React, { useEffect } from "react";
import {
  BackHandler,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { isWebRTCAvailable } from "../calls/webrtcPolyfill";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useGroupCall } from "../calls/GroupCallContext";
import Avatar from "../components/Avatar";

let RTCView = null;
if (isWebRTCAvailable) {
  try {
    RTCView = require("react-native-webrtc")?.RTCView || null;
  } catch {
    RTCView = null;
  }
}

function formatDuration(seconds = 0) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function GroupCallScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { theme } = useTheme();
  const {
    groupCall,
    leaveGroupCall,
    toggleMute,
    toggleCamera,
    flipCamera,
    toggleSpeaker,
    minimizeGroupCall,
  } = useGroupCall();

  const {
    status,
    type,
    groupName,
    participants,
    durationSec,
    muted,
    cameraOff,
    speaker,
    isFrontCamera,
  } = groupCall;

  const isVideo = type === "video";
  const list = Array.from(participants?.values?.() || []);
  const count = list.length;

  useEffect(() => {
    if (status === "idle" && navigation?.canGoBack?.()) {
      navigation.goBack();
    }
  }, [status, navigation]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (status === "idle") return false;
      minimizeGroupCall();
      return true;
    });
    return () => sub.remove();
  }, [status, minimizeGroupCall]);

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;
  const bottomPad = Math.max(insets.bottom, 16) + 12;

  const tileBasis =
    count <= 1
      ? "100%"
      : count === 2
      ? "100%"
      : "48%";
  const tileHeight =
    count <= 1
      ? "100%"
      : count === 2
      ? "48%"
      : count <= 4
      ? "48%"
      : "31.5%";

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar
        style={theme.statusBarStyle}
        backgroundColor={theme.header}
        translucent
      />

      <View
        style={[
          styles.topBar,
          {
            paddingTop: topPad,
            backgroundColor: theme.header,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <Pressable
          onPress={minimizeGroupCall}
          hitSlop={10}
          style={styles.minBtn}
          accessibilityLabel="Minimize group call"
        >
          <Ionicons name="chevron-down" size={24} color={theme.headerText} />
        </Pressable>

        <View style={styles.headerTextWrap}>
          <Text
            numberOfLines={1}
            style={[styles.headerTitle, { color: theme.headerText }]}
          >
            {groupName || "Group Call"}
          </Text>
          <Text style={[styles.headerSub, { color: theme.textSecondary }]}>
            {formatDuration(durationSec)} · {count}{" "}
            {count === 1 ? "person" : "people"}
          </Text>
        </View>

        <View style={styles.minBtn} />
      </View>

      <View style={styles.grid}>
        {list.map((p) => {
          const isSelf = String(p.userId) === String(user?._id || "");
          const hasVideo =
            isVideo &&
            Boolean(p.stream) &&
            !p.cameraOff &&
            (p.stream.getVideoTracks?.() || []).some(
              (t) => t.enabled !== false && t.readyState === "live"
            );

          return (
            <View
              key={p.userId}
              style={[
                styles.tile,
                {
                  width: tileBasis,
                  height: tileHeight,
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              {RTCView && hasVideo ? (
                <RTCView
                  streamURL={p.stream.toURL()}
                  objectFit="cover"
                  mirror={isSelf ? isFrontCamera : false}
                  style={StyleSheet.absoluteFill}
                />
              ) : (
                <Avatar src={p.avatar} name={p.name} size="lg" />
              )}

              <View style={styles.tileFooter}>
                <View
                  style={[
                    styles.namePill,
                    { backgroundColor: "rgba(0,0,0,0.55)" },
                  ]}
                >
                  <Text numberOfLines={1} style={styles.tileName}>
                    {isSelf ? "You" : p.name}
                  </Text>
                </View>
                {p.muted ? (
                  <View
                    style={[
                      styles.micBadge,
                      { backgroundColor: theme.danger },
                    ]}
                  >
                    <Ionicons name="mic-off" size={12} color="#FFFFFF" />
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>

      <View
        style={[
          styles.controls,
          {
            paddingBottom: bottomPad,
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
          },
        ]}
      >
        <Pressable
          onPress={toggleMute}
          style={[
            styles.ctrlBtn,
            { backgroundColor: muted ? theme.danger : theme.surfaceAlt },
          ]}
        >
          <Ionicons
            name={muted ? "mic-off" : "mic"}
            size={22}
            color={muted ? "#FFFFFF" : theme.text}
          />
        </Pressable>

        <Pressable
          onPress={toggleSpeaker}
          style={[
            styles.ctrlBtn,
            { backgroundColor: speaker ? theme.primary : theme.surfaceAlt },
          ]}
        >
          <Ionicons
            name={speaker ? "volume-high" : "volume-medium-outline"}
            size={22}
            color={speaker ? "#FFFFFF" : theme.text}
          />
        </Pressable>

        {isVideo ? (
          <>
            <Pressable
              onPress={toggleCamera}
              style={[
                styles.ctrlBtn,
                { backgroundColor: cameraOff ? theme.danger : theme.surfaceAlt },
              ]}
            >
              <Ionicons
                name={cameraOff ? "videocam-off" : "videocam"}
                size={22}
                color={cameraOff ? "#FFFFFF" : theme.text}
              />
            </Pressable>
            <Pressable
              onPress={flipCamera}
              style={[styles.ctrlBtn, { backgroundColor: theme.surfaceAlt }]}
            >
              <Ionicons name="camera-reverse-outline" size={22} color={theme.text} />
            </Pressable>
          </>
        ) : null}

        <Pressable
          onPress={leaveGroupCall}
          style={[styles.ctrlBtn, { backgroundColor: theme.danger }]}
          accessibilityLabel="Leave group call"
        >
          <Ionicons
            name="call-outline"
            size={22}
            color="#FFFFFF"
            style={{ transform: [{ rotate: "135deg" }] }}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  minBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTextWrap: {
    flex: 1,
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  headerSub: {
    fontSize: 12,
    marginTop: 1,
  },
  grid: {
    flex: 1,
    padding: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignContent: "space-between",
    gap: 8,
  },
  tile: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  tileFooter: {
    position: "absolute",
    left: 8,
    right: 8,
    bottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  namePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    maxWidth: "80%",
  },
  tileName: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },
  micBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
    paddingTop: 14,
    paddingHorizontal: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  ctrlBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
});
