import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Dimensions,
  Image,
  PanResponder,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { isWebRTCAvailable } from "../calls/webrtcPolyfill";

let RTCView = null;
if (isWebRTCAvailable) {
  try {
    RTCView = require("react-native-webrtc")?.RTCView || null;
  } catch {
    RTCView = null;
  }
}
import { useTheme } from "../theme/theme";
import { useCall } from "../calls/CallContext";
import Avatar from "../components/Avatar";

function formatDuration(seconds = 0) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function CallScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const {
    callState,
    endCall,
    toggleMute,
    toggleSpeaker,
    toggleCamera,
    flipCamera,
    minimizeCall,
  } = useCall();

  const {
    state,
    type,
    peerUser,
    muted,
    speaker,
    cameraOff,
    remoteMuted,
    remoteCameraOff,
    isFrontCamera,
    durationSec,
    errorMessage,
    statusDetail,
    localStream,
    remoteStream,
  } = callState;

  const isVideo = type === "video";
  const [controlsVisible, setControlsVisible] = useState(true);
  const [swappedPip, setSwappedPip] = useState(false);
  const [, setTrackTick] = useState(0);
  const hideTimerRef = useRef(null);

  const ringAnim1 = useRef(new Animated.Value(0)).current;
  const ringAnim2 = useRef(new Animated.Value(0)).current;
  const isRingingOrCalling = state === "outgoing" || state === "ringing";

  useEffect(() => {
    if (isVideo || !isRingingOrCalling) {
      ringAnim1.setValue(0);
      ringAnim2.setValue(0);
      return undefined;
    }
    const loop1 = Animated.loop(
      Animated.timing(ringAnim1, {
        toValue: 1,
        duration: 1800,
        useNativeDriver: true,
      })
    );
    const loop2 = Animated.loop(
      Animated.sequence([
        Animated.delay(650),
        Animated.timing(ringAnim2, {
          toValue: 1,
          duration: 1800,
          useNativeDriver: true,
        }),
      ])
    );
    loop1.start();
    loop2.start();
    return () => {
      loop1.stop();
      loop2.stop();
    };
  }, [isVideo, isRingingOrCalling, ringAnim1, ringAnim2]);

  const { width: winW, height: winH } = Dimensions.get("window");
  const pipPan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const pipOffsetRef = useRef({ x: 0, y: 0 });
  const pipResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 5 || Math.abs(g.dy) > 5,
      onPanResponderGrant: () => {
        pipPan.setOffset(pipOffsetRef.current);
        pipPan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event(
        [null, { dx: pipPan.x, dy: pipPan.y }],
        { useNativeDriver: false }
      ),
      onPanResponderRelease: (_, g) => {
        pipPan.flattenOffset();
        const curX = pipOffsetRef.current.x + g.dx;
        const curY = pipOffsetRef.current.y + g.dy;
        const minX = -(winW - 134);
        const maxX = 0;
        const minY = 0;
        const maxY = Math.max(0, winH - 360);
        const snapX = curX < minX / 2 ? minX : maxX;
        const snapY = curY > maxY / 2 ? maxY : minY;
        pipOffsetRef.current = { x: snapX, y: snapY };
        Animated.spring(pipPan, {
          toValue: { x: snapX, y: snapY },
          friction: 7,
          useNativeDriver: false,
        }).start();
      },
    })
  ).current;

  useEffect(() => {
    if (!remoteStream) return undefined;
    const bump = () => setTrackTick((t) => t + 1);
    const tracks = remoteStream.getVideoTracks?.() || [];
    tracks.forEach((t) => {
      t.addEventListener?.("mute", bump);
      t.addEventListener?.("unmute", bump);
      t.addEventListener?.("ended", bump);
    });
    return () => {
      tracks.forEach((t) => {
        t.removeEventListener?.("mute", bump);
        t.removeEventListener?.("unmute", bump);
        t.removeEventListener?.("ended", bump);
      });
    };
  }, [remoteStream]);

  useEffect(() => {
    if (state === "idle" && navigation?.canGoBack?.()) {
      navigation.goBack();
    }
  }, [state, navigation]);

  // Minimize on Android back button instead of ending
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (state === "idle" || state === "ended") {
        return false;
      }
      minimizeCall();
      return true;
    });
    return () => sub.remove();
  }, [state, minimizeCall]);

  // Auto-hide video controls after 4s when connected
  useEffect(() => {
    if (!isVideo || state !== "connected" || !controlsVisible) {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      return undefined;
    }
    hideTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
    }, 4000);
    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [isVideo, state, controlsVisible]);

  const statusText =
    state === "outgoing"
      ? statusDetail || "Calling..."
      : state === "ringing"
      ? "Ringing..."
      : state === "connecting"
      ? statusDetail || "Connecting..."
      : state === "connected"
      ? formatDuration(durationSec)
      : state === "ended"
      ? "Call ended"
      : state === "error"
      ? errorMessage || "Call unavailable"
      : "";

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0) + 10;
  const bottomPad = Math.max(insets.bottom, 20) + 16;

  if (isVideo) {
    const remoteHasVideo = Boolean(
      remoteStream &&
        !remoteCameraOff &&
        remoteStream
          .getVideoTracks?.()
          .some((t) => t.enabled !== false && !t.muted && t.readyState === "live")
    );
    const localHasVideo = Boolean(localStream && !cameraOff);
    const mainStream = swappedPip ? localStream : remoteStream;
    const mainHasVideo = swappedPip ? localHasVideo : remoteHasVideo;
    const pipStream = swappedPip ? remoteStream : localStream;
    const pipHasVideo = swappedPip ? remoteHasVideo : localHasVideo;

    return (
      <Pressable
        onPress={() => setControlsVisible((v) => !v)}
        style={[styles.videoRoot, { backgroundColor: theme.background }]}
      >
        {RTCView && mainStream && mainHasVideo ? (
          <RTCView
            streamURL={mainStream.toURL()}
            objectFit="cover"
            mirror={swappedPip ? isFrontCamera : false}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View style={styles.videoFallback}>
            <Avatar
              src={peerUser?.avatar || ""}
              name={peerUser?.name || "User"}
              size={116}
            />
            <Text style={[styles.name, { color: theme.text }]}>
              {peerUser?.name || "User"}
            </Text>
            <Text style={[styles.status, { color: theme.textSecondary }]}>
              {state === "connected" && (remoteCameraOff || remoteStream)
                ? "Camera off"
                : statusText}
            </Text>
          </View>
        )}

        {/* Camera-safe top bar */}
        {controlsVisible ? (
          <View
            style={[
              styles.videoTopBar,
              { paddingTop: topPad, backgroundColor: "rgba(0,0,0,0.45)" },
            ]}
          >
            <Pressable
              onPress={minimizeCall}
              hitSlop={8}
              style={styles.minBtn}
              accessibilityLabel="Minimize call"
            >
              <Ionicons name="chevron-down" size={24} color="#FFFFFF" />
            </Pressable>
            <View style={styles.videoTitleColLeft}>
              <View style={styles.nameRowLeft}>
                <Text numberOfLines={1} style={styles.videoName}>
                  {peerUser?.name || "User"}
                </Text>
                {state === "connected" && remoteMuted ? (
                  <View style={styles.remoteMuteBadge}>
                    <Ionicons name="mic-off" size={11} color="#FFFFFF" />
                  </View>
                ) : null}
              </View>
              <View style={styles.videoTimerPill}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  {state === "connecting" ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : null}
                  <Text style={styles.videoStatus}>
                    {statusText}
                    {state === "connected" && remoteMuted
                      ? ` · ${peerUser?.name || "User"} is muted`
                      : ""}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        ) : null}

        {/* Draggable PiP preview */}
        {RTCView && (pipStream || isVideo) ? (
          <Animated.View
            {...pipResponder.panHandlers}
            style={[
              styles.pipWrap,
              {
                top: topPad + 64,
                borderColor: "rgba(255,255,255,0.35)",
                backgroundColor: theme.surfaceAlt,
                transform: pipPan.getTranslateTransform(),
              },
            ]}
          >
            <Pressable
              onPress={() => setSwappedPip((s) => !s)}
              style={{ flex: 1 }}
              accessibilityLabel="Swap camera views"
            >
              {pipStream && pipHasVideo ? (
                <RTCView
                  streamURL={pipStream.toURL()}
                  objectFit="cover"
                  mirror={!swappedPip ? isFrontCamera : false}
                  zOrder={1}
                  style={styles.pipVideo}
                />
              ) : (
                <View style={styles.pipFallback}>
                  <Avatar
                    src={swappedPip ? peerUser?.avatar || "" : ""}
                    name={swappedPip ? peerUser?.name || "User" : "You"}
                    size={44}
                  />
                  <Text style={[styles.pipLabel, { color: theme.textSecondary }]}>
                    Camera off
                  </Text>
                </View>
              )}
            </Pressable>
          </Animated.View>
        ) : null}

        {/* Bottom video controls */}
        {controlsVisible ? (
          <View
            style={[
              styles.videoBottomWrap,
              { paddingBottom: bottomPad, backgroundColor: "rgba(0,0,0,0.45)" },
            ]}
          >
            {state === "connected" && muted ? (
              <View
                style={[
                  styles.mutedChip,
                  {
                    backgroundColor: "rgba(220, 38, 38, 0.2)",
                    borderColor: theme.danger,
                  },
                ]}
              >
                <Ionicons name="mic-off" size={12} color="#FCA5A5" />
                <Text style={styles.mutedChipText}>You are muted</Text>
              </View>
            ) : null}
            <View
              style={[
                styles.videoControlsBar,
                { backgroundColor: "rgba(17, 24, 39, 0.78)" },
              ]}
            >
              <Pressable
                onPress={toggleMute}
                disabled={state === "ended"}
                style={[
                  styles.vCtrlBtn,
                  {
                    backgroundColor: muted
                      ? theme.danger
                      : "rgba(255,255,255,0.16)",
                  },
                ]}
                accessibilityLabel={muted ? "Unmute" : "Mute"}
              >
                <Ionicons
                  name={muted ? "mic-off" : "mic"}
                  size={22}
                  color="#FFFFFF"
                />
              </Pressable>

              <Pressable
                onPress={toggleCamera}
                disabled={state === "ended"}
                style={[
                  styles.vCtrlBtn,
                  { backgroundColor: cameraOff ? "#FFFFFF" : "rgba(255,255,255,0.16)" },
                ]}
                accessibilityLabel={cameraOff ? "Turn camera on" : "Turn camera off"}
              >
                <Ionicons
                  name={cameraOff ? "videocam-off" : "videocam"}
                  size={22}
                  color={cameraOff ? "#111827" : "#FFFFFF"}
                />
              </Pressable>

              <Pressable
                onPress={flipCamera}
                disabled={state === "ended"}
                style={[
                  styles.vCtrlBtn,
                  { backgroundColor: "rgba(255,255,255,0.16)" },
                ]}
                accessibilityLabel="Flip camera"
              >
                <Ionicons name="camera-reverse" size={22} color="#FFFFFF" />
              </Pressable>

              <Pressable
                onPress={toggleSpeaker}
                disabled={state === "ended"}
                style={[
                  styles.vCtrlBtn,
                  { backgroundColor: speaker ? "#FFFFFF" : "rgba(255,255,255,0.16)" },
                ]}
                accessibilityLabel={speaker ? "Turn speaker off" : "Turn speaker on"}
              >
                <Ionicons
                  name={speaker ? "volume-high" : "volume-low"}
                  size={22}
                  color={speaker ? "#111827" : "#FFFFFF"}
                />
              </Pressable>

              <Pressable
                onPress={endCall}
                disabled={state === "ended"}
                style={[
                  styles.vEndBtn,
                  { backgroundColor: theme.danger },
                ]}
                accessibilityLabel="End call"
              >
                <Ionicons
                  name="call"
                  size={24}
                  color="#FFFFFF"
                  style={{ transform: [{ rotate: "135deg" }] }}
                />
              </Pressable>
            </View>
          </View>
        ) : null}
      </Pressable>
    );
  }

  // Voice call layout
  const ring1Scale = ringAnim1.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.48],
  });
  const ring1Opacity = ringAnim1.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 0],
  });
  const ring2Scale = ringAnim2.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.48],
  });
  const ring2Opacity = ringAnim2.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 0],
  });

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.chatBg,
          paddingTop: topPad,
          paddingBottom: bottomPad + 12,
        },
      ]}
    >
      {peerUser?.avatar ? (
        <Image
          source={{ uri: peerUser.avatar }}
          blurRadius={40}
          style={[StyleSheet.absoluteFill, { opacity: 0.35 }]}
          resizeMode="cover"
        />
      ) : null}

      <View style={styles.voiceTopRow}>
        <Pressable
          onPress={minimizeCall}
          hitSlop={8}
          style={[styles.voiceMinBtn, { backgroundColor: theme.surfaceAlt }]}
          accessibilityLabel="Minimize call"
        >
          <Ionicons name="chevron-down" size={22} color={theme.text} />
        </Pressable>
      </View>

      <View style={styles.center}>
        <View style={styles.avatarRingStage}>
          {isRingingOrCalling ? (
            <>
              <Animated.View
                style={[
                  styles.pulseRing,
                  {
                    borderColor: theme.primary,
                    opacity: ring1Opacity,
                    transform: [{ scale: ring1Scale }],
                  },
                ]}
              />
              <Animated.View
                style={[
                  styles.pulseRing,
                  {
                    borderColor: theme.primary,
                    opacity: ring2Opacity,
                    transform: [{ scale: ring2Scale }],
                  },
                ]}
              />
            </>
          ) : null}
          <View
            style={[
              styles.avatarWrap,
              {
                borderColor:
                  state === "connected" ? theme.primary : theme.accentSoft,
                backgroundColor: theme.surfaceAlt,
              },
            ]}
          >
            <Avatar
              src={peerUser?.avatar || ""}
              name={peerUser?.name || "User"}
              size={140}
            />
          </View>
        </View>

        <View style={styles.nameRow}>
          <Text numberOfLines={2} style={[styles.name, { color: theme.text }]}>
            {peerUser?.name || "User"}
          </Text>
          {state === "connected" && remoteMuted ? (
            <View
              style={[
                styles.remoteMuteBadge,
                { backgroundColor: "rgba(220, 38, 38, 0.16)" },
              ]}
            >
              <Ionicons name="mic-off" size={13} color={theme.danger} />
            </View>
          ) : null}
        </View>
        {state === "connected" ? (
          <View
            style={[
              styles.timerPill,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.status, { color: theme.primary }]}>
              {statusText}
            </Text>
          </View>
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
            {state === "connecting" ? (
              <ActivityIndicator size="small" color={theme.textSecondary} />
            ) : null}
            <Text style={[styles.status, { color: theme.textSecondary, marginTop: 0 }]}>
              {statusText}
            </Text>
          </View>
        )}
        {state === "connected" && (remoteMuted || muted) ? (
          <View style={styles.voiceStatusBadges}>
            {remoteMuted ? (
              <Text style={[styles.remoteMuteText, { color: theme.textSecondary }]}>
                {peerUser?.name || "User"} is muted
              </Text>
            ) : null}
            {muted ? (
              <View
                style={[
                  styles.mutedChip,
                  {
                    backgroundColor: "rgba(220, 38, 38, 0.14)",
                    borderColor: theme.danger,
                  },
                ]}
              >
                <Ionicons name="mic-off" size={12} color={theme.danger} />
                <Text style={[styles.mutedChipText, { color: theme.danger }]}>
                  You are muted
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.controlsCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.controlsRow}>
          <View style={styles.ctrlCol}>
            <Pressable
              onPress={toggleMute}
              disabled={state === "ended"}
              style={({ pressed }) => [
                styles.ctrlBtn,
                {
                  backgroundColor: muted ? theme.danger : theme.surfaceAlt,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
              accessibilityLabel={muted ? "Unmute" : "Mute"}
            >
              <Ionicons
                name={muted ? "mic-off" : "mic"}
                size={24}
                color={muted ? "#FFFFFF" : theme.text}
              />
            </Pressable>
            <Text style={[styles.ctrlLabel, { color: theme.textSecondary }]}>
              {muted ? "Unmute" : "Mute"}
            </Text>
          </View>

          <View style={styles.ctrlCol}>
            <Pressable
              onPress={toggleSpeaker}
              disabled={state === "ended"}
              style={({ pressed }) => [
                styles.ctrlBtn,
                {
                  backgroundColor: speaker ? theme.primary : theme.surfaceAlt,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
              accessibilityLabel={speaker ? "Turn speaker off" : "Turn speaker on"}
            >
              <Ionicons
                name={speaker ? "volume-high" : "volume-low"}
                size={24}
                color={speaker ? "#FFFFFF" : theme.text}
              />
            </Pressable>
            <Text style={[styles.ctrlLabel, { color: theme.textSecondary }]}>
              Speaker
            </Text>
          </View>
        </View>

        <View style={styles.endBtnCenter}>
          <Pressable
            onPress={endCall}
            disabled={state === "ended"}
            style={({ pressed }) => [
              styles.endBtn,
              {
                backgroundColor: theme.danger,
                opacity: pressed || state === "ended" ? 0.75 : 1,
              },
            ]}
            accessibilityLabel="End call"
          >
            <Ionicons
              name="call"
              size={28}
              color="#FFFFFF"
              style={{ transform: [{ rotate: "135deg" }] }}
            />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  voiceTopRow: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "flex-start",
  },
  voiceMinBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  center: {
    alignItems: "center",
    gap: 12,
  },
  avatarRingStage: {
    width: 170,
    height: 170,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  pulseRing: {
    position: "absolute",
    width: 152,
    height: 152,
    borderRadius: 76,
    borderWidth: 2.5,
  },
  avatarWrap: {
    padding: 6,
    borderRadius: 82,
    borderWidth: 4,
  },
  name: {
    fontSize: 28,
    fontWeight: "700",
    textAlign: "center",
  },
  timerPill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  status: {
    fontSize: 16,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  controlsCard: {
    width: "100%",
    maxWidth: 340,
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    opacity: 0.92,
    gap: 16,
  },
  controlsRow: {
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "center",
  },
  endBtnCenter: {
    alignItems: "center",
  },
  ctrlCol: {
    alignItems: "center",
    gap: 8,
  },
  ctrlBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  endBtn: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: "center",
    justifyContent: "center",
  },
  ctrlLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  videoRoot: {
    flex: 1,
  },
  videoFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 24,
  },
  videoTopBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  minBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  videoTitleColLeft: {
    flex: 1,
    alignItems: "flex-start",
    gap: 2,
  },
  nameRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  videoTimerPill: {
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  videoName: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "700",
  },
  videoStatus: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 12.5,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  pipWrap: {
    position: "absolute",
    right: 14,
    width: 106,
    height: 150,
    borderRadius: 16,
    borderWidth: 2,
    overflow: "hidden",
    zIndex: 15,
    elevation: 6,
  },
  pipVideo: {
    width: "100%",
    height: "100%",
  },
  pipFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  pipLabel: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    maxWidth: "90%",
  },
  remoteMuteBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(220, 38, 38, 0.75)",
    alignItems: "center",
    justifyContent: "center",
  },
  voiceStatusBadges: {
    alignItems: "center",
    gap: 6,
    marginTop: 2,
  },
  remoteMuteText: {
    fontSize: 12.5,
    fontWeight: "500",
  },
  mutedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  mutedChipText: {
    color: "#FCA5A5",
    fontSize: 12,
    fontWeight: "600",
  },
  videoBottomWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    alignItems: "center",
    paddingHorizontal: 16,
  },
  videoControlsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    width: "100%",
    maxWidth: 360,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 32,
  },
  vCtrlBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  vEndBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
});
