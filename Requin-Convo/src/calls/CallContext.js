import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AppState,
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
  markCallListenersReady,
  onSocketChange,
  waitForSocketConnected,
} from "../socket/socket";
import {
  finalizeCallRecord,
  prefetchIceServers,
  startCallRecord,
} from "../api/calls";
import {
  createPeer,
  destroyPeer,
  ensureCallReady,
  getMyPeerId,
  getPeer,
  getPeerStatus,
  onIncomingMediaCall,
} from "./peerClient";
import { isWebRTCAvailable } from "./webrtcPolyfill";
import { appendDiagLog } from "../notifications/diagnosticsLog";
import {
  startRingback,
  startRingtone,
  stopAll as stopAllCallSounds,
} from "./sounds";
import {
  cancelIncomingCallNotification,
  consumePendingCallAction,
} from "./callNotifications";
import IncomingCallModal from "../components/IncomingCallModal";
import { GroupCallProvider } from "./GroupCallContext";
import {
  CALL_RING_TIMEOUT_MS,
  isCallTerminated,
  markCallTerminated,
} from "./constants";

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
  ringTimeoutMs: CALL_RING_TIMEOUT_MS,
  errorMessage: "",
  statusDetail: "",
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

function logCallFailure(stage, err) {
  const name = String(err?.name || "Error");
  const msg = String(err?.message || err || "").slice(0, 60);
  appendDiagLog({
    source: "callFlow",
    event: `error:${stage}`,
    type: "call",
    ok: false,
    detail: `${name}: ${msg}`,
  });
  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.warn(`[call] stage=${stage} err=${name} msg=${msg}`);
  }
}

function getMediaConstraints(callType = "voice") {
  if (callType === "video") {
    return {
      audio: true,
      video: {
        facingMode: "user",
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 24, max: 30 },
      },
    };
  }
  return { audio: true, video: false };
}

function isPermissionError(err) {
  const name = String(err?.name || "");
  return (
    name === "NotAllowedError" ||
    name === "PermissionDenied" ||
    name === "PermissionDeniedError" ||
    name === "SecurityError"
  );
}

function mapCallError(stage, err) {
  const name = String(err?.name || "");
  const msg = String(err?.message || "");

  if (isPermissionError(err)) {
    return {
      title: "Permission required",
      message:
        "Please allow microphone and camera access in your phone Settings to make calls.",
      canRetry: false,
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      title: "Device unavailable",
      message: "No microphone/camera found.",
      canRetry: false,
    };
  }
  if (
    name === "NotReadableError" ||
    name === "AbortError" ||
    name === "TrackStartError"
  ) {
    return {
      title: "Device in use",
      message: "Camera or microphone is being used by another app.",
      canRetry: true,
    };
  }
  if (name === "OverconstrainedError") {
    return {
      title: "Camera unsupported",
      message: "Camera settings are not supported on this device.",
      canRetry: true,
    };
  }
  if (
    name === "NotSupportedError" ||
    msg === "WebRTC unavailable" ||
    !isWebRTCAvailable
  ) {
    return {
      title: "Calling unavailable",
      message:
        "Calling is not available in this build. Use the installed Requin Chat app, not Expo Go.",
      canRetry: false,
    };
  }
  if (stage === "peer") {
    return {
      title: "Calling service unavailable",
      message: "Could not connect to the calling service, tap to retry",
      canRetry: true,
    };
  }
  if (stage === "invite") {
    return {
      title: "Server unreachable",
      message: "Could not reach the server",
      canRetry: true,
    };
  }
  return {
    title: "Call failed",
    message: "Could not connect the call. Please try again.",
    canRetry: true,
  };
}

async function acquireMediaWithFallback(callType, confirmFn) {
  const md = getMediaDevices();
  if (!md || typeof md.getUserMedia !== "function") {
    const err = new Error("WebRTC mediaDevices unavailable");
    err.name = "NotSupportedError";
    err.callStage = "media";
    throw err;
  }

  if (callType !== "video") {
    try {
      const stream = await md.getUserMedia(getMediaConstraints("voice"));
      return { stream, effectiveType: "voice" };
    } catch (err) {
      if (err) err.callStage = "media";
      throw err;
    }
  }

  try {
    const stream = await md.getUserMedia(getMediaConstraints("video"));
    return { stream, effectiveType: "video" };
  } catch (firstErr) {
    if (isPermissionError(firstErr)) {
      firstErr.callStage = "media";
      throw firstErr;
    }
    try {
      const fallbackStream = await md.getUserMedia({ audio: true, video: true });
      return { stream: fallbackStream, effectiveType: "video" };
    } catch (secondErr) {
      if (isPermissionError(secondErr)) {
        secondErr.callStage = "media";
        throw secondErr;
      }
      if (typeof confirmFn === "function") {
        const useVoice = await confirmFn({
          title: "Camera unavailable",
          message: "Camera is not available. Continue as a voice call?",
          confirmText: "Voice call",
          cancelText: "Cancel",
        });
        if (useVoice) {
          try {
            const voiceStream = await md.getUserMedia({
              audio: true,
              video: false,
            });
            return { stream: voiceStream, effectiveType: "voice" };
          } catch (voiceErr) {
            if (voiceErr) voiceErr.callStage = "media";
            throw voiceErr;
          }
        }
        const cancelled = new Error("User declined voice fallback");
        cancelled.name = "CallCancelled";
        cancelled.callStage = "media";
        throw cancelled;
      }
      if (secondErr) secondErr.callStage = "media";
      throw secondErr;
    }
  }
}

