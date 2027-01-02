import React, { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import lazyWithRetry from '../utilis/lazyWithRetry';
import { useNavigate } from 'react-router-dom';
import { Menu, MessageSquareText, Bookmark, RefreshCw } from 'lucide-react';
import axios from 'axios';
import { toast } from 'react-toastify';
import { getStoredUser, getStoredToken } from '../utilis/authStorage';
import {
  clearSidebarCache,
  readSidebarCache,
  writeSidebarCache,
} from '../utilis/sidebarCache';
import { touchRecent, loadRecent } from '../utilis/recentChats';
import {
  clearAll as clearMessageCache,
  getCached as getCachedMessages,
  invalidate as invalidateMessageCache,
  markPrefetched,
  setCached as setCachedMessages,
  shouldPrefetch,
} from '../utilis/messageCache';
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
  chatPreferencesRoute,
  updateChatPreferenceRoute,
  voiceCallRoute,
  videoCallRoute,
  markDeliveredRoute,
  finalizeCallRoute,
  GroupvoiceCallRoute,
  GroupvideoCallRoute,
  getAllMessageRoute,
  getGroupMessagesRoute,
  getChannelMessagesRoute,
  savedItemsRoute,
  savedItemIdsRoute,
  iceServersRoute,
} from '../utilis/APIRoutes';

const CALL_RING_TIMEOUT_MS = 40000;

let fallbackDeviceKey = "";
function resetTabDeviceKey() {
  fallbackDeviceKey = "";
  try {
    sessionStorage.removeItem("rq:peer:deviceKey");
  } catch {
    // ignore
  }
}

