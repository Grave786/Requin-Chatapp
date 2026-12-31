import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from "react-native";
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from "expo-keep-awake";
import { useAuth } from "../auth/AuthContext";
import { useAlert } from "../components/AppAlert";
import apiClient from "../api/client";
import { fetchIceServers } from "../api/calls";
import {
  ensureSocketConnected,
  getSocket,
  onSocketChange,
  waitForSocketConnected,
} from "../socket/socket";
import {
  ensurePeerOpen,
  getMyPeerId,
  getPeer,
  onIncomingMediaCall,
} from "./peerClient";
import { isWebRTCAvailable } from "./webrtcPolyfill";
import {
  startRingback,
  startRingtone,
  stopAll as stopAllCallSounds,
} from "./sounds";
import { CALL_RING_TIMEOUT_MS } from "./constants";
import IncomingGroupCallModal from "../components/IncomingGroupCallModal";

const KEEP_AWAKE_TAG = "requin-group-call";

function getMediaDevices() {
  if (!isWebRTCAvailable) return null;
  try {
    return require("react-native-webrtc")?.mediaDevices || null;
  } catch {
    return null;
  }
}

let cachedInCallManager = null;
function getInCallManager() {
  if (cachedInCallManager) return cachedInCallManager;
  if (!NativeModules?.InCallManager) return null;
  try {
    const mod = require("react-native-incall-manager");
    cachedInCallManager = mod?.default || mod || null;
    return cachedInCallManager;
  } catch {
    return null;
  }
}

const INITIAL_GROUP_CALL = {
  status: "idle", // "idle" | "incoming" | "joining" | "connected"
  callId: "",
  type: "voice",
  chatId: "",
  groupName: "",
  starterName: "",
  participants: new Map(), // userId -> { userId, name, avatar, stream, muted, cameraOff, connected }
  startedAt: null,
  durationSec: 0,
  muted: false,
  cameraOff: false,
  speaker: false,
  isFrontCamera: true,
  isMinimized: false,
  localStream: null,
};

const GroupCallContext = createContext({
  groupCall: INITIAL_GROUP_CALL,
  groupBannerVisible: false,
  startGroupCall: async () => {},
  joinGroupCall: async () => {},
  declineGroupCall: () => {},
  leaveGroupCall: () => {},
  toggleMute: () => {},
  toggleCamera: () => {},
  flipCamera: () => {},
  toggleSpeaker: () => {},
  minimizeGroupCall: () => {},
  returnToGroupCall: () => {},
  checkGroupCallStatus: async () => ({ active: false }),
});

