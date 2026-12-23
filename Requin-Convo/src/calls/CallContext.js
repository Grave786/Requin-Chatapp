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
import {
  ensureSocketConnected,
  getSocket,
  onSocketChange,
  waitForSocketConnected,
} from "../socket/socket";
import { finalizeCallRecord, startCallRecord } from "../api/calls";
import {
  createPeer,
  destroyPeer,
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
import IncomingCallModal from "../components/IncomingCallModal";
import { GroupCallProvider } from "./GroupCallContext";
import { CALL_RING_TIMEOUT_MS } from "./constants";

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

const KEEP_AWAKE_TAG = "requin-active-call";
export { CALL_RING_TIMEOUT_MS };

const INITIAL_CALL_STATE = {
  state: "idle", // "idle" | "outgoing" | "ringing" | "incoming" | "connecting" | "connected" | "ended" | "error"
  type: "voice",
  peerUser: null, // { id, name, avatar }
  conversationId: "",
  startedAt: null,
  muted: false,
  speaker: false,
  cameraOff: false,
  remoteMuted: false,
  remoteCameraOff: false,
  isFrontCamera: true,
  isMinimized: false,
  durationSec: 0,
  errorMessage: "",
  localStream: null,
  remoteStream: null,
};

const CallContext = createContext({
  callState: INITIAL_CALL_STATE,
  callBannerVisible: false,
  isCallBusy: false,
  startCall: async () => {},
  acceptCall: async () => {},
  rejectCall: () => {},
  endCall: () => {},
  toggleMute: () => {},
  toggleSpeaker: () => {},
  toggleCamera: () => {},
  flipCamera: () => {},
  minimizeCall: () => {},
  returnToCall: () => {},
});

export function useCall() {
  return useContext(CallContext);
}

async function requestCallPermissions(callType = "voice") {
  if (Platform.OS !== "android") return { ok: true };
  if (callType === "video") {
    const res = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      PermissionsAndroid.PERMISSIONS.CAMERA,
    ]);
    const micOk =
      res[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] ===
      PermissionsAndroid.RESULTS.GRANTED;
    const camOk =
      res[PermissionsAndroid.PERMISSIONS.CAMERA] ===
      PermissionsAndroid.RESULTS.GRANTED;
    if (!micOk && !camOk) {
      return { ok: false, reason: "microphone and camera" };
    }
    if (!micOk) return { ok: false, reason: "microphone" };
    if (!camOk) return { ok: false, reason: "camera" };
    return { ok: true };
  }

  const granted = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    {
      title: "Microphone permission",
      message: "Requin Chat needs microphone access for voice calls.",
      buttonPositive: "Allow",
      buttonNegative: "Deny",
    }
  );
  return granted === PermissionsAndroid.RESULTS.GRANTED
    ? { ok: true }
    : { ok: false, reason: "microphone" };
}

function getMediaConstraints(callType = "voice") {
  if (callType === "video") {
    return {
      audio: true,
      video: {
        facingMode: "user",
        width: 640,
        height: 480,
        frameRate: 24,
      },
    };
  }
  return { audio: true, video: false };
}