function getTabDeviceKey() {
  try {
    const existing = sessionStorage.getItem("rq:peer:deviceKey");
    if (existing && /^[a-z0-9]{8}$/.test(existing)) return existing;
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let key = "";
    for (let i = 0; i < 8; i += 1) {
      key += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    sessionStorage.setItem("rq:peer:deviceKey", key);
    return key;
  } catch {
    if (!fallbackDeviceKey) {
      const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
      let key = "";
      for (let i = 0; i < 8; i += 1) {
        key += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      fallbackDeviceKey = key;
    }
    return fallbackDeviceKey;
  }
}

const Notes = lazyWithRetry(() => import('../components/Notes'));
const UserProfileModal = lazyWithRetry(() => import('../components/UserProfileModal'));
const ThreadsView = lazyWithRetry(() => import('../components/ThreadsView'));
const SavedItemsView = lazyWithRetry(() => import('../components/SavedItemsView'));
const AdminPanel = lazyWithRetry(() => import('./AdminLandingpage'));
const GroupCallModal = lazyWithRetry(() => import('../components/GroupCallModal'));
const IncomingGroupCall = lazyWithRetry(() => import('../components/IncomingGroupCall'));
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

  const initialUid = (() => {
    try {
      const raw = getStoredUser();
      return raw ? JSON.parse(raw) : "";
    } catch {
      return "";
    }
  })();
  const initialSidebar = (() => {
    if (!initialUid) return null;
    return readSidebarCache("", initialUid);
  })();

  const [contacts, setContacts] = useState(() =>
    initialSidebar?.contacts?.length
      ? { users: initialSidebar.contacts }
      : []
  );
  const [currentUser, setCurrentUser] = useState(initialUid || undefined);
  const [currentChat, setCurrentChat] = useState(undefined);
  const [currentChannel, setCurrentChannel] = useState(undefined);
  const [notifications, setNotifications] = useState(
    () => initialSidebar?.notifications || []
  );
  const [showChat, setShowChat] = useState(false);
  const [showNote, setShowNote] = useState()
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [userDetails, setUserDetails] = useState();
  const [closeChatContainer, setCloseChatContainer] = useState()
  const [closeNoteContainer, setCloseNoteContainer] = useState()
  const [groupChats, setGroupChats] = useState(
    () => initialSidebar?.groups || []
  );
  const [showChannel, setShowChannel] = useState(false)
  const [closeChannelContainer, setCloseChannelContainer] = useState()
  const [channels, setChannels] = useState(
    () => initialSidebar?.channels || []
  );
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
  const [profileModalUser, setProfileModalUser] = useState(null);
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
  const [groupCall, setGroupCall] = useState(null); // { callId, chatId, groupName, type }
  const [groupParticipants, setGroupParticipants] = useState([]);
  const [groupLocalStream, setGroupLocalStream] = useState(null);
  const [groupRemoteStreams, setGroupRemoteStreams] = useState({});
  const [groupMuted, setGroupMuted] = useState(false);
  const [groupCameraOff, setGroupCameraOff] = useState(false);
  const [incomingGroupCall, setIncomingGroupCall] = useState(null);
  const [activeGroupCallStatus, setActiveGroupCallStatus] = useState(null);
  const [convPrefs, setConvPrefs] = useState({});
  const convPrefsRef = useRef({});
  convPrefsRef.current = convPrefs;
  const groupCallRef = useRef(null);
  const groupParticipantsRef = useRef([]);
  const groupLocalStreamRef = useRef(null);
  const groupMediaCallsRef = useRef(new Map()); // userId -> MediaConnection
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [remoteMuted, setRemoteMuted] = useState(false);
  const [remoteCameraOff, setRemoteCameraOff] = useState(false);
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
  const incomingTimeoutRef = useRef(null);
  const inviteAckTimerRef = useRef(null);
  const connectionTimerRef = useRef(null);
  const callRetryTimerRef = useRef(null);
  const durationTimerRef = useRef(null);
  const iceDisconnectTimerRef = useRef(null);
  const statsWatchdogRef = useRef(null);
  const lastInboundBytesRef = useRef(0);
  const staleStatsCountRef = useRef(0);
  const pendingAcceptRef = useRef(false);
  const activeCallIdRef = useRef("");
  const callerPeerIdRef = useRef("");
  const fallbackCallTimerRef = useRef(null);
  const finalizedRef = useRef(false);
  const endingGuardRef = useRef(false);
  const pendingEndEmitRef = useRef(null);
  const pendingEndTimerRef = useRef(null);
  const isMutedRef = useRef(false);
  const isCameraOffRef = useRef(false);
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
    const onOpenProfile = (e) => {
      const detail = e?.detail;
      if (!detail?.id) return;
      setProfileModalUser(detail);
    };
    window.addEventListener("rq-open-user-profile", onOpenProfile);
    return () => window.removeEventListener("rq-open-user-profile", onOpenProfile);
  }, []);

  useEffect(() => {
    initCallAudioUnlock();
    return initNotificationAudioUnlock();
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    axios
      .get(chatPreferencesRoute)
      .then((res) => {
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        const map = {};
        for (const p of list) {
          if (p?.conversationType && p?.conversationId) {
            map[`${p.conversationType}:${p.conversationId}`] = p;
          }
        }
        setConvPrefs(map);
      })
      .catch(() => {});
  }, [currentUser]);

  const handleUpdateConvPref = useCallback(
    async ({ conversationType, conversationId, pinned, muteDuration, theme: nextTheme }) => {
      if (!conversationType || !conversationId) return;
      try {
        const body = {};
        if (pinned !== undefined) body.pinned = Boolean(pinned);
        if (muteDuration !== undefined) body.muteDuration = muteDuration;
        if (nextTheme !== undefined) body.theme = nextTheme;
        const res = await axios.put(
          updateChatPreferenceRoute(conversationType, conversationId),
          body
        );
        const updated = res.data?.data;
        if (updated) {
          setConvPrefs((prev) => ({
            ...prev,
            [`${updated.conversationType}:${updated.conversationId}`]: updated,
          }));
        }
      } catch (err) {
        toast.error(err?.response?.data?.msg || "Could not update chat preference", {
          toastId: "conv-pref-err",
        });
      }
    },
    []
  );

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
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isCameraOffRef.current = isCameraOff;
  }, [isCameraOff]);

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
      if (pendingEndEmitRef.current) {
        const pending = pendingEndEmitRef.current;
        pendingEndEmitRef.current = null;
        if (pendingEndTimerRef.current) {
          clearTimeout(pendingEndTimerRef.current);
          pendingEndTimerRef.current = null;
        }
        sock.emit(pending.event, pending.payload);
      }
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
        if (String(currentChatRef.current?._id || "") !== String(matched._id)) {
          invalidateMessageCache(userDetails?.orgId, userDetails._id, matched._id);
        }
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
        if (String(currentChatRef.current?._id || "") !== String(payload.chatId)) {
          invalidateMessageCache(userDetails?.orgId, userDetails?._id, payload.chatId);
        }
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
        if (String(currentChatRef.current?._id || "") !== String(payload.channelId)) {
          invalidateMessageCache(userDetails?.orgId, userDetails?._id, payload.channelId);
        }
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
      finalizedRef.current = false;
      activeCallIdRef.current = String(
        payload?.callId || payload?.callMessageId || ""
      ).trim();
      callerPeerIdRef.current =
        typeof payload?.callerPeerId === "string"
          ? payload.callerPeerId.trim()
          : "";
      console.log(
        `[call] step=incoming role=callee platform=web callId=${
          activeCallIdRef.current || "none"
        } type=${type}`
      );
      setRemoteMuted(false);
      setRemoteCameraOff(false);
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
      if (incomingTimeoutRef.current) {
        clearTimeout(incomingTimeoutRef.current);
      }
      incomingTimeoutRef.current = setTimeout(() => {
        incomingTimeoutRef.current = null;
        if (callStateRef.current === "incoming") {
          cleanupCallState();
        }
      }, CALL_RING_TIMEOUT_MS + 5000);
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

    const handleCallMediaState = (payload = {}) => {
      if (callStateRef.current === "idle") return;
      const peerName = callPeerRef.current?.username;
      if (
        peerName &&
        payload?.from &&
        String(payload.from).trim().toLowerCase() !==
          String(peerName).trim().toLowerCase()
      ) {
        return;
      }
      if (typeof payload?.muted === "boolean") {
        setRemoteMuted(payload.muted);
      }
      if (typeof payload?.cameraOff === "boolean") {
        setRemoteCameraOff(payload.cameraOff);
      }
    };

    const handleCallRinging = (payload = {}) => {
      if (callStateRef.current !== "outgoing") return;
      const peerId = String(callPeerRef.current?._id || "");
      const fromId = String(payload?.from || "");
      if (peerId && fromId && peerId !== fromId) return;
      setCallState("ringing");
      startRingback();
    };

    const handleCallHandledElsewhere = (payload = {}) => {
      if (callStateRef.current !== "incoming") return;
      const fromVal = String(payload?.from || "").trim();
      const activePeer = callPeerRef.current;
      if (
        fromVal &&
        activePeer?._id &&
        String(activePeer._id) !== fromVal &&
        String(activePeer.username || "") !== fromVal
      ) {
        return;
      }
      cleanupCallState();
      toast.info(
        payload?.by === "rejected"
          ? "Declined on another device"
          : "Answered on another device",
        { toastId: "call-handled-elsewhere" }
      );
    };

    const onGroupCallIncoming = (payload = {}) => {
      if (!payload?.callId || !payload?.chatId) return;
      if (callStateRef.current !== "idle" || groupCallRef.current) return;
      setIncomingGroupCall(payload);
      startRingtone();
      showIncomingCallAlert({
        callerName: payload?.starter?.name || payload?.groupName || "Group",
        callType: payload?.type || "voice",
      });
    };

    const onGroupCallParticipantJoined = ({ chatId, participant } = {}) => {
      if (!groupCallRef.current || String(groupCallRef.current.chatId) !== String(chatId)) {
        return;
      }
      if (!participant?.userId) return;
      setGroupParticipants((prev) => {
        if (prev.some((p) => String(p.userId) === String(participant.userId))) {
          return prev;
        }
        const next = [...prev, participant];
        groupParticipantsRef.current = next;
        return next;
      });
    };

    const onGroupCallParticipantLeft = ({ chatId, userId } = {}) => {
      if (!groupCallRef.current || String(groupCallRef.current.chatId) !== String(chatId)) {
        return;
      }
      const uid = String(userId || "");
      const mc = groupMediaCallsRef.current.get(uid);
      if (mc) {
        try {
          mc.close();
        } catch {
          // ignore
        }
        groupMediaCallsRef.current.delete(uid);
      }
      setGroupRemoteStreams((prev) => {
        const next = { ...prev };
        delete next[uid];
        return next;
      });
      setGroupParticipants((prev) => {
        const next = prev.filter((p) => String(p.userId) !== uid);
        groupParticipantsRef.current = next;
        return next;
      });
    };

    const onGroupCallParticipantMedia = ({ chatId, userId, muted, cameraOff } = {}) => {
      if (!groupCallRef.current || String(groupCallRef.current.chatId) !== String(chatId)) {
        return;
      }
      const uid = String(userId || "");
      setGroupParticipants((prev) => {
        const next = prev.map((p) =>
          String(p.userId) === uid
            ? {
                ...p,
                ...(typeof muted === "boolean" ? { muted } : {}),
                ...(typeof cameraOff === "boolean" ? { cameraOff } : {}),
              }
            : p
        );
        groupParticipantsRef.current = next;
        return next;
      });
    };

    const onGroupCallEnded = ({ chatId, callId } = {}) => {
      setIncomingGroupCall((prev) =>
        prev && String(prev.callId) === String(callId) ? null : prev
      );
      setActiveGroupCallStatus((prev) =>
        prev && String(prev.chatId) === String(chatId) ? null : prev
      );
      if (groupCallRef.current && String(groupCallRef.current.chatId) === String(chatId)) {
        stopCallSounds();
        stopIncomingCallAlert();
        for (const mc of groupMediaCallsRef.current.values()) {
          try {
            mc.close();
          } catch {
            // ignore
          }
        }
        groupMediaCallsRef.current.clear();
        if (groupLocalStreamRef.current) {
          groupLocalStreamRef.current.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              // ignore
            }
          });
          groupLocalStreamRef.current = null;
        }
        groupCallRef.current = null;
        groupParticipantsRef.current = [];
        setGroupLocalStream(null);
        setGroupRemoteStreams({});
        setGroupParticipants([]);
        setGroupCall(null);
        toast.info("Group call ended", { toastId: "group-call-ended" });
      }
    };

    const onGroupCallError = ({ code } = {}) => {
      if (code === "FULL") {
        toast.error("Group call is full", { toastId: "group-call-full" });
      }
    };

    const handleRemoteCallAccepted = ({ from, peerId, callId } = {}) => {
      if (callStateRef.current !== "outgoing" && callStateRef.current !== "ringing") {
        return;
      }
      if (
        callId &&
        activeCallIdRef.current &&
        String(callId) !== activeCallIdRef.current
      ) {
        return;
      }
      console.log(
        `[call] step=accepted role=caller platform=web callId=${
          callId || activeCallIdRef.current || "none"
        } hasPeerId=${Boolean(peerId)}`
      );
      stopCallSounds();
      if (inviteAckTimerRef.current) {
        clearTimeout(inviteAckTimerRef.current);
        inviteAckTimerRef.current = null;
      }
      if (noAnswerTimerRef.current) {
        clearTimeout(noAnswerTimerRef.current);
        noAnswerTimerRef.current = null;
      }
      if (incomingTimeoutRef.current) {
        clearTimeout(incomingTimeoutRef.current);
        incomingTimeoutRef.current = null;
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
                ...(activeCallIdRef.current ? { callId: activeCallIdRef.current } : {}),
              });
            }
            toast.error("Connection failed", { toastId: "call-conn-failed" });
            cleanupCallState();
          }
        }, 20000);
      }

      const targetPeer = callPeerRef.current;
      const type = callTypeRef.current;
      const targetPeerId =
        typeof peerId === "string" && peerId.trim()
          ? peerId.trim()
          : targetPeer?._id
          ? `rq-${targetPeer._id}`
          : "";

      const placeMediaCall = () => {
        if (!peerRef.current || peerRef.current.destroyed || !targetPeerId || !localStreamRef.current) return;
        console.log(
          `[call] step=peercall role=caller platform=web callId=${
            activeCallIdRef.current || "none"
          }`
        );
        const mediaCall = peerRef.current.call(targetPeerId, localStreamRef.current, {
          metadata: {
            callType: type,
            callerId: userDetails?._id || "",
            callerName: username || "",
            callerAvatar: userDetails?.profilePicture || "",
            ...(activeCallIdRef.current ? { callId: activeCallIdRef.current } : {}),
          },
        });
        if (mediaCall) {
          attachMediaCallEvents(mediaCall, type);
        }
      };

      if (!activeMediaCallRef.current && targetPeerId && localStreamRef.current) {
        placeMediaCall();
      }
    };

    const onPrefsUpdated = (pref) => {
      if (!pref?.conversationType || !pref?.conversationId) return;
      setConvPrefs((prev) => ({
        ...prev,
        [`${pref.conversationType}:${pref.conversationId}`]: pref,
      }));
    };

    sock.on("conversation:prefs-updated", onPrefsUpdated);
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
    sock.on("call-media-state", handleCallMediaState);
    sock.on("call-ringing", handleCallRinging);
    sock.on("call-handled-elsewhere", handleCallHandledElsewhere);
    sock.on("group-call:incoming", onGroupCallIncoming);
    sock.on("group-call:participant-joined", onGroupCallParticipantJoined);
    sock.on("group-call:participant-left", onGroupCallParticipantLeft);
    sock.on("group-call:participant-media", onGroupCallParticipantMedia);
    sock.on("group-call:ended", onGroupCallEnded);
    sock.on("group-call:error", onGroupCallError);

    if (sock.connected) {
      handleConnect();
    }

    return () => {
      sock.off("conversation:prefs-updated", onPrefsUpdated);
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
      sock.off("call-media-state", handleCallMediaState);
      sock.off("call-ringing", handleCallRinging);
      sock.off("call-handled-elsewhere", handleCallHandledElsewhere);
      sock.off("group-call:incoming", onGroupCallIncoming);
      sock.off("group-call:participant-joined", onGroupCallParticipantJoined);
      sock.off("group-call:participant-left", onGroupCallParticipantLeft);
      sock.off("group-call:participant-media", onGroupCallParticipantMedia);
      sock.off("group-call:ended", onGroupCallEnded);
      sock.off("group-call:error", onGroupCallError);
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

  const emitEndCallWithRetry = useCallback(
    (type, toUsername) => {
      if (!toUsername) return;
      const event = type === "voice" ? "end-voice-call" : "end-video-call";
      const payload = { from: userDetails?.username, to: toUsername };
      if (socket.current?.connected) {
        socket.current.emit(event, payload);
        return;
      }
      pendingEndEmitRef.current = { event, payload };
      if (pendingEndTimerRef.current) clearTimeout(pendingEndTimerRef.current);
      pendingEndTimerRef.current = setTimeout(() => {
        pendingEndTimerRef.current = null;
        const pending = pendingEndEmitRef.current;
        if (pending && socket.current?.connected) {
          pendingEndEmitRef.current = null;
          socket.current.emit(pending.event, pending.payload);
        }
      }, 1500);
    },
    [userDetails?.username]
  );

  const finalizeCallRecord = useCallback((status) => {
    const callMsgId = activeCallMessageIdRef.current;
    if (!callMsgId || finalizedRef.current) return;
    finalizedRef.current = true;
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
    if (endingGuardRef.current) return;
    endingGuardRef.current = true;
    try {
      stopRingtone();
      activeCallMessageIdRef.current = null;
      activeCallIdRef.current = "";
      callerPeerIdRef.current = "";
      callConnectedAtRef.current = null;
      pendingAcceptRef.current = false;
      if (fallbackCallTimerRef.current) {
        clearTimeout(fallbackCallTimerRef.current);
        fallbackCallTimerRef.current = null;
      }
      if (noAnswerTimerRef.current) {
        clearTimeout(noAnswerTimerRef.current);
        noAnswerTimerRef.current = null;
      }
      if (incomingTimeoutRef.current) {
        clearTimeout(incomingTimeoutRef.current);
        incomingTimeoutRef.current = null;
      }
      if (inviteAckTimerRef.current) {
        clearTimeout(inviteAckTimerRef.current);
        inviteAckTimerRef.current = null;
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
      if (iceDisconnectTimerRef.current) {
        clearTimeout(iceDisconnectTimerRef.current);
        iceDisconnectTimerRef.current = null;
      }
      if (statsWatchdogRef.current) {
        clearInterval(statsWatchdogRef.current);
        statsWatchdogRef.current = null;
      }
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
      stopAllMediaTracks();
      setCallDuration(0);
      setIsMuted(false);
      setIsCameraOff(false);
      setRemoteMuted(false);
      setRemoteCameraOff(false);
      setMediaError("");
      setCallPeer(null);
      setIsCallMinimized(false);
      setCallState("idle");
    } finally {
      endingGuardRef.current = false;
    }
  }, [stopRingtone, stopAllMediaTracks]);

  const attachMediaCallEvents = useCallback(
    (mediaCall, type) => {
      activeMediaCallRef.current = mediaCall;
      const pc = mediaCall.peerConnection;
      const handleStateFailure = (status = "failed") => {
        if (callStateRef.current === "idle") return;
        const p = callPeerRef.current;
        const t = callTypeRef.current;
        finalizeCallRecord(status);
        if (p?.username) {
          emitEndCallWithRetry(t, p.username);
        }
        cleanupCallState();
      };

      if (pc && typeof pc.addEventListener === "function") {
        const onIceOrConnChange = () => {
          const ice = pc.iceConnectionState;
          const conn = pc.connectionState;
          if (ice === "failed" || conn === "failed") {
            handleStateFailure("failed");
            return;
          }
          if (ice === "disconnected" || conn === "disconnected") {
            if (!iceDisconnectTimerRef.current) {
              iceDisconnectTimerRef.current = setTimeout(() => {
                iceDisconnectTimerRef.current = null;
                if (
                  callStateRef.current !== "idle" &&
                  (pc.iceConnectionState === "disconnected" ||
                    pc.connectionState === "disconnected")
                ) {
                  handleStateFailure("failed");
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
        pc.addEventListener("iceconnectionstatechange", onIceOrConnChange);
        pc.addEventListener("connectionstatechange", onIceOrConnChange);
      }

      mediaCall.on("stream", (stream) => {
        console.log(
          `[call] step=connected role=${
            callerPeerIdRef.current ? "callee" : "caller"
          } platform=web`
        );
        if (fallbackCallTimerRef.current) {
          clearTimeout(fallbackCallTimerRef.current);
          fallbackCallTimerRef.current = null;
        }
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
        if (callRetryTimerRef.current) {
          clearTimeout(callRetryTimerRef.current);
          callRetryTimerRef.current = null;
        }
        stopRingtone();
        setRemoteStream(stream);
        setCallState("connected");
        if (!callConnectedAtRef.current) {
          callConnectedAtRef.current = new Date().toISOString();
        }
        const peerName = callPeerRef.current?.username;
        if (peerName && socket.current?.connected) {
          socket.current.emit("call-media-state", {
            to: peerName,
            muted: isMutedRef.current,
            cameraOff: isCameraOffRef.current,
          });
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
        if (pc && typeof pc.getStats === "function" && !statsWatchdogRef.current) {
          lastInboundBytesRef.current = 0;
          staleStatsCountRef.current = 0;
          statsWatchdogRef.current = setInterval(async () => {
            if (callStateRef.current !== "connected") return;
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
                  handleStateFailure("failed");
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
        if (callStateRef.current !== "idle") {
          finalizeCallRecord(callConnectedAtRef.current ? "completed" : "failed");
          cleanupCallState();
        }
      });
      mediaCall.on("error", () => {
        if (activeMediaCallRef.current !== mediaCall) return;
        if (callStateRef.current !== "idle") {
          finalizeCallRecord(callConnectedAtRef.current ? "completed" : "failed");
          cleanupCallState();
        }
      });
    },
    [stopRingtone, cleanupCallState, finalizeCallRecord, emitEndCallWithRetry]
  );

  const getMyPeerId = useCallback(() => {
    if (!userDetails?._id) return "";
    return `rq-${userDetails._id}-${getTabDeviceKey()}`;
  }, [userDetails?._id]);

  // Single PeerJS instance per authenticated tab (configured for Render/production)
  useEffect(() => {
    if (!userDetails?._id) return;
    let cancelled = false;
    let reconnectAttempt = 0;
    let unavailableRetry = 0;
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
      const peer = new Peer(getMyPeerId(), {
        ...(peerHost ? { host: peerHost } : {}),
        ...(peerPort ? { port: peerPort } : {}),
        path: peerPath,
        secure: peerSecure,
        config: { iceServers: iceServersRef.current },
      });
      peerRef.current = peer;

      peer.on("open", () => {
        reconnectAttempt = 0;
        unavailableRetry = 0;
        if (process.env.NODE_ENV !== "production") {
          console.log("[call] peer id ready");
        }
      });

      peer.on("call", (incomingCall) => {
        const meta = incomingCall.metadata || {};
        if (meta.groupCallId) {
          const active = groupCallRef.current;
          const callerUid = String(incomingCall.peer || "")
            .replace(/^rq-/, "")
            .split("-")[0];
          const isValidMember = groupParticipantsRef.current.some(
            (p) => String(p.userId) === callerUid
          );
          if (
            !active ||
            String(active.callId) !== String(meta.groupCallId) ||
            !isValidMember ||
            !groupLocalStreamRef.current
          ) {
            try {
              incomingCall.close();
            } catch {
              // ignore
            }
            return;
          }
          incomingCall.answer(groupLocalStreamRef.current);
          groupMediaCallsRef.current.set(callerUid, incomingCall);
          incomingCall.on("stream", (remoteStream) => {
            setGroupRemoteStreams((prev) => ({ ...prev, [callerUid]: remoteStream }));
          });
          incomingCall.on("close", () => {
            groupMediaCallsRef.current.delete(callerUid);
            setGroupRemoteStreams((prev) => {
              const next = { ...prev };
              delete next[callerUid];
              return next;
            });
          });
          return;
        }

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

        if (callStateRef.current === "connected" && activeMediaCallRef.current) {
          try {
            incomingCall.close();
          } catch {
            // ignore
          }
          return;
        }

        const expectedPeer = callPeerRef.current;
        const expectedCallerId = expectedPeer?._id ? String(expectedPeer._id) : "";
        const metaCallerId = meta.callerId ? String(meta.callerId) : "";
        const matchesPeer =
          !expectedCallerId ||
          !metaCallerId ||
          expectedCallerId === metaCallerId ||
          (callerPeerIdRef.current && incomingCall.peer === callerPeerIdRef.current);

        if (
          (callStateRef.current === "connecting" || pendingAcceptRef.current) &&
          localStreamRef.current &&
          matchesPeer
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
          console.log(
            `[call] step=answer role=${
              callerPeerIdRef.current ? "callee" : "caller"
            } platform=web`
          );
          incomingCall.answer(localStreamRef.current);
          attachMediaCallEvents(incomingCall, type);
          return;
        }

        incomingMediaCallRef.current = incomingCall;
        if (callStateRef.current === "idle") {
          finalizedRef.current = false;
      activeCallIdRef.current = String(
        payload?.callId || payload?.callMessageId || ""
      ).trim();
      callerPeerIdRef.current =
        typeof payload?.callerPeerId === "string"
          ? payload.callerPeerId.trim()
          : "";
      console.log(
        `[call] step=incoming role=callee platform=web callId=${
          activeCallIdRef.current || "none"
        } type=${type}`
      );
      setRemoteMuted(false);
      setRemoteCameraOff(false);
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
      peer.on("error", (err) => {
        if (err?.type === "unavailable-id" && unavailableRetry < 3) {
          unavailableRetry += 1;
          if (process.env.NODE_ENV !== "production") {
            console.log(`[call] peer unavailable-id retry=${unavailableRetry}`);
          }
          resetTabDeviceKey();
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          createPeer();
          return;
        }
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

      finalizedRef.current = false;
      activeCallIdRef.current = String(
        payload?.callId || payload?.callMessageId || ""
      ).trim();
      callerPeerIdRef.current =
        typeof payload?.callerPeerId === "string"
          ? payload.callerPeerId.trim()
          : "";
      console.log(
        `[call] step=incoming role=callee platform=web callId=${
          activeCallIdRef.current || "none"
        } type=${type}`
      );
      setRemoteMuted(false);
      setRemoteCameraOff(false);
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

        const eventName =
          type === "voice" ? "outgoing-voice-call" : "outgoing-video-call";
        const clientCallId = `${userDetails._id}:${Date.now()}:${Math.random()
          .toString(36)
          .slice(2, 8)}`;
        activeCallIdRef.current = clientCallId;
        callerPeerIdRef.current = "";
        let acked = false;
        inviteAckTimerRef.current = setTimeout(() => {
          if (!acked && callStateRef.current === "outgoing") {
            finalizeCallRecord("failed");
            toast.error("Could not reach user", { toastId: "call-unreachable" });
            cleanupCallState();
          }
        }, 5000);

        console.log(
          `[call] step=invite role=caller platform=web callId=${clientCallId} type=${type}`
        );
        socket.current?.emit(
          eventName,
          {
            from: userDetails.username,
            to: target.username,
            toUserId: String(target._id),
            profilePicture: userDetails.profilePicture || "",
            callId: clientCallId,
            callerPeerId: getMyPeerId(),
          },
          (ack) => {
            acked = true;
            if (ack?.callId) {
              activeCallIdRef.current = String(ack.callId);
            }
            console.log(
              `[call] step=ack role=caller platform=web callId=${
                activeCallIdRef.current || clientCallId
              } ok=${Boolean(ack?.ok)} delivered=${Boolean(ack?.delivered)}`
            );
            if (inviteAckTimerRef.current) {
              clearTimeout(inviteAckTimerRef.current);
              inviteAckTimerRef.current = null;
            }
            if (!ack?.ok || (ack?.offline && !ack?.pushed)) {
              finalizeCallRecord("missed");
              toast.info(`${target.username} is offline / unavailable`, {
                toastId: "call-offline",
              });
              cleanupCallState();
              return;
            }
            if (ack?.delivered && callStateRef.current === "outgoing") {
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
        }, CALL_RING_TIMEOUT_MS);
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
    if (incomingTimeoutRef.current) {
      clearTimeout(incomingTimeoutRef.current);
      incomingTimeoutRef.current = null;
    }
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
        console.log(
          `[call] step=accept role=callee platform=web callId=${
            activeCallIdRef.current || "none"
          }`
        );
        socket.current?.emit("accept-incoming-call", {
          to: peer.username,
          callType: type,
          peerId: getMyPeerId(),
          ...(activeCallIdRef.current ? { callId: activeCallIdRef.current } : {}),
        });
      }

      if (incomingMediaCallRef.current) {
        console.log("[call] step=answer role=callee platform=web");
        incomingMediaCallRef.current.answer(stream);
        attachMediaCallEvents(incomingMediaCallRef.current, type);
        incomingMediaCallRef.current = null;
      } else {
        pendingAcceptRef.current = true;
        if (callerPeerIdRef.current && !fallbackCallTimerRef.current) {
          const targetCallerPeer = callerPeerIdRef.current;
          fallbackCallTimerRef.current = setTimeout(() => {
            fallbackCallTimerRef.current = null;
            if (
              callStateRef.current !== "connecting" ||
              activeMediaCallRef.current ||
              !localStreamRef.current ||
              !peerRef.current ||
              peerRef.current.destroyed
            ) {
              return;
            }
            console.log("[call] step=peercall role=callee platform=web");
            const fallbackCall = peerRef.current.call(
              targetCallerPeer,
              localStreamRef.current,
              {
                metadata: {
                  callType: type,
                  callerId: userDetails?._id || "",
                  callerName: userDetails?.username || "",
                  ...(activeCallIdRef.current
                    ? { callId: activeCallIdRef.current }
                    : {}),
                  isFallback: true,
                },
              }
            );
            if (fallbackCall) {
              attachMediaCallEvents(fallbackCall, type);
            }
          }, 4000);
        }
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
    getMyPeerId,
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
      emitEndCallWithRetry(type, peer.username);
    }
    cleanupCallState();
  }, [cleanupCallState, finalizeCallRecord, emitEndCallWithRetry]);

  const handleToggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
    const peerName = callPeerRef.current?.username;
    if (peerName && socket.current?.connected) {
      socket.current.emit("call-media-state", {
        to: peerName,
        muted: nextMuted,
        cameraOff: isCameraOffRef.current,
      });
    }
  }, [isMuted]);

  const handleToggleCamera = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextOff = !isCameraOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setIsCameraOff(nextOff);
    const peerName = callPeerRef.current?.username;
    if (peerName && socket.current?.connected) {
      socket.current.emit("call-media-state", {
        to: peerName,
        muted: isMutedRef.current,
        cameraOff: nextOff,
      });
    }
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
      const hasCachedContacts = contactsRef.current.length > 0;
      if (!background && !hasCachedContacts) {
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
            const sig = (arr) =>
              arr
                .map(
                  (u) =>
                    `${String(u?._id || "")}:${String(u?.username || "")}:${String(
                      u?.profilePicture || ""
                    )}:${String(u?.presence || "")}`
                )
                .join("|");
            if (sig(existing) === sig(incoming)) {
              return prev;
            }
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
        if (!append) {
          writeSidebarCache(
            { contacts: incoming },
            userDetails?.orgId,
            currentUser
          );
        }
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
    [currentUser, userDetails?.orgId]
  );

  useEffect(() => {
    clearMessageCache();
    return () => {
      if (!getStoredUser()) {
        clearSidebarCache();
      }
    };
  }, [currentUser]);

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
    if (!currentUser) return;
    writeSidebarCache(
      {
        groups: groupChats,
        channels,
        notifications,
      },
      userDetails?.orgId,
      currentUser
    );
  }, [currentUser, userDetails?.orgId, groupChats, channels, notifications]);

  useEffect(() => {
    clearMessageCache();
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

        const convTypeKey =
          notif.type === "group"
            ? "group"
            : notif.type === "channel"
            ? "channel"
            : "dm";
        const prefEntry =
          convPrefsRef.current[`${convTypeKey}:${String(notif.conversationId || "")}`];
        const mutedUntilTs = prefEntry?.mutedUntil
          ? new Date(prefEntry.mutedUntil).getTime()
          : 0;
        const isMutedChat =
          !isCallNotif && Number.isFinite(mutedUntilTs) && mutedUntilTs > Date.now();

        if (!isCallNotif && !isMutedChat) {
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

        if (!isMutedChat) {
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

  const prefetchConversation = useCallback(
    async ({ type, id, name }) => {
      const uid = userDetails?._id ? String(userDetails._id) : "";
      const oid = userDetails?.orgId ? String(userDetails.orgId) : "";
      const cid = id ? String(id) : "";
      if (!uid || !cid) return;
      if (getCachedMessages(oid, uid, cid)) return;
      if (!shouldPrefetch(oid, uid, cid)) return;
      markPrefetched(oid, uid, cid);

      try {
        let items = [];
        let hasMore = false;
        let nextCursor = null;
        if (type === "channel") {
          const res = await axios.get(`${getChannelMessagesRoute}/${cid}/${uid}`, {
            params: { limit: 30 },
          });
          if (!res.data?.success) return;
          items = res.data.data || [];
          hasMore = Boolean(res.data.hasMore);
          nextCursor = res.data.nextCursor || null;
        } else if (type === "group") {
          const res = await axios.get(`${getGroupMessagesRoute}/${cid}/${uid}`, {
            params: { limit: 30 },
          });
          if (!res.data?.success) return;
          items = res.data.data || [];
          hasMore = Boolean(res.data.hasMore);
          nextCursor = res.data.nextCursor || null;
        } else if (name) {
          const res = await axios.post(getAllMessageRoute, {
            from: userDetails?.username,
            to: name,
            limit: 30,
          });
          items = Array.isArray(res.data) ? res.data : res.data?.data || [];
          hasMore = Boolean(res.data?.hasMore);
          nextCursor = res.data?.nextCursor || null;
        } else {
          return;
        }

        setCachedMessages(oid, uid, cid, {
          messages: items,
          cursor: nextCursor,
          hasMore,
        });
      } catch {
        // ignore background prefetch failures
      }
    },
    [userDetails?._id, userDetails?.orgId, userDetails?.username]
  );

  // Sequential prefetch of top 5 Recent conversations after initial sidebar load
  useEffect(() => {
    if (!userDetails?._id || contactsLoading) return undefined;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return undefined;
    }
    let cancelled = false;
    const recent = loadRecent(userDetails._id, userDetails.orgId || "").slice(0, 5);
    (async () => {
      for (const entry of recent) {
        if (cancelled) break;
        if (typeof document !== "undefined" && document.visibilityState !== "visible") {
          break;
        }
        await prefetchConversation({
          type: entry.type,
          id: entry.id,
          name: entry.name,
        });
        if (cancelled) break;
        await new Promise((r) => setTimeout(r, 180));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userDetails?._id, userDetails?.orgId, contactsLoading, prefetchConversation]);

  // Hover prefetch from sidebar rows (debounced in SidebarItem)
  useEffect(() => {
    const onPrefetchHover = (e) => {
      const label = String(e?.detail?.label || "").trim().toLowerCase();
      if (!label || !userDetails?._id) return;
      const contact = (contactsRef.current || []).find(
        (c) => String(c?.username || "").trim().toLowerCase() === label
      );
      if (contact?._id) {
        prefetchConversation({ type: "dm", id: contact._id, name: contact.username });
        return;
      }
      const grp = (groupChatsRef.current || []).find(
        (g) => String(g?.chatName || "").trim().toLowerCase() === label
      );
      if (grp?._id) {
        prefetchConversation({ type: "group", id: grp._id, name: grp.chatName });
        return;
      }
      const ch = (channelsRef.current || []).find(
        (c) => String(c?.name || "").trim().toLowerCase() === label
      );
      if (ch?._id) {
        prefetchConversation({ type: "channel", id: ch._id, name: ch.name });
      }
    };
    window.addEventListener("rq-prefetch-conv", onPrefetchHover);
    return () => window.removeEventListener("rq-prefetch-conv", onPrefetchHover);
  }, [userDetails?._id, prefetchConversation]);

  const handleConversationCleared = useCallback((conversationType, conversationId) => {
    const cid = String(conversationId || "");
    if (!cid) return;
    invalidateMessageCache(userDetails?.orgId, userDetails?._id, cid);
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



  const cleanupGroupCall = useCallback(() => {
    stopRingtone();
    for (const mc of groupMediaCallsRef.current.values()) {
      try {
        mc.close();
      } catch {
        // ignore
      }
    }
    groupMediaCallsRef.current.clear();
    if (groupLocalStreamRef.current) {
      groupLocalStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      groupLocalStreamRef.current = null;
    }
    groupCallRef.current = null;
    groupParticipantsRef.current = [];
    setGroupLocalStream(null);
    setGroupRemoteStreams({});
    setGroupParticipants([]);
    setGroupMuted(false);
    setGroupCameraOff(false);
    setGroupCall(null);
  }, [stopRingtone]);

  const callExistingGroupPeers = useCallback((existingList, callId, chatId, type, stream) => {
    if (!peerRef.current || !stream) return;
    for (const p of existingList || []) {
      const targetUid = String(p.userId || "");
      if (!targetUid || targetUid === String(userDetails?._id || "")) continue;
      if (groupMediaCallsRef.current.has(targetUid)) continue;
      const mc = peerRef.current.call(p.peerId || `rq-${targetUid}`, stream, {
        metadata: {
          groupCallId: callId,
          chatId,
          callType: type,
        },
      });
      if (!mc) continue;
      groupMediaCallsRef.current.set(targetUid, mc);
      mc.on("stream", (remoteStream) => {
        setGroupRemoteStreams((prev) => ({ ...prev, [targetUid]: remoteStream }));
      });
      mc.on("close", () => {
        groupMediaCallsRef.current.delete(targetUid);
        setGroupRemoteStreams((prev) => {
          const next = { ...prev };
          delete next[targetUid];
          return next;
        });
      });
    }
  }, [userDetails?._id]);

  const handleStartGroupCall = useCallback(
    async (targetGroup, type = "voice") => {
      if (!targetGroup?._id || !userDetails?._id) return;
      if (callStateRef.current !== "idle" || groupCallRef.current) {
        toast.info("You are already in a call", { toastId: "call-busy" });
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === "video",
        });
        groupLocalStreamRef.current = stream;
        setGroupLocalStream(stream);
        setGroupMuted(false);
        setGroupCameraOff(type !== "video");

        let callMessageId = null;
        try {
          const msgRes = await axios.post(
            type === "video" ? GroupvideoCallRoute : GroupvoiceCallRoute,
            {
              chatId: targetGroup._id,
              sender: userDetails._id,
              message: type === "video" ? "Group Video Call" : "Group Voice Call",
            }
          );
          callMessageId = msgRes.data?.data?._id || null;
        } catch {
          // non-fatal
        }

        socket.current?.emit(
          "group-call:start",
          {
            chatId: String(targetGroup._id),
            type,
            peerId: getMyPeerId(),
            ...(callMessageId ? { callMessageId } : {}),
          },
          (ack) => {
            if (!ack?.ok) {
              cleanupGroupCall();
              if (ack?.code === "ALREADY_ACTIVE") {
                toast.info("A call is already active in this group", {
                  toastId: "group-call-active",
                });
              } else {
                toast.error("Could not start group call", {
                  toastId: "group-call-start-err",
                });
              }
              return;
            }
            const nextCall = {
              callId: ack.callId,
              chatId: String(targetGroup._id),
              groupName: targetGroup.chatName || "Group",
              type,
            };
            groupCallRef.current = nextCall;
            groupParticipantsRef.current = ack.participants || [];
            setGroupCall(nextCall);
            setGroupParticipants(ack.participants || []);
          }
        );
      } catch (err) {
        cleanupGroupCall();
        toast.error(getMediaErrorMessage(err), { toastId: "group-media-err" });
      }
    },
    [userDetails?._id, cleanupGroupCall, getMyPeerId]
  );

  const handleJoinGroupCall = useCallback(
    async (targetGroupOrInvite, explicitType = null) => {
      const chatId = String(
        targetGroupOrInvite?.chatId || targetGroupOrInvite?._id || ""
      );
      if (!chatId || !userDetails?._id) return;
      const type = explicitType || targetGroupOrInvite?.type || "voice";
      const groupName =
        targetGroupOrInvite?.groupName || targetGroupOrInvite?.chatName || "Group";

      stopRingtone();
      setIncomingGroupCall(null);

      if (callStateRef.current !== "idle" || groupCallRef.current) {
        toast.info("You are already in a call", { toastId: "call-busy" });
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === "video",
        });
        groupLocalStreamRef.current = stream;
        setGroupLocalStream(stream);
        setGroupMuted(false);
        setGroupCameraOff(type !== "video");

        socket.current?.emit("group-call:join", { chatId, peerId: getMyPeerId() }, (ack) => {
          if (!ack?.ok) {
            cleanupGroupCall();
            toast.error(
              ack?.code === "FULL"
                ? "Group call is full"
                : "Could not join group call",
              { toastId: "group-join-err" }
            );
            return;
          }
          const selfEntry = {
            userId: String(userDetails._id),
            name: userDetails.username || "You",
            avatar: userDetails.profilePicture || "",
            peerId: getMyPeerId(),
            muted: false,
            cameraOff: type !== "video",
          };
          const allParticipants = [...(ack.participants || []), selfEntry];
          const nextCall = { callId: ack.callId, chatId, groupName, type };
          groupCallRef.current = nextCall;
          groupParticipantsRef.current = allParticipants;
          setGroupCall(nextCall);
          setGroupParticipants(allParticipants);
          setActiveGroupCallStatus(null);
          callExistingGroupPeers(ack.participants || [], ack.callId, chatId, type, stream);
        });
      } catch (err) {
        cleanupGroupCall();
        toast.error(getMediaErrorMessage(err), { toastId: "group-media-err" });
      }
    },
    [userDetails?._id, userDetails?.username, userDetails?.profilePicture, stopRingtone, cleanupGroupCall, callExistingGroupPeers, getMyPeerId]
  );

  const handleDeclineGroupCall = useCallback(
    (invite, { silent = false } = {}) => {
      stopRingtone();
      setIncomingGroupCall(null);
      if (!silent && invite?.chatId && socket.current?.connected) {
        socket.current.emit("group-call:decline", {
          chatId: String(invite.chatId),
        });
      }
    },
    [stopRingtone]
  );

  const handleLeaveGroupCall = useCallback(() => {
    const active = groupCallRef.current;
    if (active?.chatId && socket.current?.connected) {
      socket.current.emit("group-call:leave", { chatId: active.chatId });
    }
    cleanupGroupCall();
  }, [cleanupGroupCall]);

  const handleToggleGroupMute = useCallback(() => {
    if (!groupLocalStreamRef.current || !groupCallRef.current) return;
    const nextMuted = !groupMuted;
    groupLocalStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setGroupMuted(nextMuted);
    setGroupParticipants((prev) =>
      prev.map((p) =>
        String(p.userId) === String(userDetails?._id)
          ? { ...p, muted: nextMuted }
          : p
      )
    );
    socket.current?.emit("group-call:media-state", {
      chatId: groupCallRef.current.chatId,
      muted: nextMuted,
      cameraOff: groupCameraOff,
    });
  }, [groupMuted, groupCameraOff, userDetails?._id]);

  const handleToggleGroupCamera = useCallback(() => {
    if (!groupLocalStreamRef.current || !groupCallRef.current) return;
    const nextOff = !groupCameraOff;
    groupLocalStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setGroupCameraOff(nextOff);
    setGroupParticipants((prev) =>
      prev.map((p) =>
        String(p.userId) === String(userDetails?._id)
          ? { ...p, cameraOff: nextOff }
          : p
      )
    );
    socket.current?.emit("group-call:media-state", {
      chatId: groupCallRef.current.chatId,
      muted: groupMuted,
      cameraOff: nextOff,
    });
  }, [groupCameraOff, groupMuted, userDetails?._id]);

  useEffect(() => {
    if (!currentChat?._id || !currentChat?.isGroupChat || !socket.current?.connected) {
      setActiveGroupCallStatus(null);
      return;
    }
    const cid = String(currentChat._id);
    socket.current.emit("group-call:status", { chatId: cid }, (ack) => {
      if (ack?.active) {
        setActiveGroupCallStatus({ ...ack, chatId: cid });
      } else {
        setActiveGroupCallStatus(null);
      }
    });
  }, [currentChat?._id, currentChat?.isGroupChat, socketStatus, socketReconnectKey]);

  const handleOpenSidebar = useCallback(() => setMobileSidebarOpen(true), []);
  const handleStartVoiceCall = useCallback(
    (target) => {
      if (target?.isGroupChat) {
        handleStartGroupCall(target, "voice");
        return;
      }
      handleStartCall(target, "voice");
    },
    [handleStartCall, handleStartGroupCall]
  );
  const handleStartVideoCall = useCallback(
    (target) => {
      if (target?.isGroupChat) {
        handleStartGroupCall(target, "video");
        return;
      }
      handleStartCall(target, "video");
    },
    [handleStartCall, handleStartGroupCall]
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
            convPrefs={convPrefs}
            onUpdateConvPref={handleUpdateConvPref}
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
            convPrefs={convPrefs}
            onUpdateConvPref={handleUpdateConvPref}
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
            convPrefs={convPrefs}
            onUpdateConvPref={handleUpdateConvPref}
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
          <Suspense
            fallback={
              <div className="flex-1 flex flex-col bg-rq-panel">
                <div className="h-[60px] shrink-0 px-4 flex items-center gap-3 border-b border-rq-line bg-rq-panel">
                  <div className="h-9 w-9 rounded-full bg-rq-elevated flex items-center justify-center text-sm font-semibold text-rq-text overflow-hidden">
                    {currentChat?.profilePicture ? (
                      <img src={currentChat.profilePicture} alt="" className="h-9 w-9 object-cover" />
                    ) : (
                      String(currentChat?.username || currentChat?.chatName || currentChat?.name || "?").charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="text-sm font-semibold text-rq-text truncate">
                    {currentChat?.username || currentChat?.chatName || currentChat?.name || "Chat"}
                  </div>
                </div>
                <div className="h-0.5 w-full bg-rq-accent/40 animate-pulse" />
              </div>
            }
          >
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
              isCallCoveringChat={(callState !== "idle" && !isCallMinimized) || Boolean(groupCall)}
              isAnyCallActive={callState !== "idle" || Boolean(groupCall)}
              activeGroupCallStatus={activeGroupCallStatus}
              onJoinGroupCall={handleJoinGroupCall}
              savedMessageIds={savedMessageIds}
              onToggleSave={handleToggleSave}
              initialThreadParentId={initialThreadParentId}
              onClearInitialThread={handleClearInitialThread}
              jumpToMessageId={jumpToMessageId}
              onClearJumpToMessage={handleClearJumpToMessage}
              onChatCleared={handleConversationCleared}
              convPrefs={convPrefs}
              onUpdateConvPref={handleUpdateConvPref}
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

      {profileModalUser && (
        <Suspense fallback={null}>
          <UserProfileModal
            open={Boolean(profileModalUser)}
            initialUser={profileModalUser}
            currentUserId={userDetails?._id}
            isAnyCallActive={callState !== "idle" || Boolean(groupCall)}
            onClose={() => setProfileModalUser(null)}
            onMessage={(target) => {
              setExtraView(null);
              setShowNote(false);
              handleChatChange(target);
            }}
            onVoiceCall={(target) => handleStartCall(target, "voice")}
            onVideoCall={(target) => handleStartCall(target, "video")}
          />
        </Suspense>
      )}

      {incomingGroupCall && (
        <Suspense fallback={null}>
          <IncomingGroupCall
            invite={incomingGroupCall}
            timeoutMs={CALL_RING_TIMEOUT_MS}
            onJoin={handleJoinGroupCall}
            onDecline={handleDeclineGroupCall}
          />
        </Suspense>
      )}

      {groupCall && (
        <Suspense fallback={null}>
          <GroupCallModal
            open={Boolean(groupCall)}
            call={groupCall}
            currentUserId={userDetails?._id}
            participants={groupParticipants}
            localStream={groupLocalStream}
            remoteStreams={groupRemoteStreams}
            isMuted={groupMuted}
            isCameraOff={groupCameraOff}
            onToggleMute={handleToggleGroupMute}
            onToggleCamera={handleToggleGroupCamera}
            onLeave={handleLeaveGroupCall}
          />
        </Suspense>
      )}

      {callState !== "idle" && (
        <Suspense fallback={null}>
          <VoiceCallModal
            open={callState !== "idle" && !isCallMinimized && callType === "voice"}
            callState={callState}
            peer={callPeer}
            callDuration={callDuration}
            isMuted={isMuted}
            remoteMuted={remoteMuted}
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
            remoteMuted={remoteMuted}
            remoteCameraOff={remoteCameraOff}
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