export function GroupCallProvider({
  navigationRef,
  isOneToOneCallBusy = false,
  children,
}) {
  const { user, token } = useAuth();
  const { showAlert, confirm } = useAlert();

  const [groupCall, setGroupCall] = useState(INITIAL_GROUP_CALL);

  const stateRef = useRef(INITIAL_GROUP_CALL);
  stateRef.current = groupCall;

  const isCallBusyRef = useRef(isOneToOneCallBusy);
  isCallBusyRef.current = isOneToOneCallBusy;

  const localStreamRef = useRef(null);
  const mediaCallsRef = useRef(new Map()); // userId -> MediaConnection
  const iceTimersRef = useRef(new Map()); // userId -> Timeout
  const durationTimerRef = useRef(null);
  const cleanupGuardRef = useRef(false);
  const inCallStartedRef = useRef(false);
  const [socketRev, setSocketRev] = useState(0);

  useEffect(() => {
    return onSocketChange(() => {
      setSocketRev((r) => r + 1);
    });
  }, []);
  const starterRingbackRef = useRef(false);

  const stopDurationTimer = useCallback(() => {
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
  }, []);

  const cleanupGroupCall = useCallback(() => {
    if (cleanupGuardRef.current) return;
    cleanupGuardRef.current = true;
    try {
      stopAllCallSounds();
      stopDurationTimer();
      starterRingbackRef.current = false;

      for (const timer of iceTimersRef.current.values()) {
        clearTimeout(timer);
      }
      iceTimersRef.current.clear();

      for (const mc of mediaCallsRef.current.values()) {
        try {
          mc.close();
        } catch {
          // ignore
        }
      }
      mediaCallsRef.current.clear();

      if (localStreamRef.current) {
        try {
          localStreamRef.current.getTracks?.().forEach((t) => t.stop?.());
        } catch {
          // ignore
        }
        localStreamRef.current = null;
      }

      if (inCallStartedRef.current) {
        inCallStartedRef.current = false;
        try {
          getInCallManager()?.setForceSpeakerphoneOn?.(false);
          getInCallManager()?.stop?.();
        } catch {
          // ignore
        }
      }

      try {
        deactivateKeepAwake(KEEP_AWAKE_TAG);
      } catch {
        // ignore
      }

      DeviceEventEmitter.emit("rq-group-call-active", false);
      setGroupCall({ ...INITIAL_GROUP_CALL, participants: new Map() });
    } finally {
      cleanupGuardRef.current = false;
    }
  }, [stopDurationTimer]);

  const removePeerConnection = useCallback((peerUid) => {
    const uid = String(peerUid || "");
    if (!uid) return;
    const timer = iceTimersRef.current.get(uid);
    if (timer) {
      clearTimeout(timer);
      iceTimersRef.current.delete(uid);
    }
    const mc = mediaCallsRef.current.get(uid);
    if (mc) {
      try {
        mc.close();
      } catch {
        // ignore
      }
      mediaCallsRef.current.delete(uid);
    }
    setGroupCall((prev) => {
      if (!prev.participants.has(uid)) return prev;
      const nextMap = new Map(prev.participants);
      const existing = nextMap.get(uid);
      if (existing?.stream) {
        try {
          existing.stream.getTracks?.().forEach((t) => t.stop?.());
        } catch {
          // ignore
        }
      }
      nextMap.delete(uid);
      return { ...prev, participants: nextMap };
    });
  }, []);

  const attachPeerMedia = useCallback(
    (peerUid, mediaCall) => {
      const uid = String(peerUid || "");
      if (!uid || !mediaCall) return;
      mediaCallsRef.current.set(uid, mediaCall);

      const pc = mediaCall.peerConnection;
      if (pc && typeof pc.addEventListener === "function") {
        const onState = () => {
          const ice = pc.iceConnectionState;
          const conn = pc.connectionState;
          if (ice === "failed" || conn === "failed") {
            removePeerConnection(uid);
            return;
          }
          if (ice === "disconnected" || conn === "disconnected") {
            if (!iceTimersRef.current.has(uid)) {
              const t = setTimeout(() => {
                iceTimersRef.current.delete(uid);
                if (
                  pc.iceConnectionState === "disconnected" ||
                  pc.connectionState === "disconnected"
                ) {
                  removePeerConnection(uid);
                }
              }, 8000);
              iceTimersRef.current.set(uid, t);
            }
            return;
          }
          if (ice === "connected" || ice === "completed" || conn === "connected") {
            const t = iceTimersRef.current.get(uid);
            if (t) {
              clearTimeout(t);
              iceTimersRef.current.delete(uid);
            }
          }
        };
        pc.addEventListener("iceconnectionstatechange", onState);
        pc.addEventListener("connectionstatechange", onState);
      }

      mediaCall.on("stream", (remoteStream) => {
        setGroupCall((prev) => {
          const nextMap = new Map(prev.participants);
          const cur = nextMap.get(uid) || {
            userId: uid,
            name: "Member",
            avatar: "",
            muted: false,
            cameraOff: prev.type !== "video",
          };
          nextMap.set(uid, { ...cur, stream: remoteStream, connected: true });
          return {
            ...prev,
            startedAt: prev.startedAt || new Date().toISOString(),
            participants: nextMap,
          };
        });
        if (!durationTimerRef.current) {
          durationTimerRef.current = setInterval(() => {
            setGroupCall((prev) => {
              if (prev.status !== "connected" || !prev.startedAt) return prev;
              return { ...prev, durationSec: prev.durationSec + 1 };
            });
          }, 1000);
        }
      });

      mediaCall.on("close", () => {
        removePeerConnection(uid);
      });

      mediaCall.on("error", () => {
        removePeerConnection(uid);
      });
    },
    [removePeerConnection]
  );

  const navigateToGroupCall = useCallback(() => {
    try {
      if (navigationRef?.isReady?.()) {
        const cur = navigationRef.getCurrentRoute?.()?.name;
        if (cur !== "GroupCall") {
          navigationRef.navigate("GroupCall");
        }
      }
    } catch {
      // ignore
    }
  }, [navigationRef]);

  const requestMediaPermissions = useCallback(
    async (isVideo) => {
      if (Platform.OS !== "android") return true;
      const perms = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
      if (isVideo) perms.push(PermissionsAndroid.PERMISSIONS.CAMERA);
      const res = await PermissionsAndroid.requestMultiple(perms);
      const audioOk =
        res[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] ===
        PermissionsAndroid.RESULTS.GRANTED;
      const camOk =
        !isVideo ||
        res[PermissionsAndroid.PERMISSIONS.CAMERA] ===
          PermissionsAndroid.RESULTS.GRANTED;
      if (!audioOk || !camOk) {
        showAlert({
          type: "warning",
          title: "Permission required",
          message: isVideo
            ? "Microphone and camera permissions are required for video calls."
            : "Microphone permission is required for voice calls.",
        });
        return false;
      }
      return true;
    },
    [showAlert]
  );

  const startDurationTicker = useCallback(() => {
    stopDurationTimer();
    durationTimerRef.current = setInterval(() => {
      setGroupCall((prev) => {
        if (prev.status !== "connected") return prev;
        return { ...prev, durationSec: prev.durationSec + 1 };
      });
    }, 1000);
  }, [stopDurationTimer]);

  // Logout cleanup
  useEffect(() => {
    if (!token || !user?._id) {
      cleanupGroupCall();
    }
  }, [token, user?._id, cleanupGroupCall]);

  // Socket + PeerJS incoming listeners
  useEffect(() => {
    const uid = String(user?._id || "");
    if (!uid || !token) return undefined;

    const unsubMedia = onIncomingMediaCall((incomingCall) => {
      const meta = incomingCall?.metadata || {};
      if (!meta.groupCallId) return;

      const cur = stateRef.current;
      const callerUid = String(incomingCall.peer || "").replace(/^rq-/, "").split("-")[0];
      if (
        cur.status !== "connected" ||
        String(cur.callId) !== String(meta.groupCallId) ||
        !cur.participants.has(callerUid) ||
        !localStreamRef.current
      ) {
        try {
          incomingCall.close();
        } catch {
          // ignore
        }
        return;
      }
      incomingCall.answer(localStreamRef.current);
      attachPeerMedia(callerUid, incomingCall);
    });

    const sock = getSocket();
    if (!sock) {
      return () => unsubMedia();
    }

    const onIncoming = (payload = {}) => {
      if (!payload?.callId || !payload?.chatId) return;
      if (isCallBusyRef.current || stateRef.current.status !== "idle") {
        return;
      }
      DeviceEventEmitter.emit("rq-group-call-active", true);
      setGroupCall({
        ...INITIAL_GROUP_CALL,
        status: "incoming",
        callId: String(payload.callId),
        type: payload.type === "video" ? "video" : "voice",
        chatId: String(payload.chatId),
        groupName: String(payload.groupName || "Group"),
        starterName: String(payload.starter?.name || "Someone"),
        participants: new Map(),
      });
      startRingtone();
    };

    const onParticipantJoined = ({ chatId, participant } = {}) => {
      const cur = stateRef.current;
      if (cur.status !== "connected" || String(cur.chatId) !== String(chatId)) {
        return;
      }
      if (starterRingbackRef.current) {
        starterRingbackRef.current = false;
        stopAllCallSounds();
      }
      const pUid = String(participant?.userId || "");
      if (!pUid || pUid === uid) return;
      setGroupCall((prev) => {
        if (prev.participants.has(pUid)) return prev;
        const nextMap = new Map(prev.participants);
        nextMap.set(pUid, {
          userId: pUid,
          name: String(participant.name || "Member"),
          avatar: String(participant.avatar || ""),
          muted: Boolean(participant.muted),
          cameraOff: Boolean(participant.cameraOff),
          stream: null,
          connected: false,
        });
        return { ...prev, participants: nextMap };
      });
    };

    const onParticipantLeft = ({ chatId, userId: leftUid } = {}) => {
      if (String(stateRef.current.chatId) !== String(chatId)) return;
      removePeerConnection(leftUid);
    };

    const onParticipantMedia = ({ chatId, userId: pUid, muted, cameraOff } = {}) => {
      if (String(stateRef.current.chatId) !== String(chatId)) return;
      const targetUid = String(pUid || "");
      setGroupCall((prev) => {
        const existing = prev.participants.get(targetUid);
        if (!existing) return prev;
        const nextMap = new Map(prev.participants);
        nextMap.set(targetUid, {
          ...existing,
          ...(typeof muted === "boolean" ? { muted } : {}),
          ...(typeof cameraOff === "boolean" ? { cameraOff } : {}),
        });
        return { ...prev, participants: nextMap };
      });
    };

    const onEnded = ({ chatId, callId } = {}) => {
      const cur = stateRef.current;
      if (
        cur.status !== "idle" &&
        (String(cur.chatId) === String(chatId) ||
          String(cur.callId) === String(callId))
      ) {
        cleanupGroupCall();
      }
    };

    const onError = ({ code } = {}) => {
      if (code === "FULL") {
        showAlert({
          type: "info",
          title: "Call is full",
          message: "This call is full.",
        });
      }
    };

    sock.on("group-call:incoming", onIncoming);
    sock.on("group-call:participant-joined", onParticipantJoined);
    sock.on("group-call:participant-left", onParticipantLeft);
    sock.on("group-call:participant-media", onParticipantMedia);
    sock.on("group-call:ended", onEnded);
    sock.on("group-call:error", onError);

    return () => {
      unsubMedia();
      sock.off("group-call:incoming", onIncoming);
      sock.off("group-call:participant-joined", onParticipantJoined);
      sock.off("group-call:participant-left", onParticipantLeft);
      sock.off("group-call:participant-media", onParticipantMedia);
      sock.off("group-call:ended", onEnded);
      sock.off("group-call:error", onError);
    };
  }, [user?._id, token, socketRev, attachPeerMedia, removePeerConnection, cleanupGroupCall, showAlert]);

  const setupLocalStreamAndPeer = useCallback(
    async (isVideo) => {
      const md = getMediaDevices();
      if (!isWebRTCAvailable || !md) {
        showAlert({
          type: "danger",
          title: "Calls unavailable",
          message: "WebRTC native module is not available in this build.",
        });
        return null;
      }
      const okPerm = await requestMediaPermissions(isVideo);
      if (!okPerm) return null;

      await fetchIceServers();
      ensureSocketConnected();
      await waitForSocketConnected(8000);
      await ensurePeerOpen(8000);

      const stream = await md.getUserMedia({
        audio: true,
        video: isVideo ? { facingMode: "user" } : false,
      });
      localStreamRef.current = stream;

      inCallStartedRef.current = true;
      try {
        getInCallManager()?.start?.({ media: isVideo ? "video" : "audio" });
        getInCallManager()?.setForceSpeakerphoneOn?.(isVideo);
      } catch {
        // ignore
      }
      try {
        await activateKeepAwakeAsync(KEEP_AWAKE_TAG);
      } catch {
        // ignore
      }

      return stream;
    },
    [requestMediaPermissions, showAlert]
  );

  const joinGroupCall = useCallback(
    async ({ chatId, type = "voice", groupName = "Group" } = {}) => {
      const curState = stateRef.current;
      const targetChatId = String(chatId || curState.chatId || "");
      const targetType = type || curState.type || "voice";
      const targetName = groupName || curState.groupName || "Group";
      const isVideo = targetType === "video";
      const uid = String(user?._id || "");
      if (!targetChatId || !uid) return;

      stopAllCallSounds();
      if (isCallBusyRef.current) {
        showAlert({
          type: "info",
          title: "Call in progress",
          message: "Finish your active call first.",
        });
        return;
      }

      DeviceEventEmitter.emit("rq-group-call-active", true);
      setGroupCall((prev) => ({
        ...prev,
        status: "joining",
        chatId: targetChatId,
        type: targetType,
        groupName: targetName,
      }));

      try {
        const stream = await setupLocalStreamAndPeer(isVideo);
        if (!stream) {
          cleanupGroupCall();
          return;
        }

        const sock = getSocket();
        const myPeerId = getMyPeerId() || `rq-${uid}`;
        sock?.emit("group-call:join", { chatId: targetChatId, peerId: myPeerId }, (ack) => {
          if (!ack?.ok) {
            cleanupGroupCall();
            showAlert({
              type: "danger",
              title: ack?.code === "FULL" ? "Call is full" : "Could not join",
              message:
                ack?.code === "FULL"
                  ? "This call is full."
                  : "Could not join the group call.",
            });
            return;
          }

          const nextMap = new Map();
          const existing = Array.isArray(ack.participants) ? ack.participants : [];
          for (const p of existing) {
            const pUid = String(p.userId || "");
            if (!pUid || pUid === uid) continue;
            nextMap.set(pUid, {
              userId: pUid,
              name: String(p.name || "Member"),
              avatar: String(p.avatar || ""),
              muted: Boolean(p.muted),
              cameraOff: Boolean(p.cameraOff),
              stream: null,
              connected: false,
            });
          }
          nextMap.set(uid, {
            userId: uid,
            name: user?.username || "You",
            avatar: user?.profilePicture || "",
            muted: false,
            cameraOff: !isVideo,
            stream,
            connected: true,
          });

          setGroupCall({
            ...INITIAL_GROUP_CALL,
            status: "connected",
            callId: String(ack.callId),
            type: targetType,
            chatId: targetChatId,
            groupName: targetName,
            participants: nextMap,
            startedAt: null,
            durationSec: 0,
            cameraOff: !isVideo,
            speaker: isVideo,
            localStream: stream,
          });
          navigateToGroupCall();

          const peer = getPeer();
          if (peer) {
            for (const p of existing) {
              const pUid = String(p.userId || "");
              if (!pUid || pUid === uid) continue;
              const mc = peer.call(p.peerId || `rq-${pUid}`, stream, {
                metadata: {
                  groupCallId: ack.callId,
                  chatId: targetChatId,
                  callType: targetType,
                },
              });
              if (mc) attachPeerMedia(pUid, mc);
            }
          }
        });
      } catch {
        cleanupGroupCall();
        showAlert({
          type: "danger",
          title: "Call failed",
          message: "Could not join the group call.",
        });
      }
    },
    [
      user?._id,
      user?.username,
      user?.profilePicture,
      setupLocalStreamAndPeer,
      cleanupGroupCall,
      showAlert,
      startDurationTicker,
      navigateToGroupCall,
      attachPeerMedia,
    ]
  );

  const startGroupCall = useCallback(
    async ({ chatId, type = "voice", groupName = "Group" } = {}) => {
      const uid = String(user?._id || "");
      const cid = String(chatId || "");
      if (!uid || !cid) return;

      if (isCallBusyRef.current || stateRef.current.status !== "idle") {
        showAlert({
          type: "info",
          title: "Call in progress",
          message: "Finish your active call first.",
        });
        return;
      }

      const isVideo = type === "video";
      DeviceEventEmitter.emit("rq-group-call-active", true);

      try {
        const stream = await setupLocalStreamAndPeer(isVideo);
        if (!stream) {
          cleanupGroupCall();
          return;
        }

        let callMessageId = null;
        try {
          const res = await apiClient.post(
            isVideo
              ? "/api/messages/start-group-video-call"
              : "/api/messages/start-group-call",
            {
              chatId: cid,
              sender: uid,
              message: isVideo ? "Group Video Call" : "Group Voice Call",
            }
          );
          callMessageId = res.data?.data?._id || null;
        } catch {
          // non-fatal
        }

        const sock = getSocket();
        const myPeerId = getMyPeerId() || `rq-${uid}`;
        sock?.emit(
          "group-call:start",
          {
            chatId: cid,
            type,
            peerId: myPeerId,
            ...(callMessageId ? { callMessageId } : {}),
          },
          async (ack) => {
            if (!ack?.ok) {
              cleanupGroupCall();
              if (ack?.code === "ALREADY_ACTIVE") {
                const wantJoin = await confirm({
                  title: "Call already active",
                  message: "A call is already running in this group. Join it?",
                  confirmText: "Join",
                });
                if (wantJoin) {
                  joinGroupCall({ chatId: cid, type, groupName });
                }
              } else {
                showAlert({
                  type: "danger",
                  title: "Could not start call",
                  message: "Unable to start group call.",
                });
              }
              return;
            }

            const nextMap = new Map();
            nextMap.set(uid, {
              userId: uid,
              name: user?.username || "You",
              avatar: user?.profilePicture || "",
              muted: false,
              cameraOff: !isVideo,
              stream,
              connected: true,
            });

            starterRingbackRef.current = true;
            startRingback();

            setGroupCall({
              ...INITIAL_GROUP_CALL,
              status: "connected",
              callId: String(ack.callId),
              type,
              chatId: cid,
              groupName,
              participants: nextMap,
              startedAt: null,
              durationSec: 0,
              cameraOff: !isVideo,
              speaker: isVideo,
              localStream: stream,
            });
            navigateToGroupCall();
          }
        );
      } catch {
        cleanupGroupCall();
        showAlert({
          type: "danger",
          title: "Call failed",
          message: "Could not start group call.",
        });
      }
    },
    [
      user?._id,
      user?.username,
      user?.profilePicture,
      setupLocalStreamAndPeer,
      cleanupGroupCall,
      confirm,
      joinGroupCall,
      showAlert,
      startDurationTicker,
      navigateToGroupCall,
    ]
  );

  const declineGroupCall = useCallback(
    ({ silent = false } = {}) => {
      const cur = stateRef.current;
      const cid = cur.chatId;
      cleanupGroupCall();
      if (!silent && cid) {
        getSocket()?.emit("group-call:decline", { chatId: cid });
      }
    },
    [cleanupGroupCall]
  );

  const leaveGroupCall = useCallback(() => {
    const cid = stateRef.current.chatId;
    if (cid) {
      getSocket()?.emit("group-call:leave", { chatId: cid });
    }
    cleanupGroupCall();
  }, [cleanupGroupCall]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    const cur = stateRef.current;
    if (!stream || !cur.chatId) return;
    const nextMuted = !cur.muted;
    stream.getAudioTracks?.().forEach((t) => {
      t.enabled = !nextMuted;
    });
    const uid = String(user?._id || "");
    setGroupCall((prev) => {
      const nextMap = new Map(prev.participants);
      const self = nextMap.get(uid);
      if (self) nextMap.set(uid, { ...self, muted: nextMuted });
      return { ...prev, muted: nextMuted, participants: nextMap };
    });
    getSocket()?.emit("group-call:media-state", {
      chatId: cur.chatId,
      muted: nextMuted,
      cameraOff: cur.cameraOff,
    });
  }, [user?._id]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    const cur = stateRef.current;
    if (!stream || !cur.chatId) return;
    const nextOff = !cur.cameraOff;
    stream.getVideoTracks?.().forEach((t) => {
      t.enabled = !nextOff;
    });
    const uid = String(user?._id || "");
    setGroupCall((prev) => {
      const nextMap = new Map(prev.participants);
      const self = nextMap.get(uid);
      if (self) nextMap.set(uid, { ...self, cameraOff: nextOff });
      return { ...prev, cameraOff: nextOff, participants: nextMap };
    });
    getSocket()?.emit("group-call:media-state", {
      chatId: cur.chatId,
      muted: cur.muted,
      cameraOff: nextOff,
    });
  }, [user?._id]);

  const flipCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const videoTrack = stream.getVideoTracks?.()[0];
    if (videoTrack && typeof videoTrack._switchCamera === "function") {
      videoTrack._switchCamera();
      setGroupCall((prev) => ({ ...prev, isFrontCamera: !prev.isFrontCamera }));
    }
  }, []);

  const toggleSpeaker = useCallback(() => {
    const next = !stateRef.current.speaker;
    try {
      getInCallManager()?.setForceSpeakerphoneOn?.(next);
    } catch {
      // ignore
    }
    setGroupCall((prev) => ({ ...prev, speaker: next }));
  }, []);

  const minimizeGroupCall = useCallback(() => {
    setGroupCall((prev) => ({ ...prev, isMinimized: true }));
    if (navigationRef?.canGoBack?.()) {
      navigationRef.goBack();
    }
  }, [navigationRef]);

  const returnToGroupCall = useCallback(() => {
    setGroupCall((prev) => ({ ...prev, isMinimized: false }));
    navigateToGroupCall();
  }, [navigateToGroupCall]);

  const checkGroupCallStatus = useCallback((chatId) => {
    return new Promise((resolve) => {
      const sock = getSocket();
      if (!sock?.connected || !chatId) {
        resolve({ active: false });
        return;
      }
      sock.emit("group-call:status", { chatId: String(chatId) }, (ack) => {
        resolve(ack || { active: false });
      });
    });
  }, []);

  const wasLockScreenEnabledRef = useRef(false);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const isActiveGroupCall =
      groupCall.status === "incoming" ||
      groupCall.status === "outgoing" ||
      groupCall.status === "connecting" ||
      groupCall.status === "connected";

    if (isActiveGroupCall) {
      wasLockScreenEnabledRef.current = true;
      NativeModules?.CallLockScreen?.setShowWhenLocked?.(true);
    } else if (wasLockScreenEnabledRef.current) {
      wasLockScreenEnabledRef.current = false;
      NativeModules?.CallLockScreen?.setShowWhenLocked?.(false);
    }
  }, [groupCall.status]);

  useEffect(() => {
    return () => {
      if (Platform.OS === "android" && wasLockScreenEnabledRef.current) {
        wasLockScreenEnabledRef.current = false;
        NativeModules?.CallLockScreen?.setShowWhenLocked?.(false);
      }
    };
  }, []);

  const groupBannerVisible =
    groupCall.status === "connected" && groupCall.isMinimized;

  return (
    <GroupCallContext.Provider
      value={{
        groupCall,
        groupBannerVisible,
        startGroupCall,
        joinGroupCall,
        declineGroupCall,
        leaveGroupCall,
        toggleMute,
        toggleCamera,
        flipCamera,
        toggleSpeaker,
        minimizeGroupCall,
        returnToGroupCall,
        checkGroupCallStatus,
      }}
    >
      {children}
      <IncomingGroupCallModal
        visible={groupCall.status === "incoming"}
        groupName={groupCall.groupName}
        starterName={groupCall.starterName}
        callType={groupCall.type}
        timeoutMs={CALL_RING_TIMEOUT_MS + 5000}
        onJoin={() =>
          joinGroupCall({
            chatId: groupCall.chatId,
            type: groupCall.type,
            groupName: groupCall.groupName,
          })
        }
        onDecline={() => declineGroupCall({ silent: false })}
        onTimeout={() => declineGroupCall({ silent: true })}
      />
    </GroupCallContext.Provider>
  );
}

export function useGroupCall() {
  return useContext(GroupCallContext);
}