export function CallProvider({ navigationRef, children }) {
  const { user, token } = useAuth();
  const { showAlert } = useAlert();

  const [callState, setCallState] = useState(INITIAL_CALL_STATE);
  const callStateRef = useRef(INITIAL_CALL_STATE);
  callStateRef.current = callState;

  const userRef = useRef(user);
  userRef.current = user;

  const tokenRef = useRef(token);
  tokenRef.current = token;

  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const activeMediaCallRef = useRef(null);
  const incomingMediaCallRef = useRef(null);
  const pendingAcceptRef = useRef(false);
  const activeCallMessageIdRef = useRef(null);
  const connectedAtRef = useRef(null);
  const finalizedRef = useRef(false);
  const endingGuardRef = useRef(false);

  const inviteAckTimerRef = useRef(null);
  const noAnswerTimerRef = useRef(null);
  const connectionTimerRef = useRef(null);
  const callRetryTimerRef = useRef(null);
  const durationTimerRef = useRef(null);
  const [socketRev, setSocketRev] = useState(0);

  useEffect(() => {
    return onSocketChange(() => {
      setSocketRev((r) => r + 1);
    });
  }, []);
  const endedTimerRef = useRef(null);
  const iceDisconnectTimerRef = useRef(null);
  const statsWatchdogRef = useRef(null);
  const lastInboundBytesRef = useRef(0);
  const staleStatsCountRef = useRef(0);
  const pendingEndEmitRef = useRef(null);
  const pendingEndTimerRef = useRef(null);
  const inCallStartedRef = useRef(false);
  const groupCallBusyRef = useRef(false);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener("rq-group-call-active", (active) => {
      groupCallBusyRef.current = Boolean(active);
    });
    return () => sub?.remove?.();
  }, []);

  const stopSounds = useCallback(() => {
    stopAllCallSounds();
  }, []);

  const clearAllTimers = useCallback(() => {
    if (inviteAckTimerRef.current) {
      clearTimeout(inviteAckTimerRef.current);
      inviteAckTimerRef.current = null;
    }
    if (noAnswerTimerRef.current) {
      clearTimeout(noAnswerTimerRef.current);
      noAnswerTimerRef.current = null;
    }
    if (connectionTimerRef.current) {
      clearTimeout(connectionTimerRef.current);
      connectionTimerRef.current = null;
    }
    if (callRetryTimerRef.current) {
      clearTimeout(callRetryTimerRef.current);
      callRetryTimerRef.current = null;
    }
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (endedTimerRef.current) {
      clearTimeout(endedTimerRef.current);
      endedTimerRef.current = null;
    }
    if (iceDisconnectTimerRef.current) {
      clearTimeout(iceDisconnectTimerRef.current);
      iceDisconnectTimerRef.current = null;
    }
    if (statsWatchdogRef.current) {
      clearInterval(statsWatchdogRef.current);
      statsWatchdogRef.current = null;
    }
  }, []);

  const stopMediaTracks = useCallback(() => {
    if (localStreamRef.current) {
      try {
        localStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      } catch {
        // ignore
      }
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
  }, []);

  const cleanupCall = useCallback(() => {
    if (endingGuardRef.current) return;
    endingGuardRef.current = true;
    try {
      stopSounds();
      clearAllTimers();
      pendingAcceptRef.current = false;
      activeCallMessageIdRef.current = null;
      connectedAtRef.current = null;
      lastInboundBytesRef.current = 0;
      staleStatsCountRef.current = 0;

      if (activeMediaCallRef.current) {
        try {
          activeMediaCallRef.current.close();
        } catch {
          // ignore
        }
        activeMediaCallRef.current = null;
      }
      if (incomingMediaCallRef.current) {
        try {
          incomingMediaCallRef.current.close();
        } catch {
          // ignore
        }
        incomingMediaCallRef.current = null;
      }

      stopMediaTracks();

      if (inCallStartedRef.current) {
        inCallStartedRef.current = false;
        const icm = getInCallManager();
        try {
          icm?.setForceSpeakerphoneOn?.(false);
          icm?.stop?.();
        } catch {
          // ignore
        }
      }

      try {
        deactivateKeepAwake(KEEP_AWAKE_TAG);
      } catch {
        // ignore
      }

      setCallState(INITIAL_CALL_STATE);
    } finally {
      endingGuardRef.current = false;
    }
  }, [stopSounds, clearAllTimers, stopMediaTracks]);

  const navigateToCall = useCallback(() => {
    try {
      if (navigationRef?.isReady?.()) {
        const cur = navigationRef.getCurrentRoute?.()?.name;
        if (cur !== "Call") {
          navigationRef.navigate("Call");
        }
      }
    } catch {
      // ignore
    }
  }, [navigationRef]);

  const showEndedAndCleanup = useCallback(() => {
    stopSounds();
    clearAllTimers();
    setCallState((prev) => ({ ...prev, state: "ended" }));
    endedTimerRef.current = setTimeout(() => {
      cleanupCall();
    }, 1000);
  }, [stopSounds, clearAllTimers, cleanupCall]);

  const emitEndWithRetry = useCallback((callType, toUsername) => {
    const fromUsername = userRef.current?.username || "";
    if (!toUsername) return;
    const event = callType === "video" ? "end-video-call" : "end-voice-call";
    const payload = { from: fromUsername, to: toUsername };
    const sock = getSocket();
    if (sock?.connected) {
      sock.emit(event, payload);
      return;
    }
    pendingEndEmitRef.current = { event, payload };
    if (pendingEndTimerRef.current) clearTimeout(pendingEndTimerRef.current);
    pendingEndTimerRef.current = setTimeout(() => {
      pendingEndTimerRef.current = null;
      const pending = pendingEndEmitRef.current;
      const s = getSocket();
      if (pending && s?.connected) {
        pendingEndEmitRef.current = null;
        s.emit(pending.event, pending.payload);
      }
    }, 1500);
  }, []);

  const finalizeActiveRecord = useCallback((status) => {
    const msgId = activeCallMessageIdRef.current;
    if (!msgId || finalizedRef.current) return;
    finalizedRef.current = true;
    activeCallMessageIdRef.current = null;
    const startedAt = connectedAtRef.current;
    connectedAtRef.current = null;
    const endedAt = new Date().toISOString();
    const durationSec =
      status === "completed" && startedAt
        ? Math.max(0, Math.round((Date.now() - Date.parse(startedAt)) / 1000))
        : 0;
    finalizeCallRecord(msgId, {
      status,
      startedAt,
      endedAt,
      durationSec,
    })
      .then((doc) => {
        if (doc?._id && doc?.call) {
          DeviceEventEmitter.emit("rq-call-updated", {
            messageId: doc._id,
            call: doc.call,
          });
        }
      })
      .catch(() => {});
  }, []);

  const emitMediaState = useCallback((toUsername, muted, cameraOff) => {
    const sock = getSocket();
    if (!toUsername || !sock?.connected) return;
    sock.emit("call-media-state", {
      to: toUsername,
      muted: Boolean(muted),
      cameraOff: Boolean(cameraOff),
    });
  }, []);

  const attachMediaCall = useCallback(
    (mediaCall, callTypeOverride = null) => {
      activeMediaCallRef.current = mediaCall;
      const pc = mediaCall.peerConnection;

      const failCall = () => {
        const c = callStateRef.current;
        if (c.state === "idle" || c.state === "ended") return;
        finalizeActiveRecord("failed");
        if (c.peerUser?.name) {
          emitEndWithRetry(c.type, c.peerUser.name);
        }
        showEndedAndCleanup();
      };

      if (pc && typeof pc.addEventListener === "function") {
        const onStateChange = () => {
          const ice = pc.iceConnectionState;
          const conn = pc.connectionState;
          if (ice === "failed" || conn === "failed") {
            failCall();
            return;
          }
          if (ice === "disconnected" || conn === "disconnected") {
            if (!iceDisconnectTimerRef.current) {
              iceDisconnectTimerRef.current = setTimeout(() => {
                iceDisconnectTimerRef.current = null;
                if (
                  callStateRef.current.state !== "idle" &&
                  (pc.iceConnectionState === "disconnected" ||
                    pc.connectionState === "disconnected")
                ) {
                  failCall();
                }
              }, 8000);
            }
            return;
          }
          if (
            ice === "connected" ||
            ice === "completed" ||
            conn === "connected"
          ) {
            if (iceDisconnectTimerRef.current) {
              clearTimeout(iceDisconnectTimerRef.current);
              iceDisconnectTimerRef.current = null;
            }
          }
        };
        pc.addEventListener("iceconnectionstatechange", onStateChange);
        pc.addEventListener("connectionstatechange", onStateChange);
      }

      mediaCall.on("stream", (stream) => {
        stopSounds();
        if (inviteAckTimerRef.current) {
          clearTimeout(inviteAckTimerRef.current);
          inviteAckTimerRef.current = null;
        }
        if (noAnswerTimerRef.current) {
          clearTimeout(noAnswerTimerRef.current);
          noAnswerTimerRef.current = null;
        }
        if (connectionTimerRef.current) {
          clearTimeout(connectionTimerRef.current);
          connectionTimerRef.current = null;
        }

        remoteStreamRef.current = stream;
        const effectiveType =
          callTypeOverride || callStateRef.current.type || "voice";
        const isVideo = effectiveType === "video";
        const nowIso = new Date().toISOString();
        if (!connectedAtRef.current) {
          connectedAtRef.current = nowIso;
        }

        if (!inCallStartedRef.current) {
          inCallStartedRef.current = true;
          const icm = getInCallManager();
          try {
            icm?.start?.({ media: isVideo ? "video" : "audio" });
            icm?.setForceSpeakerphoneOn?.(isVideo);
          } catch {
            // ignore
          }
        }

        setCallState((prev) => ({
          ...prev,
          state: "connected",
          startedAt: prev.startedAt || nowIso,
          speaker: isVideo,
          remoteStream: stream,
        }));

        const peerName = callStateRef.current.peerUser?.name;
        if (peerName) {
          emitMediaState(
            peerName,
            callStateRef.current.muted,
            callStateRef.current.cameraOff
          );
        }

        if (!durationTimerRef.current) {
          durationTimerRef.current = setInterval(() => {
            setCallState((prev) => ({
              ...prev,
              durationSec: prev.durationSec + 1,
            }));
          }, 1000);
        }

        if (
          pc &&
          typeof pc.getStats === "function" &&
          !statsWatchdogRef.current
        ) {
          lastInboundBytesRef.current = 0;
          staleStatsCountRef.current = 0;
          statsWatchdogRef.current = setInterval(async () => {
            if (callStateRef.current.state !== "connected") return;
            try {
              const stats = await pc.getStats();
              let inboundBytes = 0;
              stats.forEach((report) => {
                if (report.type === "inbound-rtp") {
                  inboundBytes += Number(report.bytesReceived || 0);
                }
              });
              if (inboundBytes > lastInboundBytesRef.current) {
                lastInboundBytesRef.current = inboundBytes;
                staleStatsCountRef.current = 0;
              } else {
                staleStatsCountRef.current += 1;
                if (staleStatsCountRef.current >= 3) {
                  failCall();
                }
              }
            } catch {
              // ignore transient getStats errors
            }
          }, 5000);
        }
      });

      mediaCall.on("close", () => {
        if (activeMediaCallRef.current !== mediaCall) return;
        if (
          callStateRef.current.state !== "idle" &&
          callStateRef.current.state !== "ended"
        ) {
          finalizeActiveRecord(connectedAtRef.current ? "completed" : "failed");
          showEndedAndCleanup();
        }
      });

      mediaCall.on("error", () => {
        if (activeMediaCallRef.current !== mediaCall) return;
        if (
          callStateRef.current.state !== "idle" &&
          callStateRef.current.state !== "ended"
        ) {
          finalizeActiveRecord(connectedAtRef.current ? "completed" : "failed");
          showEndedAndCleanup();
        }
      });
    },
    [
      stopSounds,
      showEndedAndCleanup,
      finalizeActiveRecord,
      emitEndWithRetry,
      emitMediaState,
    ]
  );

  useEffect(() => {
    const uid = user?._id;
    if (!uid || !token) {
      destroyPeer();
      return undefined;
    }
    if (isWebRTCAvailable) {
      createPeer(uid);
    }
    return undefined;
  }, [user?._id, token]);

  useEffect(() => {
    const uid = user?._id;
    const username = user?.username;
    if (!uid || !token) {
      if (callStateRef.current.state !== "idle") {
        const cur = callStateRef.current;
        if (cur.peerUser?.name) {
          emitEndWithRetry(cur.type, cur.peerUser.name);
        }
        finalizeActiveRecord(connectedAtRef.current ? "completed" : "cancelled");
        cleanupCall();
      }
      return undefined;
    }

    const unsubMedia = onIncomingMediaCall((incomingCall) => {
      const meta = incomingCall.metadata || {};
      if (meta.groupCallId) return;
      if (groupCallBusyRef.current) {
        try {
          incomingCall.close();
        } catch {
          // ignore
        }
        return;
      }
      const curState = callStateRef.current.state;
      if (
        curState !== "idle" &&
        curState !== "incoming" &&
        curState !== "connecting"
      ) {
        try {
          incomingCall.close();
        } catch {
          // ignore
        }
        return;
      }

      const type = meta.callType === "video" ? "video" : "voice";

      if (
        (curState === "connecting" || pendingAcceptRef.current) &&
        localStreamRef.current
      ) {
        pendingAcceptRef.current = false;
        incomingCall.answer(localStreamRef.current);
        attachMediaCall(incomingCall, type);
        return;
      }

      incomingMediaCallRef.current = incomingCall;
      if (curState === "idle") {
        finalizedRef.current = false;
        setCallState({
          ...INITIAL_CALL_STATE,
          state: "incoming",
          type,
          peerUser: {
            id: String(meta.callerId || ""),
            name: meta.callerName || "Incoming caller",
            avatar: meta.callerAvatar || "",
          },
        });
        startRingtone();
      }
    });

    const sock = getSocket();
    if (!sock) {
      return () => {
        unsubMedia();
      };
    }

    const onReconnectFlush = () => {
      if (pendingEndEmitRef.current) {
        const pending = pendingEndEmitRef.current;
        pendingEndEmitRef.current = null;
        if (pendingEndTimerRef.current) {
          clearTimeout(pendingEndTimerRef.current);
          pendingEndTimerRef.current = null;
        }
        sock.emit(pending.event, pending.payload);
      }
    };

    const handleIncomingInvite = (type) => (payload = {}) => {
      const fromName = payload?.from;
      if (!fromName) return;
      if (groupCallBusyRef.current) {
        sock.emit("call-busy", { to: fromName, from: username });
        return;
      }
      const cur = callStateRef.current;

      if (cur.state !== "idle") {
        const sameIncoming =
          cur.state === "incoming" &&
          String(cur.peerUser?.name || "").trim().toLowerCase() ===
            String(fromName).trim().toLowerCase();
        if (!sameIncoming) {
          sock.emit("call-busy", { to: fromName, from: username });
        }
        return;
      }

      finalizedRef.current = false;
      activeCallMessageIdRef.current = payload?.callMessageId || null;
      setCallState({
        ...INITIAL_CALL_STATE,
        state: "incoming",
        type,
        peerUser: {
          id: String(payload?.callerId || ""),
          name: fromName,
          avatar: payload?.profilePicture || "",
        },
      });
      startRingtone();
    };

    const onVoiceInvite = handleIncomingInvite("voice");
    const onVideoInvite = handleIncomingInvite("video");

    const onRemoteAccepted = ({ peerId } = {}) => {
      const cur = callStateRef.current;
      if (cur.state !== "outgoing" && cur.state !== "ringing") return;
      stopSounds();
      if (inviteAckTimerRef.current) {
        clearTimeout(inviteAckTimerRef.current);
        inviteAckTimerRef.current = null;
      }
      if (noAnswerTimerRef.current) {
        clearTimeout(noAnswerTimerRef.current);
        noAnswerTimerRef.current = null;
      }
      setCallState((prev) => ({ ...prev, state: "connecting" }));

      if (!connectionTimerRef.current) {
        connectionTimerRef.current = setTimeout(() => {
          const c = callStateRef.current;
          if (c.state !== "connected" && c.state !== "idle") {
            finalizeActiveRecord("failed");
            if (c.peerUser?.name) {
              emitEndWithRetry(c.type, c.peerUser.name);
            }
            showEndedAndCleanup();
          }
        }, 20000);
      }

      const peer = getPeer();
      const targetPeerId =
        typeof peerId === "string" && peerId.trim()
          ? peerId.trim()
          : cur.peerUser?.id
          ? `rq-${cur.peerUser.id}`
          : "";

      const placeMediaCall = () => {
        if (!peer || peer.destroyed || !targetPeerId || !localStreamRef.current) return;
        const mediaCall = peer.call(targetPeerId, localStreamRef.current, {
          metadata: {
            callType: cur.type,
            callerId: uid,
            callerName: username || "",
            callerAvatar: userRef.current?.profilePicture || "",
          },
        });
        if (mediaCall) {
          attachMediaCall(mediaCall, cur.type);
        }
      };

      if (!activeMediaCallRef.current && peer && targetPeerId && localStreamRef.current) {
        placeMediaCall();
        if (callRetryTimerRef.current) {
          clearTimeout(callRetryTimerRef.current);
        }
        callRetryTimerRef.current = setTimeout(() => {
          callRetryTimerRef.current = null;
          if (callStateRef.current.state !== "connecting") return;
          const existing = activeMediaCallRef.current;
          const pc = existing?.peerConnection;
          const connected =
            pc &&
            (pc.iceConnectionState === "connected" ||
              pc.iceConnectionState === "completed" ||
              pc.connectionState === "connected");
          if (!connected) {
            if (existing) {
              activeMediaCallRef.current = null;
              try {
                existing.close();
              } catch {
                // ignore
              }
            }
            placeMediaCall();
          }
        }, 2000);
      }
    };

    const onCallHandledElsewhere = (payload = {}) => {
      const cur = callStateRef.current;
      if (cur.state !== "incoming") return;
      const fromVal = String(payload?.from || "").trim();
      if (
        fromVal &&
        cur.peerUser?.id &&
        String(cur.peerUser.id) !== fromVal &&
        String(cur.peerUser.name || "") !== fromVal
      ) {
        return;
      }
      cleanupCall();
      showAlert({
        type: "info",
        title: "Call handled",
        message:
          payload?.by === "rejected"
            ? "Declined on another device"
            : "Answered on another device",
      });
    };

    const onCallBusy = () => {
      const cur = callStateRef.current;
      if (cur.state === "outgoing" || cur.state === "ringing") {
        finalizeActiveRecord("missed");
        cleanupCall();
        showAlert({
          type: "info",
          title: "User is busy",
          message: "User is busy on another call.",
        });
      }
    };

    const onRemoteRejected = () => {
      const cur = callStateRef.current;
      if (
        cur.state === "outgoing" ||
        cur.state === "ringing" ||
        cur.state === "connecting"
      ) {
        finalizeActiveRecord("declined");
        showEndedAndCleanup();
      }
    };

    const onRemoteEnded = () => {
      const cur = callStateRef.current;
      if (cur.state !== "idle" && cur.state !== "ended") {
        finalizeActiveRecord(connectedAtRef.current ? "completed" : "missed");
        showEndedAndCleanup();
      }
    };

    const onCallMediaState = (payload = {}) => {
      const cur = callStateRef.current;
      if (cur.state === "idle") return;
      if (
        cur.peerUser?.name &&
        payload?.from &&
        String(payload.from).trim().toLowerCase() !==
          String(cur.peerUser.name).trim().toLowerCase()
      ) {
        return;
      }
      setCallState((prev) => ({
        ...prev,
        ...(typeof payload?.muted === "boolean"
          ? { remoteMuted: payload.muted }
          : {}),
        ...(typeof payload?.cameraOff === "boolean"
          ? { remoteCameraOff: payload.cameraOff }
          : {}),
      }));
    };

    const onCallRinging = (payload = {}) => {
      const cur = callStateRef.current;
      if (cur.state !== "outgoing") return;
      const peerId = String(cur.peerUser?.id || "");
      const fromId = String(payload?.from || "");
      if (peerId && fromId && peerId !== fromId) return;
      setCallState((prev) => ({ ...prev, state: "ringing" }));
      startRingback();
    };

    sock.on("connect", onReconnectFlush);
    sock.on("incoming-voice-call", onVoiceInvite);
    sock.on("incoming-video-call", onVideoInvite);
    sock.on("voice-call-accepted", onRemoteAccepted);
    sock.on("accept-video-call", onRemoteAccepted);
    sock.on("call-busy", onCallBusy);
    sock.on("voice-call-rejected", onRemoteRejected);
    sock.on("video-call-rejected", onRemoteRejected);
    sock.on("voice-call-ended", onRemoteEnded);
    sock.on("Video-call-ended", onRemoteEnded);
    sock.on("call-media-state", onCallMediaState);
    sock.on("call-ringing", onCallRinging);
    sock.on("call-handled-elsewhere", onCallHandledElsewhere);

    return () => {
      unsubMedia();
      sock.off("connect", onReconnectFlush);
      sock.off("incoming-voice-call", onVoiceInvite);
      sock.off("incoming-video-call", onVideoInvite);
      sock.off("voice-call-accepted", onRemoteAccepted);
      sock.off("accept-video-call", onRemoteAccepted);
      sock.off("call-busy", onCallBusy);
      sock.off("voice-call-rejected", onRemoteRejected);
      sock.off("video-call-rejected", onRemoteRejected);
      sock.off("voice-call-ended", onRemoteEnded);
      sock.off("Video-call-ended", onRemoteEnded);
      sock.off("call-media-state", onCallMediaState);
      sock.off("call-ringing", onCallRinging);
      sock.off("call-handled-elsewhere", onCallHandledElsewhere);
    };
  }, [
    user?._id,
    user?.username,
    token,
    socketRev,
    attachMediaCall,
    cleanupCall,
    emitEndWithRetry,
    finalizeActiveRecord,
    showAlert,
    showEndedAndCleanup,
    stopSounds,
  ]);

  const startCall = useCallback(
    async ({ conversationId = "", peerUser, type = "voice" } = {}) => {
      const curUser = userRef.current;
      const activeToken = tokenRef.current;
      if (!curUser?._id || !peerUser?.id || !peerUser?.name) return;

      if (!isWebRTCAvailable) {
        showAlert({
          type: "warning",
          title: "Calls require a dev build",
          message:
            "WebRTC native module is not available in this runtime. Use a custom dev build (expo run:android / eas build) to place calls.",
        });
        return;
      }

      if (callStateRef.current.state !== "idle") {
        showAlert({
          type: "info",
          title: "Call in progress",
          message: "You are already in a call.",
        });
        return;
      }

      const perm = await requestCallPermissions(type);
      if (!perm.ok) {
        showAlert({
          type: "warning",
          title: "Permission required",
          message: `Please allow ${perm.reason} access in your device Settings to place ${
            type === "video" ? "video" : "voice"
          } calls.`,
        });
        return;
      }

      try {
        ensureSocketConnected(activeToken, curUser.username);
        await waitForSocketConnected(3000);
      } catch {
        showAlert({
          type: "danger",
          title: "Could not connect to the server",
          message: "Please check your internet connection and try again.",
        });
        return;
      }

      try {
        await ensurePeerOpen(8000);
      } catch {
        showAlert({
          type: "danger",
          title: "Peer service unavailable",
          message: "Call media service is not ready yet. Please try again.",
        });
        return;
      }

      finalizedRef.current = false;
      setCallState({
        ...INITIAL_CALL_STATE,
        state: "outgoing",
        type,
        peerUser,
        conversationId: String(conversationId || ""),
        speaker: type === "video",
      });
      navigateToCall();
      activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});

      try {
        const md = getMediaDevices();
        if (!md) throw new Error("WebRTC unavailable");
        const stream = await md.getUserMedia(getMediaConstraints(type));
        localStreamRef.current = stream;
        setCallState((prev) => ({ ...prev, localStream: stream }));

        const eventName =
          type === "video" ? "outgoing-video-call" : "outgoing-voice-call";
        const invitePayload = {
          from: curUser.username,
          to: peerUser.name,
          profilePicture: curUser.profilePicture || "",
        };

        const sendInviteAttempt = (attempt) => {
          const sock = getSocket();
          let acked = false;
          if (inviteAckTimerRef.current) {
            clearTimeout(inviteAckTimerRef.current);
          }
          inviteAckTimerRef.current = setTimeout(() => {
            if (acked || callStateRef.current.state !== "outgoing") return;
            if (attempt === 0) {
              sendInviteAttempt(1);
              return;
            }
            finalizeActiveRecord("failed");
            cleanupCall();
            showAlert({
              type: "danger",
              title: "Could not connect to the server",
              message: "The server did not respond in time. Please try again.",
            });
          }, 5000);

          sock?.emit(eventName, invitePayload, (ack) => {
            acked = true;
            if (inviteAckTimerRef.current) {
              clearTimeout(inviteAckTimerRef.current);
              inviteAckTimerRef.current = null;
            }
            if (ack?.offline && !ack?.pushed) {
              finalizeActiveRecord("cancelled");
              cleanupCall();
              showAlert({
                type: "info",
                title: "User is offline",
                message: `${peerUser.name} is currently offline.`,
              });
              return;
            }
            if (!ack?.ok || (!ack?.delivered && !ack?.pushed)) {
              finalizeActiveRecord("cancelled");
              cleanupCall();
              showAlert({
                type: "danger",
                title: "Could not connect to the server",
                message: "Unable to deliver call invite. Please try again.",
              });
              return;
            }
            if (ack?.delivered && callStateRef.current.state === "outgoing") {
              setCallState((prev) => ({ ...prev, state: "ringing" }));
              startRingback();
            }
          });
        };

        sendInviteAttempt(0);

        startCallRecord({
          from: curUser.username,
          to: peerUser.name,
          type,
        })
          .then((doc) => {
            if (doc?._id) {
              activeCallMessageIdRef.current = doc._id;
              DeviceEventEmitter.emit("rq-call-created", doc);
            }
          })
          .catch(() => {});

        noAnswerTimerRef.current = setTimeout(() => {
          const c = callStateRef.current;
          if (c.state === "outgoing" || c.state === "ringing") {
            finalizeActiveRecord("missed");
            emitEndWithRetry(c.type, peerUser.name);
            showEndedAndCleanup();
            showAlert({
              type: "info",
              title: "No answer",
              message: `${peerUser.name} did not answer.`,
            });
          }
        }, CALL_RING_TIMEOUT_MS);
      } catch {
        finalizeActiveRecord("failed");
        cleanupCall();
        showAlert({
          type: "danger",
          title: "Media error",
          message:
            type === "video"
              ? "Could not access camera or microphone."
              : "Could not access microphone.",
        });
      }
    },
    [
      attachMediaCall,
      cleanupCall,
      emitEndWithRetry,
      finalizeActiveRecord,
      navigateToCall,
      showAlert,
      showEndedAndCleanup,
    ]
  );

  const acceptCall = useCallback(async () => {
    const cur = callStateRef.current;
    const curUser = userRef.current;
    if (cur.state !== "incoming" || !curUser?._id) return;

    stopSounds();
    const perm = await requestCallPermissions(cur.type);
    if (!perm.ok) {
      if (cur.peerUser?.name) {
        getSocket()?.emit(
          cur.type === "video" ? "reject-video-call" : "reject-voice-call",
          { from: curUser.username, to: cur.peerUser.name }
        );
      }
      cleanupCall();
      showAlert({
        type: "warning",
        title: "Permission required",
        message: `Please allow ${perm.reason} access in your device Settings to answer ${
          cur.type === "video" ? "video" : "voice"
        } calls.`,
      });
      return;
    }

    setCallState((prev) => ({
      ...prev,
      state: "connecting",
      speaker: cur.type === "video",
      isMinimized: false,
    }));
    navigateToCall();
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});

    if (!connectionTimerRef.current) {
      connectionTimerRef.current = setTimeout(() => {
        const c = callStateRef.current;
        if (c.state !== "connected" && c.state !== "idle") {
          finalizeActiveRecord("failed");
          if (c.peerUser?.name) {
            emitEndWithRetry(c.type, c.peerUser.name);
          }
          showEndedAndCleanup();
        }
      }, 20000);
    }

    try {
      const md = getMediaDevices();
      if (!md) throw new Error("WebRTC unavailable");
      const stream = await md.getUserMedia(getMediaConstraints(cur.type));
      localStreamRef.current = stream;
      setCallState((prev) => ({ ...prev, localStream: stream }));

      if (cur.peerUser?.name) {
        getSocket()?.emit("accept-incoming-call", {
          to: cur.peerUser.name,
          callType: cur.type,
          peerId: getMyPeerId() || `rq-${curUser._id}`,
        });
      }

      if (incomingMediaCallRef.current) {
        incomingMediaCallRef.current.answer(stream);
        attachMediaCall(incomingMediaCallRef.current, cur.type);
        incomingMediaCallRef.current = null;
      } else {
        pendingAcceptRef.current = true;
      }
    } catch {
      if (cur.peerUser?.name) {
        getSocket()?.emit(
          cur.type === "video" ? "reject-video-call" : "reject-voice-call",
          { from: curUser.username, to: cur.peerUser.name }
        );
      }
      cleanupCall();
      showAlert({
        type: "danger",
        title: "Media error",
        message: "Could not access microphone or camera.",
      });
    }
  }, [
    attachMediaCall,
    cleanupCall,
    emitEndWithRetry,
    finalizeActiveRecord,
    navigateToCall,
    showAlert,
    showEndedAndCleanup,
    stopSounds,
  ]);

  const rejectCall = useCallback(() => {
    const cur = callStateRef.current;
    const curUser = userRef.current;
    if (cur.peerUser?.name && curUser?.username) {
      getSocket()?.emit(
        cur.type === "video" ? "reject-video-call" : "reject-voice-call",
        { from: curUser.username, to: cur.peerUser.name }
      );
    }
    cleanupCall();
  }, [cleanupCall]);

  const endCall = useCallback(() => {
    const cur = callStateRef.current;
    if (cur.state === "idle" || cur.state === "ended") return;
    const finalStatus =
      cur.state === "connected" || connectedAtRef.current
        ? "completed"
        : "cancelled";
    finalizeActiveRecord(finalStatus);
    if (cur.peerUser?.name) {
      emitEndWithRetry(cur.type, cur.peerUser.name);
    }
    showEndedAndCleanup();
  }, [emitEndWithRetry, finalizeActiveRecord, showEndedAndCleanup]);

  const toggleMute = useCallback(() => {
    setCallState((prev) => {
      const nextMuted = !prev.muted;
      if (localStreamRef.current) {
        try {
          localStreamRef.current.getAudioTracks().forEach((t) => {
            t.enabled = !nextMuted;
          });
        } catch {
          // ignore
        }
      }
      if (prev.peerUser?.name) {
        emitMediaState(prev.peerUser.name, nextMuted, prev.cameraOff);
      }
      return { ...prev, muted: nextMuted };
    });
  }, [emitMediaState]);

  const toggleSpeaker = useCallback(() => {
    setCallState((prev) => {
      const nextSpeaker = !prev.speaker;
      try {
        getInCallManager()?.setForceSpeakerphoneOn?.(nextSpeaker);
      } catch {
        // ignore
      }
      return { ...prev, speaker: nextSpeaker };
    });
  }, []);

  const toggleCamera = useCallback(() => {
    setCallState((prev) => {
      const nextOff = !prev.cameraOff;
      if (localStreamRef.current) {
        try {
          localStreamRef.current.getVideoTracks().forEach((t) => {
            t.enabled = !nextOff;
          });
        } catch {
          // ignore
        }
      }
      if (prev.peerUser?.name) {
        emitMediaState(prev.peerUser.name, prev.muted, nextOff);
      }
      return { ...prev, cameraOff: nextOff };
    });
  }, [emitMediaState]);

  const flipCamera = useCallback(() => {
    if (localStreamRef.current) {
      try {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          if (typeof t._switchCamera === "function") {
            t._switchCamera();
          }
        });
      } catch {
        // ignore
      }
    }
    setCallState((prev) => ({
      ...prev,
      isFrontCamera: !prev.isFrontCamera,
    }));
  }, []);

  const minimizeCall = useCallback(() => {
    setCallState((prev) => ({ ...prev, isMinimized: true }));
    try {
      if (
        navigationRef?.isReady?.() &&
        navigationRef.getCurrentRoute?.()?.name === "Call" &&
        navigationRef.canGoBack?.()
      ) {
        navigationRef.goBack();
      }
    } catch {
      // ignore
    }
  }, [navigationRef]);

  const returnToCall = useCallback(() => {
    setCallState((prev) => ({ ...prev, isMinimized: false }));
    navigateToCall();
  }, [navigateToCall]);

  const callBannerVisible =
    callState.state !== "idle" &&
    callState.state !== "incoming" &&
    callState.isMinimized;

  const isCallBusy = callState.state !== "idle";

  return (
    <CallContext.Provider
      value={{
        callState,
        callBannerVisible,
        isCallBusy,
        startCall,
        acceptCall,
        rejectCall,
        endCall,
        toggleMute,
        toggleSpeaker,
        toggleCamera,
        flipCamera,
        minimizeCall,
        returnToCall,
      }}
    >
      <GroupCallProvider
        navigationRef={navigationRef}
        isOneToOneCallBusy={isCallBusy}
      >
        {children}
      </GroupCallProvider>
      <IncomingCallModal
        visible={callState.state === "incoming"}
        caller={callState.peerUser}
        callType={callState.type}
        timeoutMs={CALL_RING_TIMEOUT_MS + 5000}
        onAccept={acceptCall}
        onDecline={rejectCall}
        onTimeout={cleanupCall}
      />
    </CallContext.Provider>
  );
}