export function CallProvider({ navigationRef, children }) {
  const { user, token } = useAuth();
  const { showAlert, confirm } = useAlert();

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
  const activeCallIdRef = useRef("");
  const callerPeerIdRef = useRef("");
  const pushInviteMetaRef = useRef(null);
  const pushInviteWaitersRef = useRef([]);
  const fallbackCallTimerRef = useRef(null);
  const pendingFinalStatusRef = useRef(null);
  const connectedAtRef = useRef(null);
  const finalizedRef = useRef(false);
  const endingGuardRef = useRef(false);

  const inviteAckTimerRef = useRef(null);
  const noAnswerTimerRef = useRef(null);
  const incomingSafetyTimerRef = useRef(null);
  const connectionTimerRef = useRef(null);
  const callRetryTimerRef = useRef(null);
  const slowServerTimerRef = useRef(null);
  const callSessionRef = useRef(0);
  const startInFlightRef = useRef(false);
  const acceptInFlightRef = useRef(false);
  const acceptCallRef = useRef(null);
  const testCallActiveRef = useRef(false);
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
    if (incomingSafetyTimerRef.current) {
      clearTimeout(incomingSafetyTimerRef.current);
      incomingSafetyTimerRef.current = null;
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
    if (slowServerTimerRef.current) {
      clearTimeout(slowServerTimerRef.current);
      slowServerTimerRef.current = null;
    }
    if (fallbackCallTimerRef.current) {
      clearTimeout(fallbackCallTimerRef.current);
      fallbackCallTimerRef.current = null;
    }
    callerPeerIdRef.current = "";
    pushInviteMetaRef.current = null;
    if (pushInviteWaitersRef.current.length > 0) {
      const waiters = pushInviteWaitersRef.current.splice(0);
      waiters.forEach((fn) => {
        try {
          fn(false);
        } catch {
          // ignore
        }
      });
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
      callSessionRef.current += 1;
      startInFlightRef.current = false;
      acceptInFlightRef.current = false;
      testCallActiveRef.current = false;
      pendingAcceptRef.current = false;
      cancelIncomingCallNotification(callStateRef.current?.peerUser?.id || "").catch(() => {});
      activeCallMessageIdRef.current = null;
      activeCallIdRef.current = "";
      pendingFinalStatusRef.current = null;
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

  const emitEndWithRetry = useCallback((callType, toUsername, opts = {}) => {
    const fromUsername = userRef.current?.username || "";
    if (!toUsername) return;
    const event = callType === "video" ? "end-video-call" : "end-voice-call";
    const callId = opts.callId || activeCallIdRef.current || "";
    const payload = {
      from: fromUsername,
      to: toUsername,
      ...(callId ? { callId } : {}),
      ...(opts.reason ? { reason: opts.reason } : {}),
    };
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
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    const msgId = activeCallMessageIdRef.current;
    if (!msgId) {
      pendingFinalStatusRef.current = status;
      return;
    }
    activeCallMessageIdRef.current = null;
    pendingFinalStatusRef.current = null;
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
        if (fallbackCallTimerRef.current) {
          clearTimeout(fallbackCallTimerRef.current);
          fallbackCallTimerRef.current = null;
        }
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log(
            `[call] step=connected role=${
              callerPeerIdRef.current ? "callee" : "caller"
            } platform=mobile`
          );
        }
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
    prefetchIceServers();
    if (isWebRTCAvailable) {
      createPeer(uid);
    }
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      prefetchIceServers();
      if (isWebRTCAvailable && getPeerStatus() !== "open") {
        createPeer(uid);
      }
    });
    return () => sub?.remove?.();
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

      if (
        (curState === "connected" || remoteStreamRef.current) &&
        activeMediaCallRef.current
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
        if (fallbackCallTimerRef.current) {
          clearTimeout(fallbackCallTimerRef.current);
          fallbackCallTimerRef.current = null;
        }
        if (activeMediaCallRef.current && activeMediaCallRef.current !== incomingCall) {
          try {
            activeMediaCallRef.current.close();
          } catch {
            // ignore
          }
          activeMediaCallRef.current = null;
        }
        incomingCall.answer(localStreamRef.current);
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log(
            `[call] step=answer role=${
              callerPeerIdRef.current ? "callee" : "caller"
            } platform=mobile`
          );
        }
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
      const incomingCallId = String(
        payload?.callId || payload?.callMessageId || ""
      ).trim();
      if (isCallTerminated(incomingCallId)) {
        return;
      }
      const deadline = Number(payload?.ringDeadline || 0);
      const remainingMs =
        deadline > 0 ? deadline - Date.now() : CALL_RING_TIMEOUT_MS;
      if (remainingMs <= 0) {
        return;
      }
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log(
            `[call] step=incoming role=callee platform=mobile callId=${
              incomingCallId || "none"
            } type=${type}`
          );
        }
      callerPeerIdRef.current =
        typeof payload?.callerPeerId === "string"
          ? payload.callerPeerId.trim()
          : "";
      appendDiagLog({
        source: "callFlow",
        event: "invite-received",
        type,
        testId: incomingCallId,
        ok: true,
      });
      if (groupCallBusyRef.current) {
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log("[call] busy-rejected reason=group-call");
        }
        appendDiagLog({
          source: "callFlow",
          event: "busy-rejected",
          type,
          testId: incomingCallId,
          ok: false,
          detail: "group-call-active",
        });
        sock.emit("call-busy", {
          to: fromName,
          from: username,
          ...(incomingCallId ? { callId: incomingCallId } : {}),
        });
        return;
      }
      const cur = callStateRef.current;

      if (cur.state !== "idle") {
        const isSameCall =
          (incomingCallId &&
            activeCallIdRef.current &&
            incomingCallId === activeCallIdRef.current) ||
          (cur.state === "incoming" &&
            String(cur.peerUser?.name || "").trim().toLowerCase() ===
              String(fromName).trim().toLowerCase());
        if (isSameCall) {
          if (cur.source === "push") {
            if (!activeCallMessageIdRef.current && payload?.callMessageId) {
              activeCallMessageIdRef.current = payload.callMessageId;
            }
            if (incomingCallId && !activeCallIdRef.current) {
              activeCallIdRef.current = incomingCallId;
            }
            if (typeof payload?.callerPeerId === "string" && payload.callerPeerId.trim()) {
              callerPeerIdRef.current = payload.callerPeerId.trim();
            }
            setCallState((prev) => ({
              ...prev,
              source: "socket",
              ringTimeoutMs: remainingMs,
              peerUser: {
                ...(prev.peerUser || {}),
                id: String(payload?.callerId || prev.peerUser?.id || ""),
                name: fromName,
                avatar: payload?.profilePicture || prev.peerUser?.avatar || "",
              },
            }));
            const waiters = pushInviteWaitersRef.current.splice(0);
            waiters.forEach((fn) => {
              try {
                fn(true);
              } catch {
                // ignore
              }
            });
          }
          appendDiagLog({
            source: "callFlow",
            event: "duplicate-invite-ignored",
            type,
            testId: incomingCallId,
            ok: true,
            detail: `state=${cur.state}`,
          });
          return;
        }
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log(`[call] busy-rejected reason=${cur.state}`);
        }
        appendDiagLog({
          source: "callFlow",
          event: "busy-rejected",
          type,
          testId: incomingCallId,
          ok: false,
          detail: `state=${cur.state}`,
        });
        sock.emit("call-busy", {
          to: fromName,
          from: username,
          ...(incomingCallId ? { callId: incomingCallId } : {}),
        });
        return;
      }

      finalizedRef.current = false;
      pendingFinalStatusRef.current = null;
      activeCallMessageIdRef.current = payload?.callMessageId || null;
      activeCallIdRef.current = incomingCallId;
      if (incomingSafetyTimerRef.current) {
        clearTimeout(incomingSafetyTimerRef.current);
      }
      incomingSafetyTimerRef.current = setTimeout(() => {
        incomingSafetyTimerRef.current = null;
        if (callStateRef.current.state === "incoming") {
          cleanupCall();
        }
      }, remainingMs);

      setCallState({
        ...INITIAL_CALL_STATE,
        state: "incoming",
        type,
        ringTimeoutMs: remainingMs,
        peerUser: {
          id: String(payload?.callerId || ""),
          name: fromName,
          avatar: payload?.profilePicture || "",
        },
      });
      if (isWebRTCAvailable && uid) {
        prefetchIceServers().catch(() => {});
        if (getPeerStatus() !== "open") {
          createPeer(uid).catch(() => {});
        }
      }
      if (typeof __DEV__ !== "undefined" && __DEV__) {
        console.log("[call] state=incoming");
        console.log("[callui] modal shown");
      }
      cancelIncomingCallNotification(payload?.callerId || "").catch(() => {});
      consumePendingCallAction(payload?.callerId || "")
        .then((pending) => {
          if (
            pending?.action === "accept" &&
            callStateRef.current.state === "incoming"
          ) {
            acceptCallRef.current?.();
          }
        })
        .catch(() => {});
      startRingtone();
    };

    const onVoiceInvite = handleIncomingInvite("voice");
    const onVideoInvite = handleIncomingInvite("video");

    const onRemoteAccepted = ({ peerId, callId } = {}) => {
      const cur = callStateRef.current;
      if (cur.state !== "outgoing" && cur.state !== "ringing") return;
      if (
        callId &&
        activeCallIdRef.current &&
        String(callId) !== activeCallIdRef.current
      ) {
        return;
      }
      if (typeof __DEV__ !== "undefined" && __DEV__) {
        console.log(
          `[call] step=accepted role=caller platform=mobile callId=${
            callId || activeCallIdRef.current || "none"
          } hasPeerId=${Boolean(peerId)}`
        );
      }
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

      const placeMediaCall = (activePeer = peer) => {
        if (!activePeer || activePeer.destroyed || !targetPeerId || !localStreamRef.current) return;
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log(
            `[call] step=peercall role=caller platform=mobile callId=${
              activeCallIdRef.current || "none"
            }`
          );
        }
        const mediaCall = activePeer.call(targetPeerId, localStreamRef.current, {
          metadata: {
            callType: cur.type,
            callerId: uid,
            callerName: username || "",
            callerAvatar: userRef.current?.profilePicture || "",
            ...(activeCallIdRef.current ? { callId: activeCallIdRef.current } : {}),
          },
        });
        if (mediaCall) {
          attachMediaCall(mediaCall, cur.type);
        }
      };

      if (!activeMediaCallRef.current && targetPeerId && localStreamRef.current) {
        if (peer && !peer.destroyed && getPeerStatus() === "open") {
          placeMediaCall(peer);
        } else {
          ensureCallReady(uid, 6000)
            .then((readyPeer) => {
              if (callStateRef.current.state === "connecting" && !activeMediaCallRef.current) {
                placeMediaCall(readyPeer);
              }
            })
            .catch(() => {});
        }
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
            const curPeer = getPeer();
            if (curPeer && !curPeer.destroyed) {
              placeMediaCall(curPeer);
            }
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
      if (typeof __DEV__ !== "undefined" && __DEV__) {
        console.log("[call] handled-elsewhere");
      }
      cancelIncomingCallNotification(cur.peerUser?.id || "").catch(() => {});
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

    const onCallBusy = (payload = {}) => {
      const cur = callStateRef.current;
      if (
        payload?.callId &&
        activeCallIdRef.current &&
        String(payload.callId) !== activeCallIdRef.current
      ) {
        return;
      }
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

    const onRemoteRejected = (payload = {}) => {
      const cur = callStateRef.current;
      if (
        payload?.callId &&
        activeCallIdRef.current &&
        String(payload.callId) !== activeCallIdRef.current
      ) {
        return;
      }
      if (
        cur.state === "outgoing" ||
        cur.state === "ringing" ||
        cur.state === "connecting"
      ) {
        finalizeActiveRecord("declined");
        showEndedAndCleanup();
      }
    };

    const onRemoteEnded = (payload = {}) => {
      const cur = callStateRef.current;
      if (payload?.callId) {
        markCallTerminated(payload.callId);
      }
      cancelIncomingCallNotification(cur.peerUser?.id || "").catch(() => {});
      if (
        payload?.callId &&
        activeCallIdRef.current &&
        String(payload.callId) !== activeCallIdRef.current
      ) {
        return;
      }
      if (
        payload?.reason === "timeout" &&
        (cur.state === "connected" || connectedAtRef.current)
      ) {
        return;
      }
      if (cur.state !== "idle" && cur.state !== "ended") {
        const endStatus = connectedAtRef.current
          ? "completed"
          : payload?.reason === "cancelled"
          ? "cancelled"
          : payload?.reason === "declined"
          ? "declined"
          : "missed";
        finalizeActiveRecord(endStatus);
        showEndedAndCleanup();
      }
    };

    const onPushCancelled = DeviceEventEmitter.addListener(
      "rq-call-cancelled",
      (data = {}) => {
        const cancelCallId = String(
          data?.callId || data?.callMessageId || ""
        ).trim();
        if (cancelCallId) {
          markCallTerminated(cancelCallId);
        }
        const cur = callStateRef.current;
        if (cur.state !== "incoming") return;
        if (
          cancelCallId &&
          activeCallIdRef.current &&
          cancelCallId !== activeCallIdRef.current
        ) {
          return;
        }
        cleanupCall();
      }
    );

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

    if (typeof __DEV__ !== "undefined" && __DEV__) {
      console.log("[call] listeners ready");
    }
    markCallListenersReady();

    const onTestOrUiPress = DeviceEventEmitter.addListener(
      "rq-callui-press",
      (data = {}) => {
        if (String(data?.isTest || "") !== "1") return;
        if (callStateRef.current.state !== "idle") return;
        testCallActiveRef.current = true;
        cancelIncomingCallNotification("test-caller").catch(() => {});
        setCallState({
          ...INITIAL_CALL_STATE,
          state: "incoming",
          type: data?.callType === "video" ? "video" : "voice",
          ringTimeoutMs: 40000,
          peerUser: {
            id: "test-caller",
            name: String(data?.callerName || "Test caller"),
            avatar: "",
          },
        });
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log("[callui] modal shown");
        }
        startRingtone();
      }
    );

    const onFromPush = DeviceEventEmitter.addListener(
      "rq-call-from-push",
      (data = {}) => {
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log("[callui] launched from notification");
        }
        const pushCallId = String(
          data?.callId || data?.callMessageId || ""
        ).trim();
        const pushCallerId = String(data?.callerId || "").trim();
        const pushCallerName = String(
          data?.callerName || data?.callerUsername || "Incoming caller"
        ).trim();
        const pushCallerUsername = String(
          data?.callerUsername || data?.callerName || ""
        ).trim();
        const pushType = data?.callType === "video" ? "video" : "voice";
        const tsNum = Number(data?.ts || Date.now());
        const ttlNum = Number(data?.ttlMs || CALL_RING_TIMEOUT_MS);
        const deadline = Number(
          data?.ringDeadline || (tsNum > 0 ? tsNum + ttlNum : 0)
        );
        const remainingMs =
          deadline > 0 ? deadline - Date.now() : CALL_RING_TIMEOUT_MS;

        if (isCallTerminated(pushCallId) || remainingMs <= 0) {
          cancelIncomingCallNotification(pushCallerId).catch(() => {});
          showAlert({
            type: "info",
            title: "Call unavailable",
            message: "The call has ended or was missed",
          });
          return;
        }

        const cur = callStateRef.current;
        if (cur.state !== "idle") {
          if (
            cur.state === "incoming" &&
            data?.action === "accept" &&
            ((pushCallId && pushCallId === activeCallIdRef.current) ||
              (pushCallerId && pushCallerId === String(cur.peerUser?.id || "")))
          ) {
            acceptCallRef.current?.();
          }
          return;
        }

        finalizedRef.current = false;
        pendingFinalStatusRef.current = null;
        activeCallMessageIdRef.current = data?.callMessageId || null;
        activeCallIdRef.current = pushCallId;
        callerPeerIdRef.current =
          typeof data?.callerPeerId === "string"
            ? data.callerPeerId.trim()
            : "";
        pushInviteMetaRef.current = {
          callerId: pushCallerId,
          callerName: pushCallerName,
          callerUsername: pushCallerUsername || pushCallerName,
          callType: pushType,
          callId: pushCallId,
          ts: tsNum,
          ttlMs: ttlNum,
        };

        if (incomingSafetyTimerRef.current) {
          clearTimeout(incomingSafetyTimerRef.current);
        }
        incomingSafetyTimerRef.current = setTimeout(() => {
          incomingSafetyTimerRef.current = null;
          if (callStateRef.current.state === "incoming") {
            cleanupCall();
          }
        }, remainingMs);

        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log("[callui] modal from push data");
        }
        setCallState({
          ...INITIAL_CALL_STATE,
          state: "incoming",
          source: "push",
          type: pushType,
          ringTimeoutMs: remainingMs,
          peerUser: {
            id: pushCallerId,
            name: pushCallerUsername || pushCallerName,
            avatar: "",
          },
        });
        cancelIncomingCallNotification(pushCallerId).catch(() => {});
        if (data?.action === "accept") {
          acceptCallRef.current?.();
        } else {
          startRingtone();
        }
      }
    );

    return () => {
      unsubMedia();
      onPushCancelled?.remove?.();
      onTestOrUiPress?.remove?.();
      onFromPush?.remove?.();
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
        const err = new Error("WebRTC unavailable");
        err.name = "NotSupportedError";
        logCallFailure("media", err);
        const mapped = mapCallError("media", err);
        showAlert({
          type: "warning",
          title: mapped.title,
          message: mapped.message,
        });
        return;
      }

      if (startInFlightRef.current || callStateRef.current.state !== "idle") {
        showAlert({
          type: "info",
          title: "Call in progress",
          message: "You are already in a call.",
        });
        return;
      }
      startInFlightRef.current = true;

      const perm = await requestCallPermissions(type);
      if (!perm.ok) {
        startInFlightRef.current = false;
        const err = new Error(`Permission denied: ${perm.reason}`);
        err.name = "NotAllowedError";
        logCallFailure("media", err);
        showAlert({
          type: "warning",
          title: "Permission required",
          message: `Please allow microphone and camera access in your phone Settings to place ${
            type === "video" ? "video" : "voice"
          } calls.`,
        });
        return;
      }

      const sessionId = ++callSessionRef.current;
      const clientCallId = `${curUser._id}:${Date.now()}:${Math.random()
        .toString(36)
        .slice(2, 8)}`;
      activeCallIdRef.current = clientCallId;
      finalizedRef.current = false;
      pendingFinalStatusRef.current = null;
      connectedAtRef.current = null;
      setCallState({
        ...INITIAL_CALL_STATE,
        state: "connecting",
        type,
        peerUser,
        conversationId: String(conversationId || ""),
        speaker: type === "video",
        statusDetail: "",
      });
      navigateToCall();
      activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});

      slowServerTimerRef.current = setTimeout(() => {
        if (
          callSessionRef.current === sessionId &&
          callStateRef.current.state === "connecting"
        ) {
          setCallState((prev) =>
            prev.state === "connecting"
              ? { ...prev, statusDetail: "Server is waking up..." }
              : prev
          );
        }
      }, 2500);

      let stage = "connect";
      let acquiredStream = null;
      try {
        ensureSocketConnected(activeToken, curUser.username);
        const socketReadyPromise = waitForSocketConnected(6000).catch((sockErr) => {
          sockErr.callStage = "invite";
          throw sockErr;
        });
        ensureCallReady(curUser._id, 12000).catch(() => null);
        const mediaPromise = acquireMediaWithFallback(type, confirm).then((res) => {
          if (callSessionRef.current !== sessionId && res?.stream) {
            try {
              res.stream.getTracks().forEach((t) => t.stop());
            } catch {
              // ignore
            }
            return res;
          }
          acquiredStream = res?.stream || null;
          return res;
        });

        const [, mediaResult] = await Promise.all([
          socketReadyPromise,
          mediaPromise,
        ]);
        const { stream, effectiveType } = mediaResult;
        if (callSessionRef.current !== sessionId) {
          try {
            stream.getTracks().forEach((t) => t.stop());
          } catch {
            // ignore
          }
          return;
        }
        startInFlightRef.current = false;

        if (slowServerTimerRef.current) {
          clearTimeout(slowServerTimerRef.current);
          slowServerTimerRef.current = null;
        }

        localStreamRef.current = stream;
        setCallState((prev) => ({
          ...prev,
          state: "outgoing",
          type: effectiveType,
          speaker: effectiveType === "video",
          statusDetail: "",
          localStream: stream,
        }));

        const eventName =
          effectiveType === "video"
            ? "outgoing-video-call"
            : "outgoing-voice-call";
        const invitePayload = {
          from: curUser.username,
          to: peerUser.name,
          toUserId: String(peerUser.id),
          profilePicture: curUser.profilePicture || "",
          callId: clientCallId,
          ...(getMyPeerId() ? { callerPeerId: getMyPeerId() } : {}),
        };

        const sendInviteAttempt = (attempt) => {
          if (
            callSessionRef.current !== sessionId ||
            callStateRef.current.state !== "outgoing"
          ) {
            return;
          }
          const sock = getSocket();
          let acked = false;
          if (inviteAckTimerRef.current) {
            clearTimeout(inviteAckTimerRef.current);
          }
          inviteAckTimerRef.current = setTimeout(() => {
            if (
              acked ||
              callSessionRef.current !== sessionId ||
              callStateRef.current.state !== "outgoing"
            ) {
              return;
            }
            if (attempt < 2) {
              setCallState((prev) =>
                prev.state === "outgoing"
                  ? { ...prev, statusDetail: "Server is waking up..." }
                  : prev
              );
              inviteAckTimerRef.current = setTimeout(() => {
                sendInviteAttempt(attempt + 1);
              }, 2000);
              return;
            }
            const timeoutErr = new Error("Invite ack timeout");
            logCallFailure("invite", timeoutErr);
            finalizeActiveRecord("failed");
            cleanupCall();
            const mapped = mapCallError("invite", timeoutErr);
            showAlert({
              type: "danger",
              title: mapped.title,
              message: mapped.message,
              buttons: [
                { text: "Close", style: "cancel" },
                {
                  text: "Retry",
                  onPress: () => startCall({ conversationId, peerUser, type }),
                },
              ],
            });
          }, 5000);

          if (typeof __DEV__ !== "undefined" && __DEV__) {
            console.log(
              `[call] step=invite role=caller platform=mobile callId=${clientCallId} type=${effectiveType}`
            );
          }
          sock?.emit(eventName, invitePayload, (ack) => {
            acked = true;
            if (typeof __DEV__ !== "undefined" && __DEV__) {
              console.log(
                `[call] step=ack role=caller platform=mobile callId=${
                  ack?.callId || clientCallId
                } ok=${Boolean(ack?.ok)} delivered=${Boolean(ack?.delivered)}`
              );
            }
            if (inviteAckTimerRef.current) {
              clearTimeout(inviteAckTimerRef.current);
              inviteAckTimerRef.current = null;
            }
            if (callSessionRef.current !== sessionId) return;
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
              const ackErr = new Error("Invite not delivered");
              logCallFailure("invite", ackErr);
              finalizeActiveRecord("cancelled");
              cleanupCall();
              const mapped = mapCallError("invite", ackErr);
              showAlert({
                type: "danger",
                title: mapped.title,
                message: mapped.message,
                buttons: [
                  { text: "Close", style: "cancel" },
                  {
                    text: "Retry",
                    onPress: () =>
                      startCall({ conversationId, peerUser, type }),
                  },
                ],
              });
              return;
            }
            if (ack?.ringDeadline) {
              const remMs = Math.max(
                1000,
                Number(ack.ringDeadline) - Date.now()
              );
              if (noAnswerTimerRef.current) {
                clearTimeout(noAnswerTimerRef.current);
              }
              noAnswerTimerRef.current = setTimeout(() => {
                const c = callStateRef.current;
                if (c.state === "outgoing" || c.state === "ringing") {
                  finalizeActiveRecord("missed");
                  emitEndWithRetry(c.type, peerUser.name, {
                    callId: clientCallId,
                    reason: "timeout",
                  });
                  showEndedAndCleanup();
                  showAlert({
                    type: "info",
                    title: "No answer",
                    message: `${peerUser.name} did not answer.`,
                  });
                }
              }, remMs);
            }
            if (ack?.delivered && callStateRef.current.state === "outgoing") {
              setCallState((prev) => ({
                ...prev,
                state: "ringing",
                statusDetail: "",
              }));
              startRingback();
            }
          });
        };

        sendInviteAttempt(0);

        startCallRecord({
          from: curUser.username,
          to: peerUser.name,
          type: effectiveType,
        })
          .then((doc) => {
            if (doc?._id) {
              if (finalizedRef.current && pendingFinalStatusRef.current) {
                const lateStatus = pendingFinalStatusRef.current;
                pendingFinalStatusRef.current = null;
                finalizeCallRecord(doc._id, {
                  status: lateStatus,
                  startedAt: null,
                  endedAt: new Date().toISOString(),
                  durationSec: 0,
                }).catch(() => {});
                return;
              }
              activeCallMessageIdRef.current = doc._id;
              DeviceEventEmitter.emit("rq-call-created", doc);
            }
          })
          .catch(() => {});

        noAnswerTimerRef.current = setTimeout(() => {
          const c = callStateRef.current;
          if (c.state === "outgoing" || c.state === "ringing") {
            finalizeActiveRecord("missed");
            emitEndWithRetry(c.type, peerUser.name, {
              callId: clientCallId,
              reason: "timeout",
            });
            showEndedAndCleanup();
            showAlert({
              type: "info",
              title: "No answer",
              message: `${peerUser.name} did not answer.`,
            });
          }
        }, CALL_RING_TIMEOUT_MS);
      } catch (err) {
        startInFlightRef.current = false;
        if (acquiredStream && acquiredStream !== localStreamRef.current) {
          try {
            acquiredStream.getTracks().forEach((t) => t.stop());
          } catch {
            // ignore
          }
        }
        const errStage = err?.callStage || stage;
        if (err?.name !== "CallCancelled") {
          logCallFailure(errStage, err);
        }
        finalizeActiveRecord("failed");
        cleanupCall();
        if (err?.name === "CallCancelled") return;
        const mapped = mapCallError(errStage, err);
        showAlert({
          type: "danger",
          title: mapped.title,
          message: mapped.message,
          ...(mapped.canRetry
            ? {
                buttons: [
                  { text: "Close", style: "cancel" },
                  {
                    text: "Retry",
                    onPress: () => startCall({ conversationId, peerUser, type }),
                  },
                ],
              }
            : {}),
        });
      }
    },
    [
      cleanupCall,
      confirm,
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
    if (testCallActiveRef.current && cur.state === "incoming") {
      testCallActiveRef.current = false;
      cancelIncomingCallNotification("test-caller").catch(() => {});
      cleanupCall();
      showAlert({
        type: "success",
        title: "Test call accepted",
        message: "Full-screen call UI flow verified.",
      });
      return;
    }
    if (acceptInFlightRef.current || cur.state !== "incoming" || !curUser?._id) return;
    acceptInFlightRef.current = true;
    appendDiagLog({
      source: "callFlow",
      event: "accept-start",
      type: cur.type,
      testId: activeCallIdRef.current || "",
      ok: true,
    });

    if (typeof __DEV__ !== "undefined" && __DEV__) {
      console.log("[call] accept pressed");
    }
    if (incomingSafetyTimerRef.current) {
      clearTimeout(incomingSafetyTimerRef.current);
      incomingSafetyTimerRef.current = null;
    }
    stopSounds();
    if (!isWebRTCAvailable) {
      acceptInFlightRef.current = false;
      const err = new Error("WebRTC unavailable");
      err.name = "NotSupportedError";
      logCallFailure("media", err);
      if (cur.peerUser?.name) {
        getSocket()?.emit(
          cur.type === "video" ? "reject-video-call" : "reject-voice-call",
          { from: curUser.username, to: cur.peerUser.name }
        );
      }
      cleanupCall();
      const mapped = mapCallError("media", err);
      showAlert({
        type: "warning",
        title: mapped.title,
        message: mapped.message,
      });
      return;
    }

    const perm = await requestCallPermissions(cur.type);
    if (!perm.ok) {
      acceptInFlightRef.current = false;
      const err = new Error(`Permission denied: ${perm.reason}`);
      err.name = "NotAllowedError";
      logCallFailure("media", err);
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
        message: `Please allow microphone and camera access in your phone Settings to answer ${
          cur.type === "video" ? "video" : "voice"
        } calls.`,
      });
      return;
    }

    const sessionId = ++callSessionRef.current;
    connectedAtRef.current = null;
    setCallState((prev) => ({
      ...prev,
      state: "connecting",
      speaker: cur.type === "video",
      statusDetail: "",
      isMinimized: false,
    }));
    navigateToCall();
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});

    slowServerTimerRef.current = setTimeout(() => {
      if (
        callSessionRef.current === sessionId &&
        callStateRef.current.state === "connecting"
      ) {
        setCallState((prev) =>
          prev.state === "connecting"
            ? { ...prev, statusDetail: "Server is waking up..." }
            : prev
        );
      }
    }, 2500);

    if (!connectionTimerRef.current) {
      connectionTimerRef.current = setTimeout(() => {
        const c = callStateRef.current;
        if (c.state !== "connected" && c.state !== "idle") {
          logCallFailure("connect", new Error("Connection timeout"));
          finalizeActiveRecord("failed");
          if (c.peerUser?.name) {
            emitEndWithRetry(c.type, c.peerUser.name);
          }
          showEndedAndCleanup();
        }
      }, 20000);
    }

    let stage = "peer";
    let acquiredStream = null;
    try {
      ensureSocketConnected(tokenRef.current, curUser.username);
      const socketReadyPromise = waitForSocketConnected(5000).catch(() => {});
      const peerReadyPromise = ensureCallReady(curUser._id, 12000).catch((peerErr) => {
        if (peerErr && !peerErr.callStage) peerErr.callStage = "peer";
        throw peerErr;
      });
      const mediaPromise = acquireMediaWithFallback(cur.type, confirm).then((res) => {
        if (callSessionRef.current !== sessionId && res?.stream) {
          try {
            res.stream.getTracks().forEach((t) => t.stop());
          } catch {
            // ignore
          }
          return res;
        }
        acquiredStream = res?.stream || null;
        return res;
      });

      const [, , mediaResult] = await Promise.all([
        socketReadyPromise,
        peerReadyPromise,
        mediaPromise,
      ]);
      const { stream, effectiveType } = mediaResult;
      if (callSessionRef.current !== sessionId) {
        try {
          stream.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
        return;
      }
      acceptInFlightRef.current = false;

      if (slowServerTimerRef.current) {
        clearTimeout(slowServerTimerRef.current);
        slowServerTimerRef.current = null;
      }

      localStreamRef.current = stream;
      setCallState((prev) => ({
        ...prev,
        type: effectiveType,
        speaker: effectiveType === "video",
        statusDetail: "",
        localStream: stream,
      }));

      if (cur.source === "push") {
        const pushMeta = pushInviteMetaRef.current;
        const tsNum = Number(pushMeta?.ts || 0);
        const ttlNum = Number(pushMeta?.ttlMs || CALL_RING_TIMEOUT_MS);
        const gotSocketInvite = await new Promise((resolve) => {
          if (callStateRef.current.source === "socket") {
            resolve(true);
            return;
          }
          const maxWait =
            tsNum > 0
              ? Math.max(0, Math.min(6000, tsNum + ttlNum - Date.now()))
              : 6000;
          if (maxWait <= 0) {
            resolve(false);
            return;
          }
          const timer = setTimeout(() => {
            const idx = pushInviteWaitersRef.current.indexOf(onInvite);
            if (idx >= 0) pushInviteWaitersRef.current.splice(idx, 1);
            resolve(false);
          }, maxWait);
          const onInvite = (arrived) => {
            clearTimeout(timer);
            resolve(Boolean(arrived));
          };
          pushInviteWaitersRef.current.push(onInvite);
        });

        if (callSessionRef.current !== sessionId) return;

        if (!gotSocketInvite && tsNum > 0 && Date.now() > tsNum + ttlNum) {
          acceptInFlightRef.current = false;
          cleanupCall();
          showAlert({
            type: "info",
            title: "Call unavailable",
            message: "The call has ended or was missed",
          });
          return;
        }
        if (!gotSocketInvite && typeof __DEV__ !== "undefined" && __DEV__) {
          console.log("[callui] accept from push data");
        }
      }

      const targetName =
        callStateRef.current.peerUser?.name ||
        pushInviteMetaRef.current?.callerUsername ||
        cur.peerUser?.name;

      if (targetName) {
        let sock = getSocket();
        if (!sock?.connected) {
          await waitForSocketConnected(5000).catch(() => {});
          sock = getSocket();
        }
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log(
            `[call] step=accept role=callee platform=mobile callId=${
              activeCallIdRef.current || "none"
            } sockConnected=${Boolean(sock?.connected)}`
          );
        }
        sock?.emit("accept-incoming-call", {
          to: targetName,
          callType: effectiveType,
          peerId: getMyPeerId() || `rq-${curUser._id}`,
          ...(activeCallIdRef.current ? { callId: activeCallIdRef.current } : {}),
        });
      }

      if (incomingMediaCallRef.current) {
        incomingMediaCallRef.current.answer(stream);
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log("[call] step=answer role=callee platform=mobile");
        }
        attachMediaCall(incomingMediaCallRef.current, effectiveType);
        incomingMediaCallRef.current = null;
      } else {
        pendingAcceptRef.current = true;
        if (callerPeerIdRef.current && !fallbackCallTimerRef.current) {
          const targetCallerPeer = callerPeerIdRef.current;
          fallbackCallTimerRef.current = setTimeout(() => {
            fallbackCallTimerRef.current = null;
            if (
              callStateRef.current.state !== "connecting" ||
              activeMediaCallRef.current ||
              !localStreamRef.current
            ) {
              return;
            }
            const curPeer = getPeer();
            if (!curPeer || curPeer.destroyed) return;
            if (typeof __DEV__ !== "undefined" && __DEV__) {
              console.log("[call] step=peercall role=callee platform=mobile");
            }
            const fallbackCall = curPeer.call(
              targetCallerPeer,
              localStreamRef.current,
              {
                metadata: {
                  callType: effectiveType,
                  callerId: curUser._id,
                  callerName: curUser.username || "",
                  ...(activeCallIdRef.current
                    ? { callId: activeCallIdRef.current }
                    : {}),
                  isFallback: true,
                },
              }
            );
            if (fallbackCall) {
              attachMediaCall(fallbackCall, effectiveType);
            }
          }, 4000);
        }
      }
    } catch (err) {
      acceptInFlightRef.current = false;
      if (acquiredStream && acquiredStream !== localStreamRef.current) {
        try {
          acquiredStream.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
      }
      const errStage = err?.callStage || stage;
      if (err?.name !== "CallCancelled") {
        logCallFailure(errStage, err);
      }
      if (cur.peerUser?.name) {
        getSocket()?.emit(
          cur.type === "video" ? "reject-video-call" : "reject-voice-call",
          { from: curUser.username, to: cur.peerUser.name }
        );
      }
      cleanupCall();
      if (err?.name === "CallCancelled") return;
      const mapped = mapCallError(errStage, err);
      showAlert({
        type: "danger",
        title: mapped.title,
        message: mapped.message,
      });
    }
  }, [
    attachMediaCall,
    cleanupCall,
    confirm,
    emitEndWithRetry,
    finalizeActiveRecord,
    navigateToCall,
    showAlert,
    showEndedAndCleanup,
    stopSounds,
  ]);

  acceptCallRef.current = acceptCall;

  const rejectCall = useCallback(() => {
    const cur = callStateRef.current;
    const curUser = userRef.current;
    const callId = activeCallIdRef.current;
    if (cur.peerUser?.name && curUser?.username) {
      getSocket()?.emit(
        cur.type === "video" ? "reject-video-call" : "reject-voice-call",
        {
          from: curUser.username,
          to: cur.peerUser.name,
          ...(callId ? { callId } : {}),
        }
      );
    }
    cleanupCall();
  }, [cleanupCall]);

  const endCall = useCallback(() => {
    const cur = callStateRef.current;
    if (cur.state === "idle" || cur.state === "ended") return;
    const callId = activeCallIdRef.current;
    const finalStatus =
      cur.state === "connected" || connectedAtRef.current
        ? "completed"
        : "cancelled";
    finalizeActiveRecord(finalStatus);
    if (cur.peerUser?.name) {
      emitEndWithRetry(cur.type, cur.peerUser.name, {
        callId,
        reason: finalStatus,
      });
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

  const minimizeCall = useCallback(async () => {
    if (Platform.OS === "android" && NativeModules?.CallLockScreen?.isDeviceLocked) {
      try {
        const locked = await NativeModules.CallLockScreen.isDeviceLocked();
        if (locked) {
          return;
        }
      } catch {
        // ignore
      }
    }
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

  const wasLockScreenEnabledRef = useRef(false);

  useEffect(() => {
    if (callState.state && callState.state !== "idle") {
      appendDiagLog({
        source: "callFlow",
        event: `state:${callState.state}`,
        type: callState.type || "voice",
        ok: callState.state !== "error",
      });
    }
    if (Platform.OS !== "android") return;
    const isActiveCall =
      callState.state === "incoming" ||
      callState.state === "outgoing" ||
      callState.state === "ringing" ||
      callState.state === "connecting" ||
      callState.state === "connected";

    if (isActiveCall) {
      wasLockScreenEnabledRef.current = true;
      NativeModules?.CallLockScreen?.setShowWhenLocked?.(true);
    } else if (wasLockScreenEnabledRef.current) {
      wasLockScreenEnabledRef.current = false;
      NativeModules?.CallLockScreen?.setShowWhenLocked?.(false);
    }
  }, [callState.state]);

  useEffect(() => {
    return () => {
      if (Platform.OS === "android" && wasLockScreenEnabledRef.current) {
        wasLockScreenEnabledRef.current = false;
        NativeModules?.CallLockScreen?.setShowWhenLocked?.(false);
      }
    };
  }, []);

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
        timeoutMs={callState.ringTimeoutMs || CALL_RING_TIMEOUT_MS}
        onAccept={acceptCall}
        onDecline={rejectCall}
        onTimeout={cleanupCall}
      />
    </CallContext.Provider>
  );
}
