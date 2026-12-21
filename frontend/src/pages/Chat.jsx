import React, { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import lazyWithRetry from '../utilis/lazyWithRetry';
import { useNavigate } from 'react-router-dom';
import { Menu, MessageSquareText, Bookmark, RefreshCw } from 'lucide-react';
import axios from 'axios';
import { toast } from 'react-toastify';
import { getStoredUser, getStoredToken } from '../utilis/authStorage';
import { touchRecent } from '../utilis/recentChats';
import {
  syncExistingPushSubscription,
  showForegroundSystemNotification,
} from '../utilis/pushNotifications';
import {
  initNotificationAudioUnlock,
  playNotificationSound,
} from '../utilis/notificationSound';
import {
  initCallAudioUnlock,
  startRingtone,
  startRingback,
  stopCallSounds,
  playEndCallTone,
  showIncomingCallAlert,
  stopIncomingCallAlert,
} from '../utilis/callSounds';
import {
  loadStatus,
  clearStatus,
  syncStatusToServer,
} from '../utilis/userStatus';
import { io } from 'socket.io-client';
import Peer from 'peerjs';
import Contacts from '../components/Contacts';
import Header from '../components/Header';
import Sidebar from "../components/Sidebar";
import { ClearChatDialog } from '../components/chat/ClearChatDialog';
import logo_copy2 from "../utilis/Images/logo_copy2.png";
import { useTheme } from "../utilis/theme";
import { useSidebarState } from "../utilis/useSidebarState";
import Channels from '../components/Channels';
import RecentSection from '../components/RecentSection';
import { IconButton, EmptyState, MessageListSkeleton, Spinner } from '../components/ui';
import {
  allUsersRoute,
  fetchingCurrentUserDetails,
  host,
  notificationsRoute,
  clearChatRoute,
  voiceCallRoute,
  videoCallRoute,
  markDeliveredRoute,
  finalizeCallRoute,
  savedItemsRoute,
  savedItemIdsRoute,
  iceServersRoute,
} from '../utilis/APIRoutes';

const Notes = lazyWithRetry(() => import('../components/Notes'));
const ThreadsView = lazyWithRetry(() => import('../components/ThreadsView'));
const SavedItemsView = lazyWithRetry(() => import('../components/SavedItemsView'));
const AdminPanel = lazyWithRetry(() => import('./AdminLandingpage'));
const VoiceCallModal = lazyWithRetry(() =>
  import('../components/VoiceCall').then((m) => ({ default: m.VoiceCallModal }))
);
const VideoCallModal = lazyWithRetry(() =>
  import('../components/VideoCall').then((m) => ({ default: m.VideoCallModal }))
);
const MinimizedCallBar = lazyWithRetry(() => import('../components/MinimizedCallBar'));

const ChatContainer = lazyWithRetry(() => import('../components/ChatContainer'))
export default function Chat() {
  const theme = useTheme();
  const socket = useRef();
  const navigate = useNavigate();
  const [contacts, setContacts] = useState([]);
  const [currentUser, setCurrentUser] = useState(undefined);
  const [currentChat, setCurrentChat] = useState(undefined);
  const [currentChannel, setCurrentChannel] = useState(undefined);
  const [notifications, setNotifications] = useState([]);
  const [showChat, setShowChat] = useState(false);
  const [showNote, setShowNote] = useState()
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [userDetails, setUserDetails] = useState();
  const [closeChatContainer, setCloseChatContainer] = useState()
  const [closeNoteContainer, setCloseNoteContainer] = useState()
  const [groupChats, setGroupChats] = useState([]);
  const [showChannel, setShowChannel] = useState(false)
  const [closeChannelContainer, setCloseChannelContainer] = useState()
  const [channels, setChannels] = useState([])
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [extraView, setExtraView] = useState(null);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsLoadingMore, setContactsLoadingMore] = useState(false);
  const [contactsPage, setContactsPage] = useState(1);
  const [contactsHasMore, setContactsHasMore] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pullDistance, setPullDistance] = useState(0);
  const [socketStatus, setSocketStatus] = useState("connecting");
  const [socketReconnectKey, setSocketReconnectKey] = useState(0);
  const [savedMessageIds, setSavedMessageIds] = useState(() => new Set());
  const [initialThreadParentId, setInitialThreadParentId] = useState(null);
  const [jumpToMessageId, setJumpToMessageId] = useState(null);
  const [typingByConv, setTypingByConv] = useState({});
  const hasConnectedOnceRef = useRef(false);
  const {
    collapsed: sidebarCollapsed,
    toggleSidebar,
    expandSidebar,
    collapseIfNotPinned,
  } = useSidebarState(userDetails);

  // Call management state (always mounted so incoming calls work on any view)
  const [callState, setCallState] = useState("idle"); // idle | outgoing | incoming | connecting | connected | error
  const [callType, setCallType] = useState("voice"); // voice | video
  const [callPeer, setCallPeer] = useState(null);
  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [mediaError, setMediaError] = useState("");
  const [isCallMinimized, setIsCallMinimized] = useState(false);

  const peerRef = useRef(null);
  const activeMediaCallRef = useRef(null);
  const incomingMediaCallRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const noAnswerTimerRef = useRef(null);
  const inviteAckTimerRef = useRef(null);
  const connectionTimerRef = useRef(null);
  const durationTimerRef = useRef(null);
  const pendingAcceptRef = useRef(false);
  const iceServersRef = useRef([
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ]);
  const callStateRef = useRef("idle");
  const callTypeRef = useRef("voice");
  const callPeerRef = useRef(null);
  const onlineUsersRef = useRef([]);
  const activeCallMessageIdRef = useRef(null);
  const callConnectedAtRef = useRef(null);
  const seenNotificationKeysRef = useRef(new Set());
  const pendingNotificationNavRef = useRef(null);
  const lastNotifSoundRef = useRef(0);
  const baseTitleRef = useRef(
    typeof document !== "undefined" ? document.title || "Requin Chat" : "Requin Chat"
  );

  useEffect(() => {
    initCallAudioUnlock();
    return initNotificationAudioUnlock();
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    axios
      .get(iceServersRoute)
      .then((res) => {
        if (Array.isArray(res.data?.iceServers) && res.data.iceServers.length > 0) {
          iceServersRef.current = res.data.iceServers;
        }
      })
      .catch(() => {});
  }, [currentUser]);

  // Sync local status updates to Backend + Socket.IO and auto-clear expired custom status
  useEffect(() => {
    const uid = userDetails?._id;
    if (!uid) return;

    const handleStatusChanged = (e) => {
      const detail = e?.detail;
      if (!detail || (detail.userId && String(detail.userId) !== String(uid))) return;
      const nextStatus = detail.status;
      const nextPresence = nextStatus?.presence || "online";
      const nextCustom = nextStatus
        ? {
            emoji: nextStatus.emoji || "💬",
            text: nextStatus.text || "",
            clearAfter: nextStatus.clearAfter || "never",
            clearAt: nextStatus.clearAt || null,
          }
        : { emoji: "💬", text: "", clearAfter: "never", clearAt: null };

      setUserDetails((prev) =>
        prev ? { ...prev, presence: nextPresence, customStatus: nextCustom } : prev
      );
      syncStatusToServer(uid, nextStatus, socket);
    };

    window.addEventListener("rq-status-changed", handleStatusChanged);

    const interval = setInterval(() => {
      const local = loadStatus(uid);
      const clearAt = local?.clearAt || userDetails?.customStatus?.clearAt;
      if (clearAt && Date.now() >= new Date(clearAt).getTime()) {
        clearStatus(uid);
      }
    }, 15000);

    return () => {
      window.removeEventListener("rq-status-changed", handleStatusChanged);
      clearInterval(interval);
    };
  }, [userDetails?._id, userDetails?.customStatus?.clearAt]);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    callTypeRef.current = callType;
  }, [callType]);

  useEffect(() => {
    callPeerRef.current = callPeer;
  }, [callPeer]);

  useEffect(() => {
    onlineUsersRef.current = Array.isArray(onlineUsers) ? onlineUsers : [];
  }, [onlineUsers]);
  const sidebarScrollRef = useRef(null);
  const touchStartYRef = useRef(null);
  const contactsFetchInFlight = useRef(false);
  const refreshInFlight = useRef(false);
  const contactsRef = useRef([]);
  const groupChatsRef = useRef([]);
  const channelsRef = useRef([]);
  const currentChatRef = useRef(null);

  useEffect(() => {
    contactsRef.current = Array.isArray(contacts?.users) ? contacts.users : [];
  }, [contacts?.users]);

  useEffect(() => {
    groupChatsRef.current = Array.isArray(groupChats) ? groupChats : [];
  }, [groupChats]);

  useEffect(() => {
    channelsRef.current = Array.isArray(channels) ? channels : [];
  }, [channels]);

  useEffect(() => {
    currentChatRef.current = currentChat;
  }, [currentChat]);

  useEffect(() => {
    const fetchCurrentUser = async () => {
      const storedUser = getStoredUser();
      if (!storedUser) {
        navigate('/login');
      } else {
        const user = JSON.parse(storedUser);
        setCurrentUser(user);
      }
    };
    fetchCurrentUser();
  }, [navigate]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        if (currentUser) {
          const response = await axios.get(`${fetchingCurrentUserDetails}/${currentUser}`);
          setUserDetails(response.data.user);
        }
      } catch (error) {
        //console.log("error", error);
      }
    };
    fetchData()
  }, [currentUser]);
  useEffect(() => {
    const handleProfileUpdated = (e) => {
      const updatedUser = e?.detail;
      if (!updatedUser) return;
      setUserDetails((prev) =>
        prev && String(prev._id) === String(updatedUser._id)
          ? { ...prev, ...updatedUser }
          : prev
      );
      setContacts((prev) => {
        if (!Array.isArray(prev?.users)) return prev;
        return {
          ...prev,
          users: prev.users.map((u) =>
            String(u._id) === String(updatedUser._id)
              ? { ...u, ...updatedUser }
              : u
          ),
        };
      });
    };
    window.addEventListener("rq-profile-updated", handleProfileUpdated);
    return () =>
      window.removeEventListener("rq-profile-updated", handleProfileUpdated);
  }, []);

  useEffect(() => {
    const username = userDetails?.username;
    if (!currentUser || !username) return;

    const token = getStoredToken();
    const sock = io(host, {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });
    socket.current = sock;
    setSocketStatus("connecting");

    const handleConnect = () => {
      setSocketStatus("connected");
      sock.emit("add-user", username);
      axios.post(markDeliveredRoute, {}).catch(() => {});
      if (hasConnectedOnceRef.current) {
        setSocketReconnectKey((k) => k + 1);
        fetchPersistedNotifications();
      } else {
        hasConnectedOnceRef.current = true;
      }
    };

    const handleDisconnect = () => {
      setSocketStatus("disconnected");
    };

    const handleReconnectAttempt = () => {
      setSocketStatus("reconnecting");
    };

    const handleConnectError = () => {
      setSocketStatus("reconnecting");
    };

    const handleOnlineUsers = (res) => {
      setOnlineUsers(res);
    };

    const handleUserStatusUpdated = ({ userId: uid, presence, customStatus }) => {
      if (!uid) return;
      const targetUid = String(uid);
      setContacts((prev) => {
        if (!Array.isArray(prev?.users)) return prev;
        return {
          ...prev,
          users: prev.users.map((u) =>
            String(u._id) === targetUid ? { ...u, presence, customStatus } : u
          ),
        };
      });
      setCurrentChat((prev) =>
        prev && String(prev._id) === targetUid
          ? { ...prev, presence, customStatus }
          : prev
      );
      setUserDetails((prev) =>
        prev && String(prev._id) === targetUid
          ? { ...prev, presence, customStatus }
          : prev
      );
    };

    const clearTypingForUser = (convKey, userId) => {
      if (!convKey || !userId) return;
      setTypingByConv((prev) => {
        const current = prev[convKey];
        if (!current || !current[userId]) return prev;
        const nextConv = { ...current };
        delete nextConv[userId];
        const next = { ...prev };
        if (Object.keys(nextConv).length === 0) {
          delete next[convKey];
        } else {
          next[convKey] = nextConv;
        }
        return next;
      });
    };

    const touchSenderRecent = (payload) => {
      if (payload?.id && payload?.sender) {
        sock.emit("dm:ack-delivered", {
          messageId: payload.id,
          fromUsername: payload.sender,
        });
      }
      const senderKey = String(payload?.sender || "").trim().toLowerCase();
      if (!senderKey || !userDetails?._id) return;
      const matched = contactsRef.current.find(
        (c) => String(c?.username || "").trim().toLowerCase() === senderKey
      );
      if (matched?._id) {
        clearTypingForUser(`dm:${matched._id}`, String(matched._id));
        touchRecent(userDetails._id, {
          type: "dm",
          id: matched._id,
          name: matched.username,
          avatar: matched.profilePicture || "",
        });
      }
    };

    const touchGroupRecent = (payload) => {
      if (payload?.chatId) {
        if (payload?.sender) {
          clearTypingForUser(`group:${payload.chatId}`, String(payload.sender));
        }
        if (userDetails?._id) {
          touchRecent(userDetails._id, {
            type: "group",
            id: payload.chatId,
            name: payload.chatName || "",
          });
        }
      }
    };

    const handleChannelMsgTypingClear = (payload) => {
      if (payload?.channelId && payload?.sender) {
        clearTypingForUser(`channel:${payload.channelId}`, String(payload.sender));
      }
    };

    const handleTypingStart = (payload) => {
      const type = payload?.conversationType;
      const convId = String(payload?.conversationId || "").trim();
      const uid = String(payload?.user?.id || "").trim();
      const uname = String(payload?.user?.name || "Someone").trim();
      if (!type || !convId || !uid || uid === String(userDetails?._id || "")) return;
      const key = `${type}:${convId}`;
      setTypingByConv((prev) => ({
        ...prev,
        [key]: {
          ...(prev[key] || {}),
          [uid]: { id: uid, name: uname, ts: Date.now() },
        },
      }));
    };

    const handleTypingStop = (payload) => {
      const type = payload?.conversationType;
      const convId = String(payload?.conversationId || "").trim();
      const uid = String(payload?.user?.id || "").trim();
      if (!type || !convId || !uid) return;
      clearTypingForUser(`${type}:${convId}`, uid);
    };

    const handleIncomingSocketCall = (type) => (payload) => {
      const fromName = payload?.from;
      if (!fromName) return;
      if (callStateRef.current !== "idle") {
        sock.emit("call-busy", { to: fromName, from: username });
        return;
      }
      const matched = contactsRef.current.find(
        (c) =>
          String(c?.username || "").trim().toLowerCase() ===
          String(fromName).trim().toLowerCase()
      );
      setCallType(type);
      setCallPeer(
        matched || {
          _id: payload?.callerId || "",
          username: fromName,
          profilePicture: payload?.profilePicture || "",
        }
      );
      setMediaError("");
      setCallState("incoming");
      startRingtone();
      showIncomingCallAlert({ callerName: fromName, callType: type });
    };

    const onVoiceInvite = handleIncomingSocketCall("voice");
    const onVideoInvite = handleIncomingSocketCall("video");

    const handleCallBusy = () => {
      if (callStateRef.current === "outgoing" || callStateRef.current === "ringing") {
        finalizeCallRecord("missed");
        toast.info("User is busy on another call", { toastId: "call-busy-remote" });
        cleanupCallState();
      }
    };

    const handleRemoteCallRejected = () => {
      if (
        callStateRef.current === "outgoing" ||
        callStateRef.current === "ringing" ||
        callStateRef.current === "connecting"
      ) {
        finalizeCallRecord("declined");
        playEndCallTone();
        toast.info("Call declined", { toastId: "call-declined" });
        cleanupCallState();
      }
    };

    const handleRemoteCallEnded = () => {
      if (callStateRef.current !== "idle") {
        const finalStatus = callConnectedAtRef.current ? "completed" : "missed";
        finalizeCallRecord(finalStatus);
        playEndCallTone();
        toast.info("Call ended", { toastId: "call-ended" });
        cleanupCallState();
      }
    };

    const handleRemoteCallAccepted = ({ from } = {}) => {
      if (callStateRef.current !== "outgoing" && callStateRef.current !== "ringing") {
        return;
      }
      stopCallSounds();
      if (inviteAckTimerRef.current) {
        clearTimeout(inviteAckTimerRef.current);
        inviteAckTimerRef.current = null;
      }
      if (noAnswerTimerRef.current) {
        clearTimeout(noAnswerTimerRef.current);
        noAnswerTimerRef.current = null;
      }
      setCallState("connecting");

      if (!connectionTimerRef.current) {
        connectionTimerRef.current = setTimeout(() => {
          if (callStateRef.current !== "connected" && callStateRef.current !== "idle") {
            const p = callPeerRef.current;
            const t = callTypeRef.current;
            finalizeCallRecord("failed");
            if (p?.username) {
              sock.emit(t === "voice" ? "end-voice-call" : "end-video-call", {
                from: username,
                to: p.username,
              });
            }
            toast.error("Connection failed", { toastId: "call-conn-failed" });
            cleanupCallState();
          }
        }, 20000);
      }

      const targetPeer = callPeerRef.current;
      const type = callTypeRef.current;
      if (
        !activeMediaCallRef.current &&
        peerRef.current &&
        targetPeer?._id &&
        localStreamRef.current
      ) {
        const mediaCall = peerRef.current.call(`rq-${targetPeer._id}`, localStreamRef.current, {
          metadata: {
            callType: type,
            callerId: userDetails?._id || "",
            callerName: username || "",
            callerAvatar: userDetails?.profilePicture || "",
          },
        });
        if (mediaCall) {
          attachMediaCallEvents(mediaCall, type);
        }
      }
    };

    sock.on("connect", handleConnect);
    sock.on("disconnect", handleDisconnect);
    sock.io.on("reconnect_attempt", handleReconnectAttempt);
    sock.on("connect_error", handleConnectError);
    sock.on("getOnlineUsers", handleOnlineUsers);
    sock.on("user-status-updated", handleUserStatusUpdated);
    sock.on("msg-recieve", touchSenderRecent);
    sock.on("file-upload", touchSenderRecent);
    sock.on("group-msg-receive", touchGroupRecent);
    sock.on("group-file-receive", touchGroupRecent);
    sock.on("channel-msg-receive", handleChannelMsgTypingClear);
    sock.on("typing:start", handleTypingStart);
    sock.on("typing:stop", handleTypingStop);
    sock.on("incoming-voice-call", onVoiceInvite);
    sock.on("incoming-video-call", onVideoInvite);
    sock.on("voice-call-accepted", handleRemoteCallAccepted);
    sock.on("accept-video-call", handleRemoteCallAccepted);
    sock.on("call-busy", handleCallBusy);
    sock.on("voice-call-rejected", handleRemoteCallRejected);
    sock.on("video-call-rejected", handleRemoteCallRejected);
    sock.on("voice-call-ended", handleRemoteCallEnded);
    sock.on("Video-call-ended", handleRemoteCallEnded);

    if (sock.connected) {
      handleConnect();
    }

    return () => {
      sock.off("connect", handleConnect);
      sock.off("disconnect", handleDisconnect);
      sock.io.off("reconnect_attempt", handleReconnectAttempt);
      sock.off("connect_error", handleConnectError);
      sock.off("getOnlineUsers", handleOnlineUsers);
      sock.off("user-status-updated", handleUserStatusUpdated);
      sock.off("msg-recieve", touchSenderRecent);
      sock.off("file-upload", touchSenderRecent);
      sock.off("group-msg-receive", touchGroupRecent);
      sock.off("group-file-receive", touchGroupRecent);
      sock.off("channel-msg-receive", handleChannelMsgTypingClear);
      sock.off("typing:start", handleTypingStart);
      sock.off("typing:stop", handleTypingStop);
      sock.off("incoming-voice-call", onVoiceInvite);
      sock.off("incoming-video-call", onVideoInvite);
      sock.off("voice-call-accepted", handleRemoteCallAccepted);
      sock.off("accept-video-call", handleRemoteCallAccepted);
      sock.off("call-busy", handleCallBusy);
      sock.off("voice-call-rejected", handleRemoteCallRejected);
      sock.off("video-call-rejected", handleRemoteCallRejected);
      sock.off("voice-call-ended", handleRemoteCallEnded);
      sock.off("Video-call-ended", handleRemoteCallEnded);
      sock.disconnect();
      socket.current = null;
      hasConnectedOnceRef.current = false;
    };
  }, [currentUser, userDetails?.username]);

  const stopRingtone = useCallback(() => {
    stopCallSounds();
    stopIncomingCallAlert();
  }, []);

  const stopAllMediaTracks = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    if (remoteAudioRef.current) {
      remoteAudioRef.current.pause();
      remoteAudioRef.current.srcObject = null;
    }
  }, []);

  const finalizeCallRecord = useCallback((status) => {
    const callMsgId = activeCallMessageIdRef.current;
    if (!callMsgId) return;
    activeCallMessageIdRef.current = null;
    const connectedAt = callConnectedAtRef.current;
    callConnectedAtRef.current = null;
    const endedAt = new Date().toISOString();
    const durationSec =
      status === "completed" && connectedAt
        ? Math.max(0, Math.round((Date.now() - Date.parse(connectedAt)) / 1000))
        : 0;

    axios
      .put(`${finalizeCallRoute}/${callMsgId}/finalize`, {
        status,
        startedAt: connectedAt,
        endedAt,
        durationSec,
      })
      .then((res) => {
        if (res.data?.data) {
          window.dispatchEvent(
            new CustomEvent("rq-call-updated", { detail: res.data.data })
          );
        }
      })
      .catch(() => {});
  }, []);

  const cleanupCallState = useCallback(() => {
    stopRingtone();
    activeCallMessageIdRef.current = null;
    callConnectedAtRef.current = null;
    pendingAcceptRef.current = false;
    if (noAnswerTimerRef.current) {
      clearTimeout(noAnswerTimerRef.current);
      noAnswerTimerRef.current = null;
    }
    if (inviteAckTimerRef.current) {
      clearTimeout(inviteAckTimerRef.current);
      inviteAckTimerRef.current = null;
    }
    if (connectionTimerRef.current) {
      clearTimeout(connectionTimerRef.current);
      connectionTimerRef.current = null;
    }
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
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
    stopAllMediaTracks();
    setCallDuration(0);
    setIsMuted(false);
    setIsCameraOff(false);
    setMediaError("");
    setCallPeer(null);
    setIsCallMinimized(false);
    setCallState("idle");
  }, [stopRingtone, stopAllMediaTracks]);

  const attachMediaCallEvents = useCallback(
    (mediaCall, type) => {
      activeMediaCallRef.current = mediaCall;
      const pc = mediaCall.peerConnection;
      if (pc && typeof pc.addEventListener === "function") {
        pc.addEventListener("iceconnectionstatechange", () => {
          console.debug("[WebRTC ICE]", pc.iceConnectionState);
        });
      }
      mediaCall.on("stream", (stream) => {
        if (noAnswerTimerRef.current) {
          clearTimeout(noAnswerTimerRef.current);
          noAnswerTimerRef.current = null;
        }
        if (inviteAckTimerRef.current) {
          clearTimeout(inviteAckTimerRef.current);
          inviteAckTimerRef.current = null;
        }
        if (connectionTimerRef.current) {
          clearTimeout(connectionTimerRef.current);
          connectionTimerRef.current = null;
        }
        stopRingtone();
        setRemoteStream(stream);
        setCallState("connected");
        if (!callConnectedAtRef.current) {
          callConnectedAtRef.current = new Date().toISOString();
        }
        if (type === "voice" && remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = stream;
          remoteAudioRef.current.play().catch(() => {});
        }
        if (!durationTimerRef.current) {
          setCallDuration(0);
          durationTimerRef.current = setInterval(() => {
            setCallDuration((d) => d + 1);
          }, 1000);
        }
      });
      mediaCall.on("close", () => {
        cleanupCallState();
      });
      mediaCall.on("error", () => {
        if (activeCallMessageIdRef.current && callStateRef.current !== "connected") {
          finalizeCallRecord("failed");
        }
        cleanupCallState();
      });
    },
    [stopRingtone, cleanupCallState, finalizeCallRecord]
  );

  // Single PeerJS instance per authenticated session (configured for Render/production)
  useEffect(() => {
    if (!userDetails?._id) return;
    let cancelled = false;
    let reconnectAttempt = 0;
    let reconnectTimer = null;

    let defaultPeerHost = "";
    let defaultPeerPort = 443;
    let defaultPeerSecure = true;
    try {
      const apiUrl = new URL(host);
      defaultPeerHost = apiUrl.hostname;
      defaultPeerSecure = apiUrl.protocol === "https:";
      defaultPeerPort = apiUrl.port
        ? Number(apiUrl.port)
        : defaultPeerSecure
        ? 443
        : 80;
    } catch {
      defaultPeerHost = typeof window !== "undefined" ? window.location.hostname : "";
      defaultPeerSecure =
        typeof window !== "undefined" && window.location.protocol === "https:";
      defaultPeerPort = defaultPeerSecure ? 443 : 80;
    }

    const peerHost = (process.env.REACT_APP_PEER_HOST || defaultPeerHost).trim();
    const peerPort = Number(process.env.REACT_APP_PEER_PORT || defaultPeerPort);
    const peerPath = (process.env.REACT_APP_PEER_PATH || "/peerjs/myapp").trim();
    const peerSecure =
      process.env.REACT_APP_PEER_SECURE !== undefined
        ? process.env.REACT_APP_PEER_SECURE === "true"
        : defaultPeerSecure;

    const createPeer = () => {
      if (cancelled) return;
      const peer = new Peer(`rq-${userDetails._id}`, {
        ...(peerHost ? { host: peerHost } : {}),
        ...(peerPort ? { port: peerPort } : {}),
        path: peerPath,
        secure: peerSecure,
        config: { iceServers: iceServersRef.current },
      });
      peerRef.current = peer;

      peer.on("open", () => {
        reconnectAttempt = 0;
      });

      peer.on("call", (incomingCall) => {
        if (
          callStateRef.current !== "idle" &&
          callStateRef.current !== "incoming" &&
          callStateRef.current !== "connecting"
        ) {
          try {
            incomingCall.close();
          } catch {
            // ignore
          }
          return;
        }

        const meta = incomingCall.metadata || {};
        const type = meta.callType === "video" ? "video" : "voice";

        if (
          (callStateRef.current === "connecting" || pendingAcceptRef.current) &&
          localStreamRef.current
        ) {
          pendingAcceptRef.current = false;
          incomingCall.answer(localStreamRef.current);
          attachMediaCallEvents(incomingCall, type);
          return;
        }

        incomingMediaCallRef.current = incomingCall;
        if (callStateRef.current === "idle") {
          setCallType(type);
          setCallPeer({
            _id: meta.callerId || "",
            username: meta.callerName || "Incoming caller",
            profilePicture: meta.callerAvatar || "",
          });
          setMediaError("");
          setCallState("incoming");
          startRingtone();
          showIncomingCallAlert({
            callerName: meta.callerName || "Incoming caller",
            callType: type,
          });
        }
      });

      const scheduleReconnect = () => {
        if (cancelled || reconnectTimer) return;
        const delay = Math.min(1000 * Math.pow(2, reconnectAttempt), 15000);
        reconnectAttempt += 1;
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          if (cancelled) return;
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          createPeer();
        }, delay);
      };

      peer.on("disconnected", scheduleReconnect);
      peer.on("error", () => {
        if (peer.destroyed) scheduleReconnect();
      });
    };

    createPeer();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      cleanupCallState();
      if (peerRef.current) {
        try {
          peerRef.current.destroy();
        } catch {
          // ignore
        }
        peerRef.current = null;
      }
    };
  }, [userDetails?._id, attachMediaCallEvents, cleanupCallState]);

  useEffect(() => {
    const onBeforeUnload = () => {
      if (callStateRef.current !== "idle") {
        const peer = callPeerRef.current;
        const type = callTypeRef.current;
        if (peer?.username && socket.current) {
          socket.current.emit(type === "voice" ? "end-voice-call" : "end-video-call", {
            from: userDetails?.username,
            to: peer.username,
          });
        }
        stopAllMediaTracks();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [userDetails?.username, stopAllMediaTracks]);

  const getMediaErrorMessage = (err) => {
    const name = err?.name || "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "Microphone/camera access is blocked. Click the site settings/lock icon in your browser's address bar, allow access, and click Retry.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "No microphone or camera was found on this device. Connect a device and click Retry.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "Your microphone or camera is currently in use by another app or browser tab. Close it and click Retry.";
    }
    return "Could not access your microphone or camera. Check your device settings and click Retry.";
  };

  const handleStartCall = useCallback(
    async (target, type = "voice") => {
      if (!target?._id || !userDetails?._id) return;
      if (callStateRef.current !== "idle") {
        toast.info("You are already in a call", { toastId: "call-busy" });
        return;
      }

      setCallType(type);
      setCallPeer(target);
      setMediaError("");
      setIsCallMinimized(false);
      setCallState("outgoing");

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === "video",
        });
        localStreamRef.current = stream;
        setLocalStream(stream);

        if (peerRef.current) {
          const mediaCall = peerRef.current.call(`rq-${target._id}`, stream, {
            metadata: {
              callType: type,
              callerId: userDetails._id,
              callerName: userDetails.username,
              callerAvatar: userDetails.profilePicture || "",
            },
          });
          if (mediaCall) {
            attachMediaCallEvents(mediaCall, type);
          }
        }

        const eventName =
          type === "voice" ? "outgoing-voice-call" : "outgoing-video-call";
        let acked = false;
        inviteAckTimerRef.current = setTimeout(() => {
          if (!acked && callStateRef.current === "outgoing") {
            finalizeCallRecord("failed");
            toast.error("Could not reach user", { toastId: "call-unreachable" });
            cleanupCallState();
          }
        }, 5000);

        socket.current?.emit(
          eventName,
          {
            from: userDetails.username,
            to: target.username,
            profilePicture: userDetails.profilePicture || "",
          },
          (ack) => {
            acked = true;
            if (inviteAckTimerRef.current) {
              clearTimeout(inviteAckTimerRef.current);
              inviteAckTimerRef.current = null;
            }
            if (!ack?.ok || ack?.offline || !ack?.delivered) {
              finalizeCallRecord("missed");
              toast.info(`${target.username} is offline / unavailable`, {
                toastId: "call-offline",
              });
              cleanupCallState();
              return;
            }
            if (callStateRef.current === "outgoing") {
              setCallState("ringing");
              startRingback();
            }
          }
        );

        axios
          .post(type === "voice" ? voiceCallRoute : videoCallRoute, {
            from: userDetails.username,
            to: target.username,
            message: type === "voice" ? "Voice Call" : "Video Call",
          })
          .then((res) => {
            if (res.data?.data?._id) {
              activeCallMessageIdRef.current = res.data.data._id;
              window.dispatchEvent(
                new CustomEvent("rq-call-created", {
                  detail: { toUsername: target.username, messageDoc: res.data.data },
                })
              );
            }
          })
          .catch(() => {});

        noAnswerTimerRef.current = setTimeout(() => {
          if (callStateRef.current === "outgoing" || callStateRef.current === "ringing") {
            finalizeCallRecord("missed");
            socket.current?.emit(
              type === "voice" ? "end-voice-call" : "end-video-call",
              { from: userDetails.username, to: target.username }
            );
            playEndCallTone();
            toast.info("No answer", { toastId: "call-no-answer" });
            cleanupCallState();
          }
        }, 30000);
      } catch (err) {
        if (activeCallMessageIdRef.current) {
          finalizeCallRecord("failed");
        }
        stopAllMediaTracks();
        setMediaError(getMediaErrorMessage(err));
        setCallState("error");
      }
    },
    [userDetails, attachMediaCallEvents, cleanupCallState, stopAllMediaTracks, finalizeCallRecord]
  );

  const handleAcceptCall = useCallback(async () => {
    stopRingtone();
    const type = callTypeRef.current;
    const peer = callPeerRef.current;
    setMediaError("");
    setCallState("connecting");

    if (!connectionTimerRef.current) {
      connectionTimerRef.current = setTimeout(() => {
        if (callStateRef.current !== "connected" && callStateRef.current !== "idle") {
          const p = callPeerRef.current;
          const t = callTypeRef.current;
          finalizeCallRecord("failed");
          if (p?.username) {
            socket.current?.emit(t === "voice" ? "end-voice-call" : "end-video-call", {
              from: userDetails?.username,
              to: p.username,
            });
          }
          toast.error("Connection failed", { toastId: "call-conn-failed" });
          cleanupCallState();
        }
      }, 20000);
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === "video",
      });
      localStreamRef.current = stream;
      setLocalStream(stream);

      if (peer?.username) {
        socket.current?.emit("accept-incoming-call", {
          to: peer.username,
          callType: type,
          peerId: userDetails?._id ? `rq-${userDetails._id}` : "",
        });
      }

      if (incomingMediaCallRef.current) {
        incomingMediaCallRef.current.answer(stream);
        attachMediaCallEvents(incomingMediaCallRef.current, type);
        incomingMediaCallRef.current = null;
      } else {
        pendingAcceptRef.current = true;
      }
    } catch (err) {
      stopAllMediaTracks();
      if (peer?.username) {
        socket.current?.emit(
          type === "voice" ? "reject-voice-call" : "reject-video-call",
          { from: userDetails?.username, to: peer.username }
        );
      }
      setMediaError(getMediaErrorMessage(err));
      setCallState("error");
    }
  }, [
    stopRingtone,
    attachMediaCallEvents,
    stopAllMediaTracks,
    userDetails?.username,
    userDetails?._id,
    finalizeCallRecord,
    cleanupCallState,
  ]);

  const handleRejectCall = useCallback(() => {
    const type = callTypeRef.current;
    const peer = callPeerRef.current;
    if (peer?.username) {
      socket.current?.emit(
        type === "voice" ? "reject-voice-call" : "reject-video-call",
        { from: userDetails?.username, to: peer.username }
      );
    }
    cleanupCallState();
  }, [userDetails?.username, cleanupCallState]);

  const handleEndCall = useCallback(() => {
    const type = callTypeRef.current;
    const peer = callPeerRef.current;
    const finalStatus =
      callStateRef.current === "connected" || callConnectedAtRef.current
        ? "completed"
        : "cancelled";
    finalizeCallRecord(finalStatus);
    if (peer?.username) {
      socket.current?.emit(
        type === "voice" ? "end-voice-call" : "end-video-call",
        { from: userDetails?.username, to: peer.username }
      );
    }
    cleanupCallState();
  }, [userDetails?.username, cleanupCallState, finalizeCallRecord]);

  const handleToggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  }, [isMuted]);

  const handleToggleCamera = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextOff = !isCameraOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setIsCameraOff(nextOff);
  }, [isCameraOff]);

  const handleRetryMedia = useCallback(() => {
    const peer = callPeerRef.current;
    const type = callTypeRef.current;
    cleanupCallState();
    if (peer) {
      handleStartCall(peer, type);
    }
  }, [cleanupCallState, handleStartCall]);

  const handleFallbackVoice = useCallback(() => {
    const peer = callPeerRef.current;
    cleanupCallState();
    if (peer) {
      handleStartCall(peer, "voice");
    }
  }, [cleanupCallState, handleStartCall]);

  const fetchContactsPage = useCallback(
    async (pageNum = 1, { append = false, background = false } = {}) => {
      if (!currentUser || contactsFetchInFlight.current) return;
      contactsFetchInFlight.current = true;
      if (!background) {
        if (append) setContactsLoadingMore(true);
        else setContactsLoading(true);
      }
      try {
        const response = await axios.get(`${allUsersRoute}/${currentUser}`, {
          params: { page: pageNum, limit: 20 },
        });
        const incoming = Array.isArray(response.data?.users) ? response.data.users : [];
        const hasMore = Boolean(response.data?.hasMore);

        setContacts((prev) => {
          const existing = Array.isArray(prev?.users) ? prev.users : [];
          if (!append) {
            return { ...response.data, users: incoming };
          }
          const seen = new Set(existing.map((u) => String(u._id)));
          const deduped = [...existing];
          for (const item of incoming) {
            if (!seen.has(String(item._id))) {
              seen.add(String(item._id));
              deduped.push(item);
            }
          }
          return { ...response.data, users: deduped };
        });
        setContactsPage(pageNum);
        setContactsHasMore(hasMore);
      } catch (error) {
        if (background) {
          toast.error("Failed to refresh chats", { toastId: "refresh-chats-error" });
        }
      } finally {
        contactsFetchInFlight.current = false;
        setContactsLoading(false);
        setContactsLoadingMore(false);
      }
    },
    [currentUser]
  );

  useEffect(() => {
    if (currentUser) {
      fetchContactsPage(1, { append: false, background: false });
    }
  }, [currentUser, fetchContactsPage]);

  const loadMoreContacts = useCallback(() => {
    if (!contactsHasMore || contactsLoadingMore || contactsLoading) return;
    fetchContactsPage(contactsPage + 1, { append: true });
  }, [contactsHasMore, contactsLoadingMore, contactsLoading, contactsPage, fetchContactsPage]);

  const refreshWorkspace = useCallback(async () => {
    if (!currentUser || refreshInFlight.current) return;
    refreshInFlight.current = true;
    setIsRefreshing(true);
    try {
      await fetchContactsPage(1, { append: false, background: true });
      setRefreshKey((k) => k + 1);
    } finally {
      refreshInFlight.current = false;
      setIsRefreshing(false);
    }
  }, [currentUser, fetchContactsPage]);

  const handleSidebarTouchStart = (e) => {
    if (sidebarScrollRef.current && sidebarScrollRef.current.scrollTop === 0) {
      touchStartYRef.current = e.touches[0].clientY;
    } else {
      touchStartYRef.current = null;
    }
  };

  const handleSidebarTouchMove = (e) => {
    if (touchStartYRef.current === null) return;
    const delta = e.touches[0].clientY - touchStartYRef.current;
    if (delta > 0) {
      setPullDistance(Math.min(72, delta * 0.5));
    }
  };

  const handleSidebarTouchEnd = () => {
    if (pullDistance >= 48) {
      refreshWorkspace();
    }
    touchStartYRef.current = null;
    setPullDistance(0);
  };


  const fetchPersistedNotifications = useCallback(async () => {
    if (!currentUser) return;
    try {
      const res = await axios.get(notificationsRoute);
      if (res.data?.status && Array.isArray(res.data?.data)) {
        setNotifications(res.data.data);
      }
    } catch {
      // ignore transient fetch errors
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      fetchPersistedNotifications();
      syncExistingPushSubscription();
      axios
        .get(savedItemIdsRoute)
        .then((res) => {
          if (res.data?.status && Array.isArray(res.data.ids)) {
            setSavedMessageIds(new Set(res.data.ids.map(String)));
          }
        })
        .catch(() => {});
    }
  }, [currentUser, fetchPersistedNotifications]);

  const handleToggleSave = useCallback(async (message, shouldSave) => {
    const msgId = String(message?.id || message?.Id || message?._id || "");
    if (!msgId) return;

    setSavedMessageIds((prev) => {
      const next = new Set(prev);
      if (shouldSave) next.add(msgId);
      else next.delete(msgId);
      return next;
    });

    try {
      if (shouldSave) {
        await axios.post(savedItemsRoute, { messageId: msgId });
        toast.success("Saved message", { toastId: "saved-add-ok" });
      } else {
        await axios.delete(`${savedItemsRoute}/${msgId}`);
        toast.success("Removed from Saved", { toastId: "saved-remove-ok" });
      }
    } catch {
      setSavedMessageIds((prev) => {
        const next = new Set(prev);
        if (shouldSave) next.delete(msgId);
        else next.add(msgId);
        return next;
      });
      toast.error("Could not update saved state", { toastId: "saved-err" });
    }
  }, []);

  const markNotificationAsRead = useCallback(async (notifId) => {
    if (!notifId) return;
    setNotifications((prev) =>
      prev.map((n) => (n._id === notifId ? { ...n, isRead: true } : n))
    );
    try {
      await axios.put(`${notificationsRoute}/${notifId}/read`);
    } catch {
      // ignore
    }
  }, []);

  const markAllNotificationsAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await axios.put(`${notificationsRoute}/read-all`);
    } catch {
      // ignore
    }
  }, []);

  const markConversationRead = useCallback(async (convId) => {
    if (!convId) return;
    setNotifications((prev) =>
      prev.map((n) =>
        String(n.conversationId) === String(convId) ? { ...n, isRead: true } : n
      )
    );
    try {
      await axios.put(`${notificationsRoute}/read-conversation/${convId}`);
    } catch {
      // ignore
    }
  }, []);

  const handleChatChange = useCallback(
    (chat) => {
      setCurrentChat(chat);
      setShowNote(false);
      setExtraView(null);
      setMobileSidebarOpen(false);
      collapseIfNotPinned();
      if (chat?._id) {
        markConversationRead(chat._id);
        if (userDetails?._id) {
          touchRecent(userDetails, {
            type: chat.isGroupChat ? "group" : chat.isChannel ? "channel" : "dm",
            id: chat._id,
            name: chat.isGroupChat ? chat.chatName : chat.isChannel ? chat.name : chat.username,
            avatar: chat.profilePicture || "",
            contacts: contactsRef.current,
            groups: groupChatsRef.current,
            channels: channelsRef.current,
          });
        }
      }
    },
    [markConversationRead, userDetails, collapseIfNotPinned]
  );

  const handleChangeChannel = useCallback(
    (channel) => {
      setCurrentChat(channel);
      setShowNote(false);
      setExtraView(null);
      setMobileSidebarOpen(false);
      collapseIfNotPinned();
      if (channel?._id) {
        markConversationRead(channel._id);
        if (userDetails?._id) {
          touchRecent(userDetails, {
            type: "channel",
            id: channel._id,
            name: channel.name || "",
            channels: channelsRef.current,
          });
        }
      }
    },
    [markConversationRead, userDetails]
  );

  const openConversationFromReference = useCallback(
    (ref, { jumpToMessageId: jumpId = null, threadParentId = null } = {}) => {
      if (!ref) return;
      const type = String(ref.conversationType || ref.type || "dm");
      const convId = String(ref.conversationId || ref.id || "");
      const name = String(ref.conversationName || ref.username || ref.name || "");

      let target = null;
      if (type === "group") {
        target =
          groupChatsRef.current.find((g) => String(g._id) === convId) ||
          (convId ? { _id: convId, chatName: name || "Group", isGroupChat: true } : null);
        if (target) handleChatChange(target);
      } else if (type === "channel") {
        target =
          channelsRef.current.find((ch) => String(ch._id) === convId) ||
          (convId ? { _id: convId, name: name || "Channel", isChannel: true } : null);
        if (target) handleChangeChannel(target);
      } else {
        target =
          contactsRef.current.find((c) => String(c._id) === convId) ||
          contactsRef.current.find(
            (c) => String(c.username || "").trim().toLowerCase() === name.trim().toLowerCase()
          ) ||
          (convId || name
            ? { _id: convId || name, username: name || "User", profilePicture: "" }
            : null);
        if (target) handleChatChange(target);
      }

      if (jumpId) setJumpToMessageId(String(jumpId));
      if (threadParentId) setInitialThreadParentId(String(threadParentId));
    },
    [handleChatChange, handleChangeChannel]
  );

  useEffect(() => {
    const onGoToMessage = (e) => {
      const detail = e?.detail;
      if (!detail) return;
      openConversationFromReference(detail, {
        jumpToMessageId: detail.messageId || detail._id,
      });
    };
    window.addEventListener("rq-go-to-message", onGoToMessage);
    return () => window.removeEventListener("rq-go-to-message", onGoToMessage);
  }, [openConversationFromReference]);

  const openNotificationTarget = useCallback(
    (payload) => {
      if (!payload) return;
      const type = payload.type;
      const convId = String(payload.conversationId || payload.senderId || "");

      let target = null;
      if (type === "group" || type === "group_voice_call" || type === "group_video_call") {
        target =
          groupChatsRef.current.find((g) => String(g._id) === convId) ||
          (convId
            ? {
                _id: convId,
                chatName: payload.conversationName || "Group",
                isGroupChat: true,
              }
            : null);
        if (target) handleChatChange(target);
      } else if (type === "channel") {
        target =
          channelsRef.current.find((ch) => String(ch._id) === convId) ||
          (convId
            ? {
                _id: convId,
                name: payload.conversationName || "Channel",
                isChannel: true,
              }
            : null);
        if (target) handleChangeChannel(target);
      } else {
        target =
          contactsRef.current.find((c) => String(c._id) === convId) ||
          contactsRef.current.find(
            (c) =>
              String(c.username || "").trim().toLowerCase() ===
              String(payload.senderName || "").trim().toLowerCase()
          ) ||
          (convId && payload.senderName
            ? {
                _id: convId,
                username: payload.senderName,
                profilePicture: payload.senderAvatar || "",
              }
            : null);
        if (target) handleChatChange(target);
      }

      const notifIdToRead = payload._id || payload.notificationId;
      if (notifIdToRead) {
        markNotificationAsRead(notifIdToRead);
      } else if (convId) {
        markConversationRead(convId);
      }
    },
    [handleChatChange, handleChangeChannel, markNotificationAsRead, markConversationRead]
  );

  // Capture deep-link notification target from URL query params or post-login sessionStorage
  useEffect(() => {
    let rawSearch = window.location.search || "";
    if (!rawSearch.includes("notifType=")) {
      try {
        const saved = sessionStorage.getItem("rq-pending-notif");
        if (saved && saved.includes("notifType=")) {
          rawSearch = saved;
          sessionStorage.removeItem("rq-pending-notif");
        }
      } catch {
        // ignore storage errors
      }
    }
    if (!rawSearch.includes("notifType=")) return;

    try {
      const params = new URLSearchParams(rawSearch);
      const notifType = params.get("notifType");
      const notifConv = params.get("notifConv");
      const notifId = params.get("notifId");
      if (notifType && notifConv) {
        pendingNotificationNavRef.current = {
          type: notifType,
          conversationId: notifConv,
          notificationId: notifId || undefined,
        };
      }
    } catch {
      // ignore malformed URL params
    }
  }, []);

  // Resolve pending notification deep-link once lists/notifications are loaded
  useEffect(() => {
    const pending = pendingNotificationNavRef.current;
    if (!pending || !currentUser) return;

    const convId = String(pending.conversationId || "");
    const type = String(pending.type || "");
    const matchedNotif = pending.notificationId
      ? notifications.find((n) => String(n._id) === String(pending.notificationId))
      : null;

    let readyToOpen = false;
    if (type === "group" || type === "group_voice_call" || type === "group_video_call") {
      readyToOpen =
        groupChats.some((g) => String(g._id) === convId) || Boolean(matchedNotif);
    } else if (type === "channel") {
      readyToOpen =
        channels.some((ch) => String(ch._id) === convId) || Boolean(matchedNotif);
    } else {
      const hasContact =
        Array.isArray(contacts?.users) &&
        contacts.users.some((c) => String(c._id) === convId);
      readyToOpen = hasContact || Boolean(matchedNotif) || (!contactsLoading && Array.isArray(contacts?.users));
    }

    if (!readyToOpen) return;

    pendingNotificationNavRef.current = null;
    openNotificationTarget(matchedNotif || pending);

    try {
      const cleanUrl = window.location.pathname || "/";
      window.history.replaceState({}, "", cleanUrl);
    } catch {
      // ignore history errors
    }
  }, [currentUser, contacts, contactsLoading, groupChats, channels, notifications, openNotificationTarget]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const handleSwMessage = (event) => {
      if (event.data?.type === "OPEN_CONVERSATION") {
        openNotificationTarget(event.data);
      }
    };
    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, [openNotificationTarget]);

  useEffect(() => {
    const clearActiveChatUnread = () => {
      const active = currentChatRef.current;
      const callCovering = callStateRef.current !== "idle" && !isCallMinimized;
      if (
        !active?._id ||
        callCovering ||
        document.visibilityState !== "visible" ||
        !document.hasFocus()
      ) {
        return;
      }
      markConversationRead(active._id);
    };

    clearActiveChatUnread();
    window.addEventListener("focus", clearActiveChatUnread);
    document.addEventListener("visibilitychange", clearActiveChatUnread);
    return () => {
      window.removeEventListener("focus", clearActiveChatUnread);
      document.removeEventListener("visibilitychange", clearActiveChatUnread);
    };
  }, [currentChat?._id, isCallMinimized, markConversationRead]);

  useEffect(() => {
    const sock = socket.current;
    if (!sock) return;

    const handlePersistedNotification = (notif) => {
      if (!notif?._id) return;

      // Never notify or play sound for the sender's own actions
      if (userDetails?._id && String(notif.senderId) === String(userDetails._id)) {
        return;
      }

      const notifIdKey = `id:${String(notif._id)}`;
      const msgDedupeKey = notif.messageId
        ? `msg:${notif.type}:${notif.conversationId}:${notif.messageId}`
        : null;

      if (
        seenNotificationKeysRef.current.has(notifIdKey) ||
        (msgDedupeKey && seenNotificationKeysRef.current.has(msgDedupeKey))
      ) {
        return;
      }
      seenNotificationKeysRef.current.add(notifIdKey);
      if (msgDedupeKey) {
        seenNotificationKeysRef.current.add(msgDedupeKey);
      }
      if (seenNotificationKeysRef.current.size > 300) {
        const firstKey = seenNotificationKeysRef.current.values().next().value;
        seenNotificationKeysRef.current.delete(firstKey);
      }

      // Immediately update Recent Chats regardless of active view (Notes, Files, etc.)
      if (userDetails?._id && notif.conversationId) {
        const recentType =
          notif.type === "group" ||
          notif.type === "group_voice_call" ||
          notif.type === "group_video_call"
            ? "group"
            : notif.type === "channel"
            ? "channel"
            : notif.type === "dm" || notif.type === "voice_call" || notif.type === "video_call"
            ? "dm"
            : null;
        if (recentType) {
          touchRecent(userDetails, {
            type: recentType,
            id: notif.conversationId,
            name:
              recentType === "group" || recentType === "channel"
                ? notif.conversationName || ""
                : notif.senderName || "",
            avatar: recentType === "dm" ? notif.senderAvatar || "" : "",
            contacts: contactsRef.current,
            groups: groupChatsRef.current,
            channels: channelsRef.current,
          });
        }
      }

      const active = currentChatRef.current;
      const isViewingSameConversation =
        active &&
        !showNote &&
        !extraView &&
        document.visibilityState === "visible" &&
        document.hasFocus() &&
        String(active._id) === String(notif.conversationId);

      setNotifications((prev) => {
        if (prev.some((p) => String(p._id) === String(notif._id))) {
          return prev;
        }
        return [
          isViewingSameConversation ? { ...notif, isRead: true } : notif,
          ...prev,
        ];
      });

      if (isViewingSameConversation) {
        axios.put(`${notificationsRoute}/${notif._id}/read`).catch(() => {});
      } else {
        const isCallNotif =
          notif.type === "voice_call" ||
          notif.type === "video_call" ||
          notif.type === "group_voice_call" ||
          notif.type === "group_video_call";

        if (!isCallNotif) {
          const now = Date.now();
          if (now - lastNotifSoundRef.current >= 1500) {
            lastNotifSoundRef.current = now;
            playNotificationSound().catch(() => {});
          }
        }

        const title =
          notif.type === "group" ||
          notif.type === "group_voice_call" ||
          notif.type === "group_video_call"
            ? `${notif.senderName} in ${notif.conversationName || "Group"}`
            : notif.type === "channel"
            ? `${notif.senderName} in #${notif.conversationName || "channel"}`
            : notif.senderName;

        showForegroundSystemNotification({
          title,
          body: notif.preview || "New message",
          icon: notif.senderAvatar || "/favicon.ico",
          tag: `${notif.type}:${notif.conversationId}`,
          data: {
            notificationId: String(notif._id),
            messageId: notif.messageId ? String(notif.messageId) : "",
            type: notif.type,
            conversationId: String(notif.conversationId),
            conversationName: notif.conversationName || "",
            senderId: String(notif.senderId || ""),
            senderName: notif.senderName || "",
          },
          onClick: () => openNotificationTarget(notif),
        });
      }
    };

    sock.on("notification:new", handlePersistedNotification);

    const touchDmBySender = (senderName) => {
      if (!userDetails?._id || !senderName) return;
      const keyLower = String(senderName).trim().toLowerCase();
      const contact = (contactsRef.current || []).find(
        (c) => String(c?.username || "").trim().toLowerCase() === keyLower
      );
      touchRecent(userDetails, {
        type: "dm",
        id: contact?._id || senderName,
        name: contact?.username || senderName,
        avatar: contact?.profilePicture || "",
        aliasIds: [senderName],
        contacts: contactsRef.current,
      });
    };

    const onDmIncoming = ({ sender }) => touchDmBySender(sender);
    const onGroupIncoming = ({ chatId, chatName }) => {
      if (!userDetails?._id || !chatId) return;
      const grp = (groupChatsRef.current || []).find(
        (g) => String(g?._id || "") === String(chatId)
      );
      touchRecent(userDetails, {
        type: "group",
        id: chatId,
        name: chatName || grp?.chatName || "",
        groups: groupChatsRef.current,
      });
    };
    const onChannelIncoming = ({ channelId }) => {
      if (!userDetails?._id || !channelId) return;
      const ch = (channelsRef.current || []).find(
        (c) => String(c?._id || "") === String(channelId)
      );
      touchRecent(userDetails, {
        type: "channel",
        id: channelId,
        name: ch?.name || "",
        channels: channelsRef.current,
      });
    };

    sock.on("msg-recieve", onDmIncoming);
    sock.on("file-upload", onDmIncoming);
    sock.on("group-msg-receive", onGroupIncoming);
    sock.on("group-file-receive", onGroupIncoming);
    sock.on("channel-msg-receive", onChannelIncoming);
    sock.on("channel-file-receive", onChannelIncoming);

    return () => {
      sock.off("notification:new", handlePersistedNotification);
      sock.off("msg-recieve", onDmIncoming);
      sock.off("file-upload", onDmIncoming);
      sock.off("group-msg-receive", onGroupIncoming);
      sock.off("group-file-receive", onGroupIncoming);
      sock.off("channel-msg-receive", onChannelIncoming);
      sock.off("channel-file-receive", onChannelIncoming);
    };
  }, [
    socket,
    socketStatus,
    socketReconnectKey,
    userDetails?._id,
    userDetails?.username,
    openNotificationTarget,
    showNote,
    extraView,
  ]);

  const [clearTarget, setClearTarget] = useState(null);
  const [isClearingSidebarChat, setIsClearingSidebarChat] = useState(false);

  const handleConversationCleared = useCallback((conversationType, conversationId) => {
    const cid = String(conversationId || "");
    if (!cid) return;
    setNotifications((prev) =>
      prev.map((n) =>
        String(n?.conversationId || "") === cid && !n.isRead
          ? { ...n, isRead: true, readAt: new Date().toISOString() }
          : n
      )
    );
  }, []);

  const handleConfirmSidebarClear = useCallback(async () => {
    if (!clearTarget?.conversationId || isClearingSidebarChat) return;
    setIsClearingSidebarChat(true);
    try {
      await axios.post(clearChatRoute, {
        conversationType: clearTarget.conversationType,
        conversationId: clearTarget.conversationId,
      });
      handleConversationCleared(
        clearTarget.conversationType,
        clearTarget.conversationId
      );
      setClearTarget(null);
      toast.success("Chat cleared", { toastId: "chat-cleared-ok" });
    } catch (err) {
      toast.error(
        err?.response?.data?.msg || "Could not clear chat. Please try again.",
        { toastId: "chat-cleared-error" }
      );
    } finally {
      setIsClearingSidebarChat(false);
    }
  }, [clearTarget, isClearingSidebarChat, handleConversationCleared]);

  useEffect(() => {
    const syncDocTitle = () => {
      if (typeof document === "undefined") return;
      const isHiddenOrUnfocused =
        document.visibilityState === "hidden" || !document.hasFocus();
      const unreadCount = notifications.filter((n) => !n.isRead).length;
      if (isHiddenOrUnfocused && unreadCount > 0) {
        document.title = `(${unreadCount}) new ${
          unreadCount === 1 ? "message" : "messages"
        }`;
      } else {
        document.title = baseTitleRef.current;
      }
    };
    syncDocTitle();
    window.addEventListener("focus", syncDocTitle);
    window.addEventListener("blur", syncDocTitle);
    document.addEventListener("visibilitychange", syncDocTitle);
    return () => {
      window.removeEventListener("focus", syncDocTitle);
      window.removeEventListener("blur", syncDocTitle);
      document.removeEventListener("visibilitychange", syncDocTitle);
      if (typeof document !== "undefined") {
        document.title = baseTitleRef.current;
      }
    };
  }, [notifications]);

  useEffect(() => {
    const keys = Object.keys(typingByConv);
    if (keys.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingByConv((prev) => {
        let changed = false;
        const next = {};
        for (const [convKey, usersMap] of Object.entries(prev)) {
          const kept = {};
          for (const [uid, entry] of Object.entries(usersMap || {})) {
            if (now - (entry?.ts || 0) < 4000) {
              kept[uid] = entry;
            } else {
              changed = true;
            }
          }
          if (Object.keys(kept).length > 0) {
            next[convKey] = kept;
          } else if (Object.keys(usersMap || {}).length > 0) {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [typingByConv]);

  // handleShowChat function to toggle visibility of the channel
  const handleShowChat = () => {
    setShowChat((prev) => !prev);// Toggle the state of 'showChat' (show/hide the chat view)
    setShowChannel(false); // Hide the channel view by setting 'showChannel' to false
  };


  const handleShowNote = () => {
    setShowNote((prev) => {
      const next = !prev;
      if (next) setExtraView(null);
      return next;
    });
  }
  // handleShowChannel function to toggle visibility of the channel
  const handleShowChannel = () => {
    setShowChannel((prev) => !prev);// Toggle the state of 'showChannel' (show/hide the channel view)
    setShowChat(false); // Hide the chat view by setting 'showChat' to false
  };
  const handleCloseChatContainer = () => {
    setCloseChatContainer(!closeChatContainer)
  }

  const handleCloseChannelContainer = () => {
    setCloseChannelContainer(!closeChannelContainer)
  }

  const handleCloseNoteContainer = () => {
    setCloseNoteContainer(!closeNoteContainer)
  }
  const markThisNotificationAsRead = useCallback((thisUserNotifications, notifications) => {
    const modifiedNotifications = notifications.map(el => {
      let notification;
      thisUserNotifications.forEach(n => {
        if (n.senderName === el.senderName) {
          notification = { ...n, isRead: true }
        } else {
          notification = el;
        }
      });
      return notification;
    });
    setNotifications(modifiedNotifications)
  }, []);



  const handleOpenSidebar = useCallback(() => setMobileSidebarOpen(true), []);
  const handleStartVoiceCall = useCallback(
    (target) => handleStartCall(target, "voice"),
    [handleStartCall]
  );
  const handleStartVideoCall = useCallback(
    (target) => handleStartCall(target, "video"),
    [handleStartCall]
  );
  const handleClearInitialThread = useCallback(() => setInitialThreadParentId(null), []);
  const handleClearJumpToMessage = useCallback(() => setJumpToMessageId(null), []);

  return (
    <div className="rq-app flex h-screen w-full overflow-hidden">
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[300px] shrink-0 flex flex-col bg-rq-sidebar border-r border-rq-line transition-[width,transform] duration-200 ease-out motion-reduce:transition-none md:static md:translate-x-0 ${
          sidebarCollapsed ? "md:w-[72px]" : "md:w-[300px]"
        } ${
          mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {sidebarCollapsed && (
          <Sidebar
            sidebarCollapsed={true}
            onToggleSidebar={toggleSidebar}
            onExpandSidebar={expandSidebar}
            userDetails={userDetails}
            contacts={contacts}
            groupChats={groupChats}
            channels={channels}
            notifications={notifications}
            onlineUsers={onlineUsers}
            currentChat={currentChat}
            changeChat={handleChatChange}
            changeChannel={handleChangeChannel}
          />
        )}

        <div className={sidebarCollapsed ? "flex-1 flex flex-col min-h-0 md:hidden" : "flex-1 flex flex-col min-h-0"}>
        <Header
          currentChat={currentChat}
          changeChat={handleChatChange}
          currentUser={currentUser}
          socket={socket}
          contacts={contacts}
          setCurrentChat={setCurrentChat}
          notifications={notifications}
          onMarkAllAsRead={markAllNotificationsAsRead}
          onSelectNotification={openNotificationTarget}
          userDetails={userDetails}
          onRefresh={refreshWorkspace}
          isRefreshing={isRefreshing}
          onToggleSidebar={toggleSidebar}
          sidebarCollapsed={sidebarCollapsed}
        />

        <Sidebar
          handleShowChannel={handleShowChannel}
          setShowChat={setShowChat}
          setShowChannel={setShowChannel}
          handleShowChat={handleShowChat}
          handleShowNote={handleShowNote}
          showChat={showChat}
          showNote={showNote}
          showChannel={showChannel}
          currentUser={currentUser}
          userDetails={userDetails}
          contacts={contacts}
          channels={channels}
          closeChatContainer={closeChatContainer}
          handleCloseChatContainer={handleCloseChatContainer}
          groupChats={groupChats}
          setGroupChats={setGroupChats}
          closeChannelContainer={closeChannelContainer}
          handleCloseChannelContainer={handleCloseChannelContainer}
          handleCloseNoteContainer={handleCloseNoteContainer}
          extraView={extraView}
          setExtraView={setExtraView}
          setShowNote={setShowNote}
        />

        <div
          ref={sidebarScrollRef}
          onTouchStart={handleSidebarTouchStart}
          onTouchMove={handleSidebarTouchMove}
          onTouchEnd={handleSidebarTouchEnd}
          className="flex-1 min-h-0 overflow-y-auto rq-scroll"
        >
          {(pullDistance > 12 || isRefreshing) && (
            <div className="flex items-center justify-center gap-2 py-2 text-xs text-rq-muted border-b border-rq-line/60 bg-rq-elevated/60 transition-all">
              <RefreshCw
                size={13}
                className={isRefreshing ? "animate-spin text-rq-accent" : "text-rq-muted"}
              />
              <span>
                {isRefreshing
                  ? "Refreshing chats..."
                  : pullDistance >= 48
                  ? "Release to refresh"
                  : "Pull to refresh"}
              </span>
            </div>
          )}
          <RecentSection
            userDetails={userDetails}
            userId={userDetails?._id}
            orgId={userDetails?.orgId || ""}
            contacts={contacts}
            contactsLoading={contactsLoading}
            groupChats={groupChats}
            channels={channels}
            notifications={notifications}
            onlineUsers={onlineUsers}
            typingByConv={typingByConv}
            currentChat={currentChat}
            changeChat={handleChatChange}
            changeChannel={handleChangeChannel}
            onClearChatRequest={(type, item) =>
              setClearTarget({
                conversationType: type,
                conversationId: item?._id,
              })
            }
          />
          <Channels
            channels={channels}
            userDetails={userDetails}
            showChat={showChat}
            setShowChat={setShowChat}
            setShowChannel={setShowChannel}
            changeChannel={handleChangeChannel}
            socket={socket}
            setChannels={setChannels}
            onChannelsLoaded={setChannels}
            currentChat={currentChat}
            showChannel={showChannel}
            handleShowChannel={handleShowChannel}
            typingByConv={typingByConv}
            refreshKey={refreshKey}
            onClearChatRequest={(type, item) =>
              setClearTarget({
                conversationType: type,
                conversationId: item?._id,
              })
            }
          />
          <Contacts
            contacts={contacts}
            currentUser={currentUser}
            currentChat={currentChat}
            userDetails={userDetails}
            changeChat={handleChatChange}
            socket={socket}
            setContacts={setContacts}
            notifications={notifications}
            setNotifications={setNotifications}
            showChat={showChat}
            handleShowChat={handleShowChat}
            groupChats={groupChats}
            markThisNotificationAsRead={markThisNotificationAsRead}
            onlineUsers={onlineUsers}
            typingByConv={typingByConv}
            contactsLoading={contactsLoading}
            contactsLoadingMore={contactsLoadingMore}
            contactsHasMore={contactsHasMore}
            onLoadMoreContacts={loadMoreContacts}
            refreshKey={refreshKey}
            onGroupsLoaded={setGroupChats}
            onClearChatRequest={(type, item) =>
              setClearTarget({
                conversationType: type,
                conversationId: item?._id,
              })
            }
          />
        </div>
        </div>
      </aside>

      <main className="relative flex-1 min-w-0 flex flex-col bg-rq-panel">
        {(socketStatus === "reconnecting" || socketStatus === "disconnected") && (
          <div className="shrink-0 px-4 py-1.5 bg-rq-elevated border-b border-rq-line text-xs text-rq-muted flex items-center justify-center gap-2">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
            <span>
              {socketStatus === "reconnecting"
                ? "Reconnecting to live chat..."
                : "Connection lost — messages will sync when reconnected"}
            </span>
          </div>
        )}
        {showNote ? (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center bg-rq-panel"><Spinner size={24} /></div>}>
            <Notes showNote={showNote} userDetails={userDetails} currentUser={currentUser} />
          </Suspense>
        ) : extraView === "threads" ? (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center bg-rq-panel"><Spinner size={24} /></div>}>
            <ThreadsView
              onOpenSidebar={handleOpenSidebar}
              onOpenThread={({ parent, conversation }) =>
                openConversationFromReference(conversation, {
                  threadParentId: parent?.id || parent?.Id,
                  jumpToMessageId: parent?.id || parent?.Id,
                })
              }
            />
          </Suspense>
        ) : extraView === "saved" ? (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center bg-rq-panel"><Spinner size={24} /></div>}>
            <SavedItemsView
              onOpenSidebar={handleOpenSidebar}
              onOpenConversation={(item, opts) =>
                openConversationFromReference(item, opts)
              }
              onSavedIdsChange={(msgId, isSaved) => {
                setSavedMessageIds((prev) => {
                  const next = new Set(prev);
                  if (isSaved) next.add(String(msgId));
                  else next.delete(String(msgId));
                  return next;
                });
              }}
            />
          </Suspense>
        ) : extraView === "admin" ? (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <Suspense fallback={<div className="flex-1 flex items-center justify-center bg-rq-panel"><Spinner size={24} /></div>}>
              <AdminPanel embedded onBack={() => setExtraView(null)} />
            </Suspense>
          </div>
        ) : currentChat === undefined ? (
          <div className="relative flex flex-1 flex-col items-center justify-center p-8 text-center rq-fade-in">
            <IconButton
              icon={Menu}
              label="Open sidebar"
              onClick={() => setMobileSidebarOpen(true)}
              className="md:hidden absolute top-4 left-4"
            />
            <img
              className="h-20 w-auto mb-5 object-contain"
              src={theme === "dark" ? `${process.env.PUBLIC_URL}/white-logo.png` : logo_copy2}
              alt="Requin Chat"
            />
            <h1 className="text-2xl font-bold text-rq-text">
              Welcome to Requin Chat
            </h1>
            <p className="mt-2 text-sm text-rq-muted">
              Select a conversation from the sidebar to start messaging
            </p>
          </div>
        ) : (
          <Suspense fallback={<div className="flex-1 overflow-y-auto px-5 py-4 bg-rq-panel"><MessageListSkeleton /></div>}>
            <ChatContainer
              key={currentChat?._id || "none"}
              currentChat={currentChat}
              currentUser={currentUser}
              userDetails={userDetails}
              socket={socket}
              contacts={contacts}
              closeChatContainer={closeChatContainer}
              closeChannelContainer={closeChannelContainer}
              onlineUsers={onlineUsers}
              typingUsers={
                currentChat?._id
                  ? Object.values(
                      typingByConv[
                        `${
                          currentChat.isGroupChat
                            ? "group"
                            : currentChat.isChannel
                            ? "channel"
                            : "dm"
                        }:${currentChat._id}`
                      ] || {}
                    )
                  : []
              }
              onOpenSidebar={handleOpenSidebar}
              socketStatus={socketStatus}
              socketReconnectKey={socketReconnectKey}
              onStartVoiceCall={handleStartVoiceCall}
              onStartVideoCall={handleStartVideoCall}
              isCallCoveringChat={callState !== "idle" && !isCallMinimized}
              savedMessageIds={savedMessageIds}
              onToggleSave={handleToggleSave}
              initialThreadParentId={initialThreadParentId}
              onClearInitialThread={handleClearInitialThread}
              jumpToMessageId={jumpToMessageId}
              onClearJumpToMessage={handleClearJumpToMessage}
              onChatCleared={handleConversationCleared}
            />
          </Suspense>
        )}
      </main>

      <audio ref={remoteAudioRef} autoPlay className="hidden" />

      <ClearChatDialog
        open={Boolean(clearTarget)}
        loading={isClearingSidebarChat}
        onConfirm={handleConfirmSidebarClear}
        onClose={() => setClearTarget(null)}
      />

      {callState !== "idle" && (
        <Suspense fallback={null}>
          <VoiceCallModal
            open={callState !== "idle" && !isCallMinimized && callType === "voice"}
            callState={callState}
            peer={callPeer}
            callDuration={callDuration}
            isMuted={isMuted}
            mediaError={mediaError}
            onAccept={handleAcceptCall}
            onReject={handleRejectCall}
            onEnd={handleEndCall}
            onToggleMute={handleToggleMute}
            onRetry={handleRetryMedia}
            onCloseError={cleanupCallState}
            onMinimize={() => setIsCallMinimized(true)}
          />

          <VideoCallModal
            open={callState !== "idle" && !isCallMinimized && callType === "video"}
            callState={callState}
            peer={callPeer}
            callDuration={callDuration}
            isMuted={isMuted}
            isCameraOff={isCameraOff}
            localStream={localStream}
            remoteStream={remoteStream}
            mediaError={mediaError}
            onAccept={handleAcceptCall}
            onReject={handleRejectCall}
            onEnd={handleEndCall}
            onToggleMute={handleToggleMute}
            onToggleCamera={handleToggleCamera}
            onRetry={handleRetryMedia}
            onFallbackVoice={handleFallbackVoice}
            onCloseError={cleanupCallState}
            onMinimize={() => setIsCallMinimized(true)}
          />

          <MinimizedCallBar
            open={callState !== "idle" && isCallMinimized && callState !== "error"}
            callType={callType}
            callState={callState}
            peer={callPeer}
            callDuration={callDuration}
            isMuted={isMuted}
            remoteStream={remoteStream}
            onExpand={() => setIsCallMinimized(false)}
            onToggleMute={handleToggleMute}
            onEnd={callState === "incoming" ? handleRejectCall : handleEndCall}
          />
        </Suspense>
      )}
    </div>
  );
}
