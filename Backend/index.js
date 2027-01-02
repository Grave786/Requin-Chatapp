const express = require("express");
const http = require("http");
const cors = require("cors");
const socket = require("socket.io");
const mongoose = require("mongoose");
const userRoutes = require("./routes/userRoute");
const messageRoutes = require("./routes/messagesRoute");
const cookieParser = require("cookie-parser");
const bodyParser = require("body-parser");
const fileUpload = require("express-fileupload");
const bcrypt = require("bcrypt");
const { ExpressPeerServer } = require("peer");
const chatRoute = require("./routes/chatRoute");
const ChannelRoutes = require("./routes/channelRoute");
const NotesRoute = require("./routes/noteRoute");
const notificationRoute = require("./routes/notificationRoute");
const savedRoute = require("./routes/savedRoute");
const uploadRoute = require("./routes/uploadRoute");
const feedbackRoute = require("./routes/feedbackRoute");
const devicesRoute = require("./routes/devicesRoute");
const callHistoryRoute = require("./routes/callHistoryRoute");
const chatUsersRoute = require("./routes/chatUsersRoute");
const {
  setSocketContext,
  setDeviceForeground,
  clearSocketForeground,
  hasUserCallTokens,
  sendFcmCallInvite,
  sendFcmCallCancelled,
} = require("./utils/notificationService");
const {
  activeGroupCalls,
  DISCONNECT_GRACE_MS,
  createCallId,
  getMaxParticipants,
  serializeParticipant,
  getActiveCallStatus,
  verifyGroupAccess,
  finalizeGroupCallMessage,
} = require("./utils/groupCalls");
const { connectDB, disconnectDB, getSharedConnection, getHrmsDB } = require("./config/db");
const { apiRateLimiter } = require("./middleware/rateLimitMiddleware");
const { setHrmsIdentityConnection, identityRoutes, tokenService } = require("./Identity");
const {
  buildDisplayName,
  findHrmsUserById,
  listAuthorizedChatUsers,
} = require("./utils/hrmsIdentityResolver");
const Messages = require("./models/messageModel");
const Chat = require("./models/chatModel");
const Channel = require("./models/ChannelModel");
const app = express();
require("dotenv").config();

setHrmsIdentityConnection(getHrmsDB());

const rawClientUrls = process.env.CLIENT_URLS || process.env.CORS_ORIGINS || "";
const allowedOrigins = Array.from(
  new Set(
    [
      "http://localhost:3000",
      "https://requin-chatapp.vercel.app",
      ...rawClientUrls.split(","),
    ]
      .map((o) => String(o || "").trim().replace(/\/+$/, ""))
      .filter(Boolean)
  )
);

const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const normalized = String(origin).trim().replace(/\/+$/, "");
    if (allowedOrigins.includes(normalized)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

app.set("trust proxy", 1);

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

app.use("/api/messages/get-audio", express.json({ limit: "12mb" }));
app.use("/api/messages/getVoiceFiles", express.json({ limit: "12mb" }));
app.use("/api/messages/get-channel-audio", express.json({ limit: "12mb" }));
app.use(bodyParser.json({ limit: "2mb" }));
app.use(bodyParser.urlencoded({ extended: true, limit: "2mb" }));
app.use(fileUpload({ limits: { fileSize: 25 * 1024 * 1024 }, abortOnLimit: true }));
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());

const zlib = require("zlib");
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers["accept-encoding"] || "");
  if (!acceptEncoding.includes("gzip")) return next();
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    try {
      const payload = JSON.stringify(body);
      if (!payload || payload.length < 1024 || res.headersSent) {
        return originalJson(body);
      }
      const compressed = zlib.gzipSync(Buffer.from(payload, "utf8"));
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      return res.send(compressed);
    } catch {
      return originalJson(body);
    }
  };
  next();
});
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Requin-Chat Backend is running",
    dbConnected: getSharedConnection().readyState === 1,
  });
});
app.get("/healthz", (req, res) => {
  res.status(200).json({ status: "ok", uptime: process.uptime() });
});
app.get("/readyz", (req, res) => {
  const ready = getSharedConnection().readyState === 1;
  res.status(ready ? 200 : 503).json({ ready, dbConnected: ready });
});
const { verifyToken } = require("./middleware/authMiddleware");
app.get("/api/calls/ice-servers", verifyToken, (req, res) => {
  const iceServers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];
  const rawTurnUrls = String(process.env.TURN_URLS || "").trim();
  const turnUsername = String(process.env.TURN_USERNAME || "").trim();
  const turnCredential = String(process.env.TURN_CREDENTIAL || "").trim();
  if (rawTurnUrls) {
    const urls = rawTurnUrls
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const turnEntry = { urls };
      if (turnUsername) turnEntry.username = turnUsername;
      if (turnCredential) turnEntry.credential = turnCredential;
      iceServers.push(turnEntry);
    }
  }
  return res.status(200).json({ status: true, iceServers });
});
app.use("/api/", apiRateLimiter);
app.use("/api/chat", chatRoute);
app.use("/api/auth", userRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/channel", ChannelRoutes);
app.use("/api/notes", NotesRoute);
app.use("/api/notifications", notificationRoute);
app.use("/api/saved", savedRoute);
app.use("/api/uploads", uploadRoute);
app.use("/api/feedback", feedbackRoute);
app.use("/api/devices", devicesRoute);
app.use("/api/calls", callHistoryRoute);
app.use("/api/chat-users", chatUsersRoute);
app.use("/api/identity", identityRoutes);

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);

const peerServer = ExpressPeerServer(server, {
  debug: true,
  path: "/myapp",
});

app.use("/peerjs", peerServer);

const io = socket(server, {
  cors: corsOptions,
});

async function startServer() {
  if (!process.env.MONGO_URL) {
    console.error("Database connection failed: MONGO_URL is not set in environment.");
    process.exit(1);
  }

  try {
    await connectDB();

    server.listen(PORT, () => {
      console.log(`Listening on port ${PORT}`);
    });
  } catch (error) {
    console.error("Database connection failed:", error.message);
    process.exit(1);
  }
}

startServer();

function gracefulShutdown(signal) {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  io.close(() => {
    server.close(async () => {
      try {
        await disconnectDB();
      } catch {
        // ignore close error
      }
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

const CALL_RING_TIMEOUT_MS = 40000;
const MAX_PENDING_INVITES = 500;
global.onlineUsers = new Map();
const onlineUserSockets = new Map(); // username -> Set<socketId>
const pendingCallInvites = new Map(); // normalized username -> { callId, calleeId, eventName, payload, callerUsername, expiresAt }
const activeCallSessions = new Map(); // callId -> { callId, callType, callerUsername, callerId, calleeUsername, calleeId, callMessageId, ringDeadline, state, timer }
const activeCalls = new Map(); // callMessageId -> { callMessageId, createdAt, acceptedAt, callerKey, calleeKey, ringTimer, callerGraceTimer, bothGoneTimer }

function clearWatchdogTimers(entry) {
  if (!entry) return;
  if (entry.ringTimer) {
    clearTimeout(entry.ringTimer);
    entry.ringTimer = null;
  }
  if (entry.callerGraceTimer) {
    clearTimeout(entry.callerGraceTimer);
    entry.callerGraceTimer = null;
  }
  if (entry.bothGoneTimer) {
    clearTimeout(entry.bothGoneTimer);
    entry.bothGoneTimer = null;
  }
}

global.onCallMessageFinalized = (callMessageId) => {
  const key = String(callMessageId || "").trim();
  if (!key) return;
  const entry = activeCalls.get(key);
  if (entry) {
    clearWatchdogTimers(entry);
    activeCalls.delete(key);
  }
};

global.onCallMessageCreated = ({
  callMessageId,
  createdAt,
  callerKey,
  calleeKey,
} = {}) => {
  try {
    const cid = String(callMessageId || "").trim();
    if (!cid) return;
    const prev = activeCalls.get(cid);
    if (prev) clearWatchdogTimers(prev);

    const createdMs = createdAt ? new Date(createdAt).getTime() : Date.now();
    const safeCreatedAt = Number.isFinite(createdMs) ? new Date(createdMs) : new Date();
    const ringTimeoutDelay = Math.max(
      1000,
      safeCreatedAt.getTime() + CALL_RING_TIMEOUT_MS + 15000 - Date.now()
    );

    const entry = {
      callMessageId: cid,
      createdAt: safeCreatedAt,
      acceptedAt: null,
      callerKey: normalizeUserKey(callerKey),
      calleeKey: normalizeUserKey(calleeKey),
      ringTimer: null,
      callerGraceTimer: null,
      bothGoneTimer: null,
    };

    entry.ringTimer = setTimeout(() => {
      entry.ringTimer = null;
      const current = activeCalls.get(cid);
      if (!current || current.acceptedAt) return;
      const { finalizeCallMessageById } = require("./controllers/messagesController");
      finalizeCallMessageById({
        id: cid,
        status: "missed",
        endedAt: new Date(),
        io,
      }).catch(() => {});
    }, ringTimeoutDelay);
    if (typeof entry.ringTimer.unref === "function") entry.ringTimer.unref();

    activeCalls.set(cid, entry);
  } catch {
    // watchdog failure must never break a call
  }
};

function normalizeUserKey(value) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function normalizeInviteKey(name) {
  return normalizeUserKey(name);
}

function setPendingInvite(targetName, invite) {
  const key = normalizeInviteKey(targetName);
  if (!key) return;
  if (pendingCallInvites.has(key)) {
    pendingCallInvites.delete(key);
  } else if (pendingCallInvites.size >= MAX_PENDING_INVITES) {
    const oldest = pendingCallInvites.keys().next().value;
    if (oldest) pendingCallInvites.delete(oldest);
  }
  pendingCallInvites.set(key, invite);
}

const pendingInviteSweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, invite] of pendingCallInvites.entries()) {
    if (!invite || now >= invite.expiresAt) {
      pendingCallInvites.delete(key);
    }
  }
}, 10000);
if (typeof pendingInviteSweeper.unref === "function") {
  pendingInviteSweeper.unref();
}
app.set("io", io);
setSocketContext(io, global.onlineUsers);

function getTargetSocketIds(username) {
  const raw = String(username || "");
  const exactSet = onlineUserSockets.get(raw);
  if (exactSet && exactSet.size > 0) return Array.from(exactSet);
  const norm = normalizeUserKey(raw);
  if (norm) {
    const matched = new Set();
    for (const [k, sids] of onlineUserSockets.entries()) {
      if (normalizeUserKey(k) === norm) {
        for (const sid of sids) matched.add(sid);
      }
    }
    if (matched.size > 0) return Array.from(matched);
  }
  const single = onlineUsers.get(raw);
  return single ? [single] : [];
}

function isSameOrgTarget(senderSock, targetSockId) {
  const senderOrg = senderSock.identity?.orgId || "";
  const targetSock = targetSockId ? io.sockets.sockets.get(targetSockId) : null;
  const targetOrg = targetSock?.identity?.orgId || "";
  return (
    !senderOrg ||
    !targetOrg ||
    senderOrg === targetOrg ||
    senderSock.identity?.globalRole === "super_admin"
  );
}

function allowGroupCallEvent(sock) {
  const now = Date.now();
  if (!sock._groupCallRate || now - sock._groupCallRate.windowStart >= 1000) {
    sock._groupCallRate = { windowStart: now, count: 1 };
    return true;
  }
  sock._groupCallRate.count += 1;
  return sock._groupCallRate.count <= 10;
}

function endGroupCall(chatId, reason = "completed") {
  const cid = String(chatId || "").trim();
  const call = activeGroupCalls.get(cid);
  if (!call) return;

  if (call.ringTimer) {
    clearTimeout(call.ringTimer);
    call.ringTimer = null;
  }
  for (const timer of call.disconnectTimers.values()) {
    clearTimeout(timer);
  }
  call.disconnectTimers.clear();

  const notifyIds = new Set(call.ringingUserIds);
  for (const uid of call.participants.keys()) {
    notifyIds.add(uid);
  }
  for (const uid of notifyIds) {
    io.to(`user:${uid}`).emit("group-call:ended", {
      chatId: cid,
      callId: call.callId,
      reason,
    });
  }

  activeGroupCalls.delete(cid);
  finalizeGroupCallMessage(call, reason);
}

function removeParticipantFromGroupCall(chatId, userId) {
  const cid = String(chatId || "").trim();
  const uid = String(userId || "").trim();
  const call = activeGroupCalls.get(cid);
  if (!call || !call.participants.has(uid)) return;

  const timer = call.disconnectTimers.get(uid);
  if (timer) {
    clearTimeout(timer);
    call.disconnectTimers.delete(uid);
  }

  call.participants.delete(uid);
  for (const p of call.participants.values()) {
    io.to(`user:${p.userId}`).emit("group-call:participant-left", {
      chatId: cid,
      userId: uid,
    });
  }

  if (call.participants.size === 0) {
    endGroupCall(cid, "completed");
  }
}

io.use(async (sock, next) => {
  try {
    const authHeader = sock.handshake.headers?.authorization || "";
    const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const token = sock.handshake.auth?.token || bearerToken;
    if (!token) {
      return next(new Error("Unauthorized: Missing socket token"));
    }
    const verified = await tokenService.verifyCentralToken(token, "CHAT");
    const email = String(verified.subject.email).toLowerCase();

    sock.identity = {
      subjectId: String(verified.subject._id),
      subjectType: verified.subjectType,
      email,
      username: buildDisplayName(verified.subject),
      role: verified.role,
      globalRole: verified.globalRole,
      orgId: verified.orgId || (verified.subject.org_id ? String(verified.subject.org_id) : ""),
      deptId: verified.deptId || (verified.subject.dept_id ? String(verified.subject.dept_id) : ""),
    };
    sock.tokenExp = verified.exp || null;
    return next();
  } catch (err) {
    return next(new Error("Unauthorized: Invalid socket token"));
  }
});

io.on("connection", (socket) => {
  global.chatSocket = socket;
  if (socket.identity?.subjectId) {
    socket.join(`user:${socket.identity.subjectId}`);
  }

  // Enforce JWT expiration on long-lived sockets
  socket.use(([, ..._args], next) => {
    if (socket.tokenExp && Date.now() >= socket.tokenExp * 1000) {
      socket.emit("auth:expired", { msg: "Session expired" });
      socket.disconnect(true);
      return;
    }
    next();
  });

  socket.on("add-user", () => {
    const verifiedUserId = socket.identity?.username;
    const verifiedRole = socket.identity?.role;
    const orgId = socket.identity?.orgId || "";
    if (!verifiedUserId) return;
    if (!onlineUserSockets.has(verifiedUserId)) {
      onlineUserSockets.set(verifiedUserId, new Set());
    }
    onlineUserSockets.get(verifiedUserId).add(socket.id);
    onlineUsers.set(verifiedUserId, socket.id);
    if (orgId) {
      socket.join(`org:${orgId}`);
    }
    const reconnectedKey = normalizeUserKey(verifiedUserId);
    for (const entry of activeCalls.values()) {
      if (!entry) continue;
      if (entry.callerKey === reconnectedKey && entry.callerGraceTimer) {
        clearTimeout(entry.callerGraceTimer);
        entry.callerGraceTimer = null;
      }
      if (
        (entry.callerKey === reconnectedKey || entry.calleeKey === reconnectedKey) &&
        entry.bothGoneTimer
      ) {
        clearTimeout(entry.bothGoneTimer);
        entry.bothGoneTimer = null;
      }
    }

    const onlineUsersArray = Array.from(onlineUsers.entries())
      .filter(([, socketId]) => {
        if (!orgId || socket.identity?.globalRole === "super_admin") return true;
        const targetSock = io.sockets.sockets.get(socketId);
        const targetOrg = targetSock?.identity?.orgId || "";
        return !targetOrg || targetOrg === orgId;
      })
      .map(([userId, socketId]) => ({
        userId,
        socketId,
        role: userId === verifiedUserId ? verifiedRole : undefined,
      }));
    if (orgId) {
      io.to(`org:${orgId}`).emit("getOnlineUsers", onlineUsersArray);
    } else {
      io.emit("getOnlineUsers", onlineUsersArray);
    }

    const inviteKey = normalizeInviteKey(verifiedUserId);
    const pendingInvite = inviteKey ? pendingCallInvites.get(inviteKey) : null;
    if (pendingInvite) {
      pendingCallInvites.delete(inviteKey);
      if (Date.now() < pendingInvite.expiresAt) {
        socket.emit(pendingInvite.eventName, pendingInvite.payload);
        const calleeUserId = String(socket.identity?.subjectId || "");
        if (calleeUserId && pendingInvite.callerUsername) {
          for (const callerSid of getTargetSocketIds(pendingInvite.callerUsername)) {
            if (isSameOrgTarget(socket, callerSid)) {
              io.to(callerSid).emit("call-ringing", { from: calleeUserId });
            }
          }
        }
      }
    }

    clearSocketForeground(socket.id);
    const uidStr = String(socket.identity?.subjectId || "");
    if (uidStr) {
      for (const call of activeGroupCalls.values()) {
        const p = call.participants.get(uidStr);
        if (p) {
          p.socketIds.add(socket.id);
          const pendingTimer = call.disconnectTimers.get(uidStr);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            call.disconnectTimers.delete(uidStr);
          }
        }
      }
    }
  });

  socket.on("status-change", (data = {}) => {
    const uid = socket.identity?.subjectId;
    if (!uid) return;
    const orgId = socket.identity?.orgId || "";
    const payload = {
      userId: String(uid),
      presence: data.presence || "online",
      customStatus: data.customStatus || {
        emoji: "💬",
        text: "",
        clearAfter: "never",
        clearAt: null,
      },
    };
    if (orgId) {
      io.to(`org:${orgId}`).emit("user-status-updated", payload);
    } else {
      io.emit("user-status-updated", payload);
    }
  });

  // Join chat room (with strict DB membership & org check)
  socket.on("join chat", async (chatId) => {
    try {
      const subjectId = String(socket.identity?.subjectId || "");
      const orgId = socket.identity?.orgId || "";
      const isGlobalSuper = socket.identity?.globalRole === "super_admin";
      if (!chatId || !mongoose.isValidObjectId(chatId) || !subjectId) return;

      const chat = await Chat.findById(chatId).select("users groupAdmin").lean();
      if (!chat) return;
      const isMember = (chat.users || []).some(
        (u) => String(u?.userId) === subjectId
      );
      if (!isMember && !isGlobalSuper) return;

      if (!isGlobalSuper && orgId && chat.groupAdmin) {
        const admin = await findHrmsUserById(chat.groupAdmin);
        if (admin?.orgId && String(admin.orgId) !== orgId) return;
      }

      const room = String(chatId);
      socket.join(room);
      socket.to(room).emit("user-joined", {
        userId: socket.identity.username,
        chatId: room,
      });
      socket.emit("joined-chat", {
        message: `You have joined chat ${room}`,
        chatId: room,
      });
    } catch {
      // ignore invalid room join
    }
  });

  socket.on("typing:start", (data = {}) => {
    const uid = socket.identity?.subjectId;
    const uname = socket.identity?.username;
    const type = data?.conversationType;
    const convId = String(data?.conversationId || "").trim();
    if (!uid || !uname || !["dm", "group", "channel"].includes(type)) return;

    const rateKey = `${type}:${convId || data?.toUsername || ""}`;
    if (!socket.typingRates) socket.typingRates = new Map();
    const now = Date.now();
    const prevAt = socket.typingRates.get(rateKey) || 0;
    if (now - prevAt < 900) return;
    socket.typingRates.set(rateKey, now);

    if (!socket.typingActive) socket.typingActive = new Map();

    if (type === "dm") {
      const toUsername = String(data?.toUsername || "").trim();
      if (!toUsername || toUsername.toLowerCase() === uname.toLowerCase()) return;
      const targets = getTargetSocketIds(toUsername).filter((sid) =>
        isSameOrgTarget(socket, sid)
      );
      if (targets.length === 0) return;
      socket.typingActive.set(`dm:${toUsername}`, {
        conversationType: "dm",
        toUsername,
      });
      const payload = {
        conversationType: "dm",
        conversationId: String(uid),
        user: { id: String(uid), name: uname },
      };
      for (const sid of targets) {
        socket.to(sid).emit("typing:start", payload);
      }
      return;
    }

    if (!convId || !mongoose.isValidObjectId(convId) || !socket.rooms.has(convId)) {
      return;
    }
    socket.typingActive.set(`${type}:${convId}`, {
      conversationType: type,
      conversationId: convId,
    });
    socket.to(convId).emit("typing:start", {
      conversationType: type,
      conversationId: convId,
      user: { id: String(uid), name: uname },
    });
  });

  socket.on("typing:stop", (data = {}) => {
    const uid = socket.identity?.subjectId;
    const uname = socket.identity?.username;
    const type = data?.conversationType;
    const convId = String(data?.conversationId || "").trim();
    if (!uid || !uname || !["dm", "group", "channel"].includes(type)) return;

    if (type === "dm") {
      const toUsername = String(data?.toUsername || "").trim();
      if (!toUsername) return;
      socket.typingActive?.delete(`dm:${toUsername}`);
      const targets = getTargetSocketIds(toUsername).filter((sid) =>
        isSameOrgTarget(socket, sid)
      );
      const payload = {
        conversationType: "dm",
        conversationId: String(uid),
        user: { id: String(uid), name: uname },
      };
      for (const sid of targets) {
        socket.to(sid).emit("typing:stop", payload);
      }
      return;
    }

    if (!convId || !socket.rooms.has(convId)) return;
    socket.typingActive?.delete(`${type}:${convId}`);
    socket.to(convId).emit("typing:stop", {
      conversationType: type,
      conversationId: convId,
      user: { id: String(uid), name: uname },
    });
  });

  socket.on("disconnect", () => {
    if (socket.typingActive && socket.typingActive.size > 0 && socket.identity?.subjectId) {
      const uid = String(socket.identity.subjectId);
      const uname = socket.identity.username || "User";
      for (const entry of socket.typingActive.values()) {
        if (entry.conversationType === "dm" && entry.toUsername) {
          for (const sid of getTargetSocketIds(entry.toUsername)) {
            if (isSameOrgTarget(socket, sid)) {
              socket.to(sid).emit("typing:stop", {
                conversationType: "dm",
                conversationId: uid,
                user: { id: uid, name: uname },
              });
            }
          }
        } else if (entry.conversationId) {
          socket.to(entry.conversationId).emit("typing:stop", {
            conversationType: entry.conversationType,
            conversationId: entry.conversationId,
            user: { id: uid, name: uname },
          });
        }
      }
      socket.typingActive.clear();
    }
    clearSocketForeground(socket.id);
    const uidStr = String(socket.identity?.subjectId || "");
    if (uidStr) {
      for (const [cid, call] of activeGroupCalls.entries()) {
        const p = call.participants.get(uidStr);
        if (p && p.socketIds.has(socket.id)) {
          p.socketIds.delete(socket.id);
          if (p.socketIds.size === 0 && !call.disconnectTimers.has(uidStr)) {
            const timer = setTimeout(() => {
              removeParticipantFromGroupCall(cid, uidStr);
            }, DISCONNECT_GRACE_MS);
            if (typeof timer.unref === "function") timer.unref();
            call.disconnectTimers.set(uidStr, timer);
          }
        }
      }
    }
    const userId = socket.identity?.username || [...onlineUsers].find(
      ([, sockId]) => sockId === socket.id
    )?.[0];

    if (userId) {
      const set = onlineUserSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size > 0) {
          onlineUsers.set(userId, Array.from(set)[0]);
          return; // Other tabs still active
        }
        onlineUserSockets.delete(userId);
      }
      onlineUsers.delete(userId);
      const disconnectedKey = normalizeInviteKey(userId);
      for (const [cid, s] of activeCallSessions.entries()) {
        if (s?.state === "ringing" && normalizeInviteKey(s.callerUsername) === disconnectedKey) {
          terminateCallSession(cid, {
            reason: "cancelled",
            notifyCaller: false,
            notifyCallee: true,
            pushCancel: true,
          });
        }
      }
      for (const [invKey, inv] of pendingCallInvites.entries()) {
        if (inv && normalizeInviteKey(inv.callerUsername) === disconnectedKey) {
          pendingCallInvites.delete(invKey);
        }
      }
      for (const [cmid, entry] of activeCalls.entries()) {
        if (!entry) continue;
        if (
          entry.callerKey === disconnectedKey &&
          !entry.acceptedAt &&
          !entry.callerGraceTimer
        ) {
          entry.callerGraceTimer = setTimeout(() => {
            entry.callerGraceTimer = null;
            const cur = activeCalls.get(cmid);
            if (!cur || cur.acceptedAt) return;
            if (getTargetSocketIds(cur.callerKey).length > 0) return;
            const { finalizeCallMessageById } = require("./controllers/messagesController");
            finalizeCallMessageById({
              id: cmid,
              status: "cancelled",
              endedAt: new Date(),
              io,
            }).catch(() => {});
          }, 10000);
          if (typeof entry.callerGraceTimer.unref === "function") {
            entry.callerGraceTimer.unref();
          }
        }
        if (
          entry.acceptedAt &&
          (entry.callerKey === disconnectedKey || entry.calleeKey === disconnectedKey) &&
          !entry.bothGoneTimer &&
          getTargetSocketIds(entry.callerKey).length === 0 &&
          getTargetSocketIds(entry.calleeKey).length === 0
        ) {
          entry.bothGoneTimer = setTimeout(() => {
            entry.bothGoneTimer = null;
            const cur = activeCalls.get(cmid);
            if (!cur || !cur.acceptedAt) return;
            if (
              getTargetSocketIds(cur.callerKey).length > 0 ||
              getTargetSocketIds(cur.calleeKey).length > 0
            ) {
              return;
            }
            const elapsedSec = Math.min(
              4 * 3600,
              Math.max(0, Math.round((Date.now() - cur.acceptedAt.getTime()) / 1000))
            );
            const { finalizeCallMessageById } = require("./controllers/messagesController");
            finalizeCallMessageById({
              id: cmid,
              status: "failed",
              startedAt: cur.acceptedAt,
              endedAt: new Date(),
              durationSec: elapsedSec,
              io,
            }).catch(() => {});
          }, 30000);
          if (typeof entry.bothGoneTimer.unref === "function") {
            entry.bothGoneTimer.unref();
          }
        }
      }
      const orgId = socket.identity?.orgId || "";

      const onlineUsersArray = Array.from(onlineUsers.entries())
        .filter(([, socketId]) => {
          if (!orgId || socket.identity?.globalRole === "super_admin") return true;
          const targetSock = io.sockets.sockets.get(socketId);
          const targetOrg = targetSock?.identity?.orgId || "";
          return !targetOrg || targetOrg === orgId;
        })
        .map(([uid, socketId]) => ({
          userId: uid,
          socketId,
        }));

      if (orgId) {
        io.to(`org:${orgId}`).emit("user-logout", { userId });
        io.to(`org:${orgId}`).emit("getOnlineUsers", onlineUsersArray);
      } else {
        io.emit("user-logout", { userId });
        io.emit("getOnlineUsers", onlineUsersArray);
      }
    }
  });

  // Join channel room (with strict DB access & org check)
  socket.on("join-channel", async (channelId) => {
    try {
      const subjectId = String(socket.identity?.subjectId || "");
      const orgId = socket.identity?.orgId || "";
      const isGlobalSuper = socket.identity?.globalRole === "super_admin";
      if (!channelId || !mongoose.isValidObjectId(channelId) || !subjectId) return;

      const channel = await Channel.findById(channelId)
        .select("isChannel privacy status participants createdBy")
        .lean();
      if (!channel || !channel.isChannel) return;

      const isParticipant = (channel.participants || []).some(
        (p) => String(p?.user?._id || p?.user || "") === subjectId
      );
      const isApprovedPublic =
        channel.privacy === "public" && channel.status === "approved";
      if (!isParticipant && !isApprovedPublic && !isGlobalSuper) return;

      if (!isGlobalSuper && orgId && channel.createdBy) {
        const creator = await findHrmsUserById(channel.createdBy);
        if (creator?.orgId && String(creator.orgId) !== orgId) return;
      }

      const room = String(channelId);
      socket.join(room);
      socket.to(room).emit("user-joined-channel", {
        userId: socket.identity.username,
        channelId: room,
      });
      socket.emit("joined-channel", {
        message: `You have joined channel ${room}`,
        channelId: room,
      });
    } catch {
      // ignore invalid room join
    }
  });
  //Messages (derive sender from socket.identity, support multi-tab delivery)
  socket.on("send-msg", (data, ack) => {
    const verifiedFrom = socket.identity?.username;
    const cleanText = String(data?.message || "").replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "");
    if (!verifiedFrom || !data?.to || !cleanText) {
      if (typeof ack === "function") ack({ ok: false, delivered: false });
      return;
    }
    const targetSockets = getTargetSocketIds(data.to).filter((sid) =>
      isSameOrgTarget(socket, sid)
    );
    for (const sid of targetSockets) {
      socket.to(sid).emit("msg-recieve", {
        id: data.id,
        message: data.message,
        messageType: data.messageType || undefined,
        feedback: data.feedback || null,
        attachments: Array.isArray(data.attachments) ? data.attachments : [],
        sender: verifiedFrom,
        replyTo: data.replyTo || null,
        date: data.date || new Date(),
      });
      socket.to(sid).emit("getNotification", {
        senderName: verifiedFrom,
        msg: data.message,
        messageType: data.messageType || undefined,
        isRead: false,
        date: data.date || new Date(),
      });
    }
    if (typeof ack === "function") {
      ack({ ok: true, delivered: targetSockets.length > 0 });
    }
  });

  socket.on("dm:ack-delivered", async (data) => {
    try {
      const messageId = data?.messageId;
      const fromUsername = data?.fromUsername;
      const recipientUsername = socket.identity?.username;
      if (!messageId || !fromUsername || !recipientUsername || recipientUsername === fromUsername) {
        return;
      }

      const senderSocketId = onlineUsers.get(fromUsername);
      const senderSock = senderSocketId ? io.sockets.sockets.get(senderSocketId) : null;
      const recipientOrg = socket.identity?.orgId || "";
      const senderOrg = senderSock?.identity?.orgId || "";
      if (
        recipientOrg &&
        senderOrg &&
        recipientOrg !== senderOrg &&
        socket.identity?.globalRole !== "super_admin"
      ) {
        return;
      }

      const updated = await Messages.findOneAndUpdate(
        {
          _id: messageId,
          users: recipientUsername,
          sender: fromUsername,
          deliveredAt: null,
          $and: [
            { $or: [{ chat: { $exists: false } }, { chat: null }] },
            { $or: [{ channels: { $exists: false } }, { channels: null }] },
          ],
        },
        { $set: { deliveredAt: new Date() } },
        { new: true }
      )
        .select("_id deliveredAt")
        .lean();

      if (updated) {
        const statusPayload = {
          ids: [String(updated._id)],
          deliveredAt: updated.deliveredAt,
          recipientUsername,
        };
        const senderSubjectId = senderSock?.identity?.subjectId;
        if (senderSubjectId) {
          io.to(`user:${String(senderSubjectId)}`).emit("messages:status", statusPayload);
        }
        if (senderSocketId) {
          io.to(senderSocketId).emit("messages:status", statusPayload);
        }
      }
    } catch {
      // ignore invalid ack payloads
    }
  });

  socket.on("send-group-msg", (data, ack) => {
    const { chatId, message, chatName, id, date } = data || {};
    const room = String(chatId || "");
    const cleanText = String(message || "").replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "");
    if (!room || !socket.rooms.has(room) || !cleanText) {
      if (typeof ack === "function") ack({ ok: false, error: "Invalid message or unauthorized room" });
      return;
    }
    const verifiedUsername = socket.identity?.username || "Unknown";
    const verifiedSubjectId = socket.identity?.subjectId || "";

    socket.to(room).emit("group-msg-receive", {
      id,
      message,
      messageType: data?.messageType || undefined,
      feedback: data?.feedback || null,
      attachments: Array.isArray(data?.attachments) ? data.attachments : [],
      senderName: verifiedUsername,
      chatName,
      sender: verifiedSubjectId,
      chatId: room,
      replyTo: data?.replyTo || null,
      date: date || new Date(),
    });

    socket.to(room).emit("getGroupNotification", {
      sender: verifiedSubjectId,
      msg: message,
      messageType: data?.messageType || undefined,
      chatName,
      chatId: room,
      isRead: false,
      date: date || new Date(),
    });

    if (typeof ack === "function") {
      ack({ ok: true });
    }
  });

  socket.on("group-file-upload", (data, ack) => {
    const { chatId, message, chatName, id, date } = data || {};
    const room = String(chatId || "");
    if (!room || !socket.rooms.has(room)) {
      if (typeof ack === "function") ack({ ok: false, error: "Unauthorized room" });
      return;
    }
    const verifiedSubjectId = socket.identity?.subjectId || "";

    socket.to(room).emit("group-file-receive", {
      id,
      message: data.Url,
      messageDetails: data.messageDetails,
      chatId: room,
      sender: verifiedSubjectId,
      chatName: chatName,
      date: date || new Date(),
    });
    socket.to(room).emit("getGroupNotification", {
      sender: verifiedSubjectId,
      msg: data?.messageDetails?.caption || message,
      chatName,
      chatId: room,
      isRead: false,
      date: date || new Date(),
    });
    if (typeof ack === "function") {
      ack({ ok: true });
    }
  });

  //Files
  socket.on("send-file", (data, ack) => {
    const verifiedFrom = socket.identity?.username;
    if (!verifiedFrom || !data?.to) {
      if (typeof ack === "function") ack({ ok: false, delivered: false });
      return;
    }
    const targetSockets = getTargetSocketIds(data.to).filter((sid) =>
      isSameOrgTarget(socket, sid)
    );
    for (const sid of targetSockets) {
      socket.to(sid).emit("file-upload", {
        id: data.id,
        message: data.Url,
        messageDetails: data.messageDetails,
        sender: verifiedFrom,
        date: data.date || new Date(),
      });

      socket.to(sid).emit("getNotification", {
        senderName: verifiedFrom,
        msg: data?.messageDetails?.caption || data.message,
        isRead: false,
        date: data.date || new Date(),
      });
    }
    if (typeof ack === "function") {
      ack({ ok: true, delivered: targetSockets.length > 0 });
    }
  });

  // App foreground state for FCM suppression (max 5 events/sec per socket)
  socket.on("app-state", (data = {}) => {
    const uid = String(socket.identity?.subjectId || "");
    if (!uid || !data || typeof data !== "object") return;
    const now = Date.now();
    if (!socket._appStateRate || now - socket._appStateRate.windowStart >= 1000) {
      socket._appStateRate = { windowStart: now, count: 1 };
    } else {
      socket._appStateRate.count += 1;
      if (socket._appStateRate.count > 5) return;
    }
    const deviceId = typeof data.deviceId === "string" ? data.deviceId.trim().slice(0, 128) : "";
    if (!deviceId || typeof data.foreground !== "boolean") return;
    setDeviceForeground(deviceId, uid, socket.id, data.foreground);
  });

  //voice calling (enforce org isolation, verified sender & delivery ack)
  function clearPendingInviteIfMatches(targetUsername, callId = "") {
    const key = normalizeInviteKey(targetUsername);
    if (!key) return null;
    const existing = pendingCallInvites.get(key);
    if (!existing) return null;
    if (callId && existing.callId && existing.callId !== callId) return null;
    pendingCallInvites.delete(key);
    return existing;
  }

  function isSameOrgSession(sock, session) {
    if (!sock || !session) return false;
    if (sock.identity?.globalRole === "super_admin") return true;
    const sockOrg = sock.identity?.orgId || "";
    if (!sockOrg || !session.orgId) return true;
    return sockOrg === session.orgId;
  }

  function isSessionCallee(sock, session) {
    if (!isSameOrgSession(sock, session)) return false;
    const uname = normalizeInviteKey(sock.identity?.username);
    const uid = String(sock.identity?.subjectId || "");
    if (session.calleeId && uid && session.calleeId === uid) return true;
    return Boolean(uname && uname === normalizeInviteKey(session.calleeUsername));
  }

  function isSessionParticipant(sock, session) {
    if (!isSameOrgSession(sock, session)) return false;
    const uname = normalizeInviteKey(sock.identity?.username);
    const uid = String(sock.identity?.subjectId || "");
    if (uid && (session.callerId === uid || session.calleeId === uid)) return true;
    return Boolean(
      uname &&
        (uname === normalizeInviteKey(session.callerUsername) ||
          uname === normalizeInviteKey(session.calleeUsername))
    );
  }

  function findUniqueRingingSession({ actorUsername, peerUsername, callType = "", sock = null }) {
    const actorKey = normalizeInviteKey(actorUsername);
    const peerKey = normalizeInviteKey(peerUsername);
    if (!actorKey || !peerKey || actorKey === peerKey) return null;
    const matches = [];
    for (const s of activeCallSessions.values()) {
      if (!s || s.state !== "ringing") continue;
      if (callType && s.callType !== callType) continue;
      if (sock && !isSameOrgSession(sock, s)) continue;
      const callerKey = normalizeInviteKey(s.callerUsername);
      const calleeKey = normalizeInviteKey(s.calleeUsername);
      if (
        (callerKey === actorKey && calleeKey === peerKey) ||
        (calleeKey === actorKey && callerKey === peerKey)
      ) {
        matches.push(s);
      }
    }
    return matches.length === 1 ? matches[0] : null;
  }

  function terminateCallSession(callId, { reason = "cancelled", notifyCaller = true, notifyCallee = true, pushCancel = true } = {}) {
    const cid = String(callId || "").trim();
    if (!cid) return null;
    const session = activeCallSessions.get(cid);
    if (!session) return null;
    if (session.state !== "ringing") return session;

    session.state = reason;
    if (session.timer) {
      clearTimeout(session.timer);
      session.timer = null;
    }
    clearPendingInviteIfMatches(session.calleeUsername, cid);

    const endEvent = session.callType === "video" ? "Video-call-ended" : "voice-call-ended";
    if (notifyCallee) {
      for (const sid of getTargetSocketIds(session.calleeUsername)) {
        const targetSock = io.sockets.sockets.get(sid);
        if (!session.orgId || !targetSock?.identity?.orgId || targetSock.identity.orgId === session.orgId) {
          io.to(sid).emit(endEvent, {
            from: session.callerUsername,
            callId: cid,
            reason,
          });
        }
      }
    }
    if (notifyCaller) {
      for (const sid of getTargetSocketIds(session.callerUsername)) {
        const targetSock = io.sockets.sockets.get(sid);
        if (!session.orgId || !targetSock?.identity?.orgId || targetSock.identity.orgId === session.orgId) {
          io.to(sid).emit(endEvent, {
            from: session.calleeUsername,
            callId: cid,
            reason,
          });
        }
      }
    }
    if (pushCancel && session.calleeId) {
      sendFcmCallCancelled({
        calleeId: session.calleeId,
        callerId: session.callerId,
        callerName: session.callerUsername,
        callType: session.callType,
        callId: cid,
        callMessageId: session.callMessageId || "",
        reason,
      }).catch(() => {});
    }
    setTimeout(() => {
      activeCallSessions.delete(cid);
    }, 30000).unref?.();
    return session;
  }

  function registerCallSession({ callId, callType, callerUsername, callerId, orgId, calleeUsername, calleeId, callMessageId, ringDeadline }) {
    if (activeCallSessions.size >= MAX_PENDING_INVITES) {
      const oldest = activeCallSessions.keys().next().value;
      if (oldest) {
        const old = activeCallSessions.get(oldest);
        if (old?.timer) clearTimeout(old.timer);
        activeCallSessions.delete(oldest);
      }
    }
    const existing = activeCallSessions.get(callId);
    if (existing?.timer) clearTimeout(existing.timer);
    const delayMs = Math.max(1000, ringDeadline - Date.now());
    const timer = setTimeout(() => {
      terminateCallSession(callId, {
        reason: "timeout",
        notifyCaller: true,
        notifyCallee: true,
        pushCancel: true,
      });
    }, delayMs);
    if (typeof timer.unref === "function") timer.unref();
    activeCallSessions.set(callId, {
      callId,
      callType,
      callerUsername,
      callerId,
      orgId: orgId || "",
      calleeUsername,
      calleeId: calleeId || "",
      callMessageId: callMessageId || "",
      ringDeadline,
      state: "ringing",
      timer,
    });
  }

  async function resolveCalleeForInvite({
    toUsername,
    toUserId = "",
    actingSock = socket,
  }) {
    const rawTargetId = String(toUserId || "").trim();
    const cleanTargetId =
      rawTargetId && rawTargetId !== "undefined" && rawTargetId !== "null"
        ? rawTargetId
        : "";
    const orgId = actingSock.identity?.orgId || "";
    const isGlobalSuper = actingSock.identity?.globalRole === "super_admin";

    if (cleanTargetId) {
      const roomSids = io.sockets?.adapter?.rooms?.get(`user:${cleanTargetId}`);
      const roomSockets = roomSids
        ? Array.from(roomSids).filter(
            (sid) => sid !== actingSock.id && isSameOrgTarget(actingSock, sid)
          )
        : [];
      let resolvedName = String(toUsername || "").trim();
      try {
        const orgUsers = await listAuthorizedChatUsers({
          excludeId: null,
          orgId,
          isGlobalSuper,
        });
        const found = (orgUsers || []).find(
          (u) => String(u?._id || "") === cleanTargetId
        );
        if (found?.username) {
          resolvedName = String(found.username).trim();
        }
      } catch {
        // fall through with toUsername
      }
      const nameSockets = getTargetSocketIds(resolvedName).filter(
        (sid) => sid !== actingSock.id && isSameOrgTarget(actingSock, sid)
      );
      const mergedSockets = Array.from(new Set([...roomSockets, ...nameSockets]));
      if (mergedSockets.length > 0 || resolvedName) {
        return {
          calleeId: cleanTargetId,
          calleeUsername: resolvedName || String(toUsername || ""),
          targetSockets: mergedSockets,
        };
      }
    }

    const nameSockets = getTargetSocketIds(toUsername).filter(
      (sid) => sid !== actingSock.id && isSameOrgTarget(actingSock, sid)
    );
    for (const sid of nameSockets) {
      const targetSock = io.sockets.sockets.get(sid);
      if (targetSock?.identity?.subjectId) {
        return {
          calleeId: String(targetSock.identity.subjectId),
          calleeUsername: String(targetSock.identity.username || toUsername || ""),
          targetSockets: nameSockets,
        };
      }
    }
    if (!calleeId) {
      try {
        const orgUsers = await listAuthorizedChatUsers({
          excludeId: null,
          orgId,
          isGlobalSuper,
        });
        const targetKey = normalizeUserKey(toUsername);
        const callee = (orgUsers || []).find(
          (u) => normalizeUserKey(u?.username) === targetKey
        );
        if (callee?._id) {
          const cid = String(callee._id);
          const roomSids = io.sockets?.adapter?.rooms?.get(`user:${cid}`);
          const roomSockets = roomSids
            ? Array.from(roomSids).filter(
                (sid) => sid !== actingSock.id && isSameOrgTarget(actingSock, sid)
              )
            : [];
          return {
            calleeId: cid,
            calleeUsername: callee?.username ? String(callee.username) : String(toUsername || ""),
            targetSockets: Array.from(new Set([...nameSockets, ...roomSockets])),
          };
        }
      } catch {
        // fall through
      }
    }
    return {
      calleeId: "",
      calleeUsername: String(toUsername || ""),
      targetSockets: nameSockets,
    };
  }

  socket.on("outgoing-voice-call", async (data = {}, ack) => {
    const verifiedFrom = socket.identity?.username;
    const callerId = String(socket.identity?.subjectId || "");
    if (!verifiedFrom || (!data.to && !data.toUserId)) {
      if (typeof ack === "function") ack({ ok: false, offline: true, delivered: false, pushed: 0 });
      return;
    }
    const callId = String(
      data.callId || data.callMessageId || `${callerId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`
    ).trim();
    const ringDeadline = Date.now() + CALL_RING_TIMEOUT_MS;

    const resolved = await resolveCalleeForInvite({
      toUsername: data.to,
      toUserId: data.toUserId,
      actingSock: socket,
    });
    const targetSockets = resolved.targetSockets || [];
    const calleeId = resolved.calleeId || "";
    const calleeUsername = resolved.calleeUsername || String(data.to || "");

    const callerPeerId =
      typeof data.callerPeerId === "string" ? data.callerPeerId.trim() : "";

    const invitePayload = {
      from: verifiedFrom,
      callerId,
      to: calleeUsername,
      message: data.message,
      profilePicture: data.profilePicture,
      callMessageId: data.callMessageId || null,
      callId,
      ringDeadline,
      ...(callerPeerId ? { callerPeerId } : {}),
    };

    for (const sid of targetSockets) {
      socket.to(sid).emit("incoming-voice-call", invitePayload);
    }
    console.log(
      `[call] relay event=incoming-voice-call callId=${callId} delivered=${targetSockets.length}`
    );

    let pushedCount = 0;
    try {
      if (calleeId) {
        const pushRes = await sendFcmCallInvite({
          calleeId,
          callType: "voice",
          callerName: verifiedFrom,
          callerUsername: verifiedFrom,
          callerId,
          callId,
          callMessageId: data.callMessageId || "",
          conversationId: callerId,
          ringDeadline,
          ttlMs: CALL_RING_TIMEOUT_MS,
          socketCount: targetSockets.length,
        }).catch(() => ({ pushed: 0, sent: 0 }));
        pushedCount = Number(pushRes?.pushed || 0);
      }
    } catch {
      // fire-and-forget safety
    }

    if (targetSockets.length === 0 && pushedCount === 0) {
      if (typeof ack === "function") {
        ack({ ok: false, offline: true, delivered: false, pushed: 0 });
      }
      return;
    }

    registerCallSession({
      callId,
      callType: "voice",
      callerUsername: verifiedFrom,
      callerId,
      orgId: socket.identity?.orgId || "",
      calleeUsername,
      calleeId,
      callMessageId: data.callMessageId || "",
      ringDeadline,
    });
    if (pushedCount > 0 || targetSockets.length === 0) {
      setPendingInvite(calleeUsername, {
        callId,
        calleeId,
        eventName: "incoming-voice-call",
        payload: invitePayload,
        callerUsername: verifiedFrom,
        expiresAt: ringDeadline,
      });
    }
    if (typeof ack === "function") {
      ack({
        ok: true,
        delivered: targetSockets.length > 0,
        pushed: pushedCount,
        callId,
        ringDeadline,
      });
    }
  });

  function allowCallRelay(sock) {
    const now = Date.now();
    if (!sock._callRelayRate || now - sock._callRelayRate.windowStart >= 1000) {
      sock._callRelayRate = { windowStart: now, count: 1 };
      return true;
    }
    sock._callRelayRate.count += 1;
    return sock._callRelayRate.count <= 10;
  }

  function emitCallHandledElsewhere(actingSocket, calleeUsername, callerTarget, by) {
    const cleanCaller = typeof callerTarget === "string" ? callerTarget.trim() : "";
    let callerId = cleanCaller;
    if (cleanCaller) {
      const callerSid = getTargetSocketIds(cleanCaller).find((sid) =>
        isSameOrgTarget(actingSocket, sid)
      );
      const callerUid = callerSid
        ? String(io.sockets.sockets.get(callerSid)?.identity?.subjectId || "")
        : "";
      if (callerUid) callerId = callerUid;
    }
    for (const sid of getTargetSocketIds(calleeUsername)) {
      if (sid !== actingSocket.id) {
        actingSocket.to(sid).emit("call-handled-elsewhere", {
          from: callerId,
          by,
        });
      }
    }
    const calleeSubjectId = String(actingSocket.identity?.subjectId || "");
    if (calleeSubjectId) {
      sendFcmCallCancelled({
        calleeId: calleeSubjectId,
        callerId,
        reason: "handled-elsewhere",
      }).catch(() => {});
    }
  }

  socket.on("reject-voice-call", (data = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (!verifiedFrom || !data || typeof data !== "object" || !allowCallRelay(socket)) return;
    const callId = typeof data.callId === "string" ? data.callId.trim() : "";
    const target = typeof data.to === "string" ? data.to.trim() : "";
    if (callId) {
      const session = activeCallSessions.get(callId);
      if (session) {
        if (
          !isSessionCallee(socket, session) ||
          session.callType !== "voice" ||
          (target && normalizeInviteKey(target) !== normalizeInviteKey(session.callerUsername))
        ) {
          return;
        }
        terminateCallSession(callId, {
          reason: "declined",
          notifyCaller: false,
          notifyCallee: false,
          pushCancel: true,
        });
      }
      clearPendingInviteIfMatches(verifiedFrom, callId);
    } else if (target) {
      const uniqueSession = findUniqueRingingSession({
        actorUsername: verifiedFrom,
        peerUsername: target,
        callType: "voice",
        sock: socket,
      });
      if (uniqueSession && isSessionCallee(socket, uniqueSession)) {
        terminateCallSession(uniqueSession.callId, {
          reason: "declined",
          notifyCaller: false,
          notifyCallee: false,
          pushCancel: true,
        });
        clearPendingInviteIfMatches(verifiedFrom, uniqueSession.callId);
      }
    }
    if (!target) return;
    for (const sid of getTargetSocketIds(target)) {
      if (isSameOrgTarget(socket, sid)) {
        socket.to(sid).emit("voice-call-rejected", {
          from: verifiedFrom,
          ...(callId ? { callId } : {}),
        });
      }
    }
    emitCallHandledElsewhere(socket, verifiedFrom, target, "rejected");
  });

  socket.on("call-busy", (data = {}) => {
    const verifiedFrom = socket.identity?.username;
    const callId = typeof data.callId === "string" ? data.callId.trim() : "";
    const target = typeof data.to === "string" ? data.to.trim() : "";
    if (callId) {
      const session = activeCallSessions.get(callId);
      if (session) {
        if (
          session.state !== "ringing" ||
          !isSessionCallee(socket, session) ||
          (target && normalizeInviteKey(target) !== normalizeInviteKey(session.callerUsername))
        ) {
          return;
        }
        terminateCallSession(callId, {
          reason: "busy",
          notifyCaller: false,
          notifyCallee: false,
          pushCancel: true,
        });
      }
      if (verifiedFrom) clearPendingInviteIfMatches(verifiedFrom, callId);
    } else if (verifiedFrom && target) {
      const uniqueSession = findUniqueRingingSession({
        actorUsername: verifiedFrom,
        peerUsername: target,
        sock: socket,
      });
      if (!uniqueSession || !isSessionCallee(socket, uniqueSession)) {
        return;
      }
      terminateCallSession(uniqueSession.callId, {
        reason: "busy",
        notifyCaller: false,
        notifyCallee: false,
        pushCancel: true,
      });
      clearPendingInviteIfMatches(verifiedFrom, uniqueSession.callId);
    }
    if (!target || !verifiedFrom) return;
    for (const sid of getTargetSocketIds(target)) {
      if (isSameOrgTarget(socket, sid)) {
        socket.to(sid).emit("call-busy", {
          from: verifiedFrom,
          ...(callId ? { callId } : {}),
        });
      }
    }
  });

  socket.on("accept-incoming-call", (data = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (!verifiedFrom || !data || typeof data !== "object" || !allowCallRelay(socket)) return;
    const callId = typeof data.callId === "string" ? data.callId.trim() : "";
    const target =
      typeof data.to === "string"
        ? data.to.trim()
        : typeof data.id === "string"
        ? data.id.trim()
        : "";
    const expectedCallType =
      data.callType === "video" ? "video" : data.callType === "voice" ? "voice" : "";
    if (callId) {
      const session = activeCallSessions.get(callId);
      if (session) {
        if (
          !isSessionCallee(socket, session) ||
          (expectedCallType && session.callType !== expectedCallType) ||
          (target && normalizeInviteKey(target) !== normalizeInviteKey(session.callerUsername))
        ) {
          return;
        }
        if (session.state !== "ringing") {
          const endEvent = session.callType === "video" ? "Video-call-ended" : "voice-call-ended";
          socket.emit(endEvent, {
            from: session.callerUsername,
            callId,
            reason: session.state,
          });
          return;
        }
        session.state = "accepted";
        if (session.timer) {
          clearTimeout(session.timer);
          session.timer = null;
        }
        if (session.callMessageId) {
          const wd = activeCalls.get(String(session.callMessageId));
          if (wd) {
            wd.acceptedAt = new Date();
            if (wd.ringTimer) {
              clearTimeout(wd.ringTimer);
              wd.ringTimer = null;
            }
            if (wd.callerGraceTimer) {
              clearTimeout(wd.callerGraceTimer);
              wd.callerGraceTimer = null;
            }
          }
        }
      }
      clearPendingInviteIfMatches(verifiedFrom, callId);
    } else if (target) {
      const uniqueSession = findUniqueRingingSession({
        actorUsername: verifiedFrom,
        peerUsername: target,
        callType: expectedCallType,
        sock: socket,
      });
      if (uniqueSession && isSessionCallee(socket, uniqueSession)) {
        uniqueSession.state = "accepted";
        if (uniqueSession.timer) {
          clearTimeout(uniqueSession.timer);
          uniqueSession.timer = null;
        }
        clearPendingInviteIfMatches(verifiedFrom, uniqueSession.callId);
      }
    }
    if (!target) return;
    const peerId = typeof data.peerId === "string" ? data.peerId.trim() : undefined;
    let deliveredCount = 0;
    const acceptEvent =
      data.callType === "video" ? "accept-video-call" : "voice-call-accepted";
    for (const sid of getTargetSocketIds(target)) {
      if (isSameOrgTarget(socket, sid)) {
        deliveredCount += 1;
        socket.to(sid).emit(acceptEvent, {
          from: verifiedFrom,
          peerId,
          ...(callId ? { callId } : {}),
        });
      }
    }
    console.log(
      `[call] relay event=${acceptEvent} callId=${callId || "none"} delivered=${deliveredCount}`
    );
    emitCallHandledElsewhere(socket, verifiedFrom, target, "accepted");
  });

  socket.on("end-voice-call", ({ to, callId, reason } = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (!to || !verifiedFrom) return;
    const cid = typeof callId === "string" ? callId.trim() : "";
    const targetKey = normalizeInviteKey(to);
    if (cid) {
      const session = activeCallSessions.get(cid);
      if (session) {
        if (
          !isSessionParticipant(socket, session) ||
          session.callType !== "voice" ||
          targetKey === normalizeInviteKey(verifiedFrom) ||
          (targetKey !== normalizeInviteKey(session.callerUsername) &&
            targetKey !== normalizeInviteKey(session.calleeUsername))
        ) {
          return;
        }
        terminateCallSession(cid, {
          reason: reason || "cancelled",
          notifyCaller: false,
          notifyCallee: false,
          pushCancel: true,
        });
      }
    } else {
      const uniqueSession = findUniqueRingingSession({
        actorUsername: verifiedFrom,
        peerUsername: to,
        callType: "voice",
        sock: socket,
      });
      if (uniqueSession) {
        terminateCallSession(uniqueSession.callId, {
          reason: reason || "cancelled",
          notifyCaller: false,
          notifyCallee: false,
          pushCancel: true,
        });
      }
    }
    const inviteKey = normalizeInviteKey(to);
    const pending = inviteKey ? pendingCallInvites.get(inviteKey) : null;
    if (
      pending &&
      pending.callerUsername === verifiedFrom &&
      pending.eventName === "incoming-voice-call" &&
      (!cid || !pending.callId || pending.callId === cid)
    ) {
      pendingCallInvites.delete(inviteKey);
      if (pending.calleeId) {
        sendFcmCallCancelled({
          calleeId: pending.calleeId,
          callerId: socket.identity?.subjectId || "",
          callerName: verifiedFrom,
          callType: "voice",
          callId: cid || pending.callId || "",
          callMessageId: pending.payload?.callMessageId || "",
          reason: reason || "cancelled",
        }).catch(() => {});
      }
    }
    for (const sid of getTargetSocketIds(to)) {
      if (isSameOrgTarget(socket, sid)) {
        io.to(sid).emit("voice-call-ended", {
          from: verifiedFrom,
          ...(cid ? { callId: cid } : {}),
          ...(reason ? { reason } : {}),
        });
      }
    }
  });

  //video call
  socket.on("outgoing-video-call", async (data = {}, ack) => {
    const verifiedFrom = socket.identity?.username;
    const callerId = String(socket.identity?.subjectId || "");
    if (!verifiedFrom || (!data.to && !data.toUserId)) {
      if (typeof ack === "function") ack({ ok: false, offline: true, delivered: false, pushed: 0 });
      return;
    }
    const callId = String(
      data.callId || data.callMessageId || `${callerId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`
    ).trim();
    const ringDeadline = Date.now() + CALL_RING_TIMEOUT_MS;

    const resolved = await resolveCalleeForInvite({
      toUsername: data.to,
      toUserId: data.toUserId,
      actingSock: socket,
    });
    const targetSockets = resolved.targetSockets || [];
    const calleeId = resolved.calleeId || "";
    const calleeUsername = resolved.calleeUsername || String(data.to || "");

    const callerPeerId =
      typeof data.callerPeerId === "string" ? data.callerPeerId.trim() : "";

    const invitePayload = {
      from: verifiedFrom,
      callerId,
      to: calleeUsername,
      message: data.message,
      profilePicture: data.profilePicture,
      callMessageId: data.callMessageId || null,
      callId,
      ringDeadline,
      ...(callerPeerId ? { callerPeerId } : {}),
    };

    for (const sid of targetSockets) {
      socket.to(sid).emit("incoming-video-call", invitePayload);
    }
    console.log(
      `[call] relay event=incoming-video-call callId=${callId} delivered=${targetSockets.length}`
    );

    let pushedCount = 0;
    try {
      if (calleeId) {
        const pushRes = await sendFcmCallInvite({
          calleeId,
          callType: "video",
          callerName: verifiedFrom,
          callerUsername: verifiedFrom,
          callerId,
          callId,
          callMessageId: data.callMessageId || "",
          conversationId: callerId,
          ringDeadline,
          ttlMs: CALL_RING_TIMEOUT_MS,
          socketCount: targetSockets.length,
        }).catch(() => ({ pushed: 0, sent: 0 }));
        pushedCount = Number(pushRes?.pushed || 0);
      }
    } catch {
      // fire-and-forget safety
    }

    if (targetSockets.length === 0 && pushedCount === 0) {
      if (typeof ack === "function") {
        ack({ ok: false, offline: true, delivered: false, pushed: 0 });
      }
      return;
    }

    registerCallSession({
      callId,
      callType: "video",
      callerUsername: verifiedFrom,
      callerId,
      orgId: socket.identity?.orgId || "",
      calleeUsername,
      calleeId,
      callMessageId: data.callMessageId || "",
      ringDeadline,
    });
    if (pushedCount > 0 || targetSockets.length === 0) {
      setPendingInvite(calleeUsername, {
        callId,
        calleeId,
        eventName: "incoming-video-call",
        payload: invitePayload,
        callerUsername: verifiedFrom,
        expiresAt: ringDeadline,
      });
    }
    if (typeof ack === "function") {
      ack({
        ok: true,
        delivered: targetSockets.length > 0,
        pushed: pushedCount,
        callId,
        ringDeadline,
      });
    }
  });

  socket.on("reject-video-call", (data = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (!verifiedFrom || !data || typeof data !== "object" || !allowCallRelay(socket)) return;
    const callId = typeof data.callId === "string" ? data.callId.trim() : "";
    const target = typeof data.to === "string" ? data.to.trim() : "";
    if (callId) {
      const session = activeCallSessions.get(callId);
      if (session) {
        if (
          !isSessionCallee(socket, session) ||
          session.callType !== "video" ||
          (target && normalizeInviteKey(target) !== normalizeInviteKey(session.callerUsername))
        ) {
          return;
        }
        terminateCallSession(callId, {
          reason: "declined",
          notifyCaller: false,
          notifyCallee: false,
          pushCancel: true,
        });
      }
      clearPendingInviteIfMatches(verifiedFrom, callId);
    } else if (target) {
      const uniqueSession = findUniqueRingingSession({
        actorUsername: verifiedFrom,
        peerUsername: target,
        callType: "video",
        sock: socket,
      });
      if (uniqueSession && isSessionCallee(socket, uniqueSession)) {
        terminateCallSession(uniqueSession.callId, {
          reason: "declined",
          notifyCaller: false,
          notifyCallee: false,
          pushCancel: true,
        });
        clearPendingInviteIfMatches(verifiedFrom, uniqueSession.callId);
      }
    }
    if (!target) return;
    for (const sid of getTargetSocketIds(target)) {
      if (isSameOrgTarget(socket, sid)) {
        socket.to(sid).emit("video-call-rejected", {
          from: verifiedFrom,
          to: target,
          ...(callId ? { callId } : {}),
        });
      }
    }
    emitCallHandledElsewhere(socket, verifiedFrom, target, "rejected");
  });

  socket.on("end-video-call", ({ to, callId, reason } = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (!to || !verifiedFrom) return;
    const cid = typeof callId === "string" ? callId.trim() : "";
    const targetKey = normalizeInviteKey(to);
    if (cid) {
      const session = activeCallSessions.get(cid);
      if (session) {
        if (
          !isSessionParticipant(socket, session) ||
          session.callType !== "video" ||
          targetKey === normalizeInviteKey(verifiedFrom) ||
          (targetKey !== normalizeInviteKey(session.callerUsername) &&
            targetKey !== normalizeInviteKey(session.calleeUsername))
        ) {
          return;
        }
        terminateCallSession(cid, {
          reason: reason || "cancelled",
          notifyCaller: false,
          notifyCallee: false,
          pushCancel: true,
        });
      }
    } else {
      const uniqueSession = findUniqueRingingSession({
        actorUsername: verifiedFrom,
        peerUsername: to,
        callType: "video",
        sock: socket,
      });
      if (uniqueSession) {
        terminateCallSession(uniqueSession.callId, {
          reason: reason || "cancelled",
          notifyCaller: false,
          notifyCallee: false,
          pushCancel: true,
        });
      }
    }
    const inviteKey = normalizeInviteKey(to);
    const pending = inviteKey ? pendingCallInvites.get(inviteKey) : null;
    if (
      pending &&
      pending.callerUsername === verifiedFrom &&
      pending.eventName === "incoming-video-call" &&
      (!cid || !pending.callId || pending.callId === cid)
    ) {
      pendingCallInvites.delete(inviteKey);
      if (pending.calleeId) {
        sendFcmCallCancelled({
          calleeId: pending.calleeId,
          callerId: socket.identity?.subjectId || "",
          callerName: verifiedFrom,
          callType: "video",
          callId: cid || pending.callId || "",
          callMessageId: pending.payload?.callMessageId || "",
          reason: reason || "cancelled",
        }).catch(() => {});
      }
    }
    for (const sid of getTargetSocketIds(to)) {
      if (isSameOrgTarget(socket, sid)) {
        io.to(sid).emit("Video-call-ended", {
          from: verifiedFrom,
          ...(cid ? { callId: cid } : {}),
          ...(reason ? { reason } : {}),
        });
      }
    }
  });

  socket.on("call-media-state", (data = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (
      !verifiedFrom ||
      !data ||
      typeof data !== "object" ||
      typeof data.to !== "string" ||
      !data.to.trim() ||
      typeof data.muted !== "boolean" ||
      typeof data.cameraOff !== "boolean"
    ) {
      return;
    }

    const now = Date.now();
    if (!socket._callMediaRate || now - socket._callMediaRate.windowStart >= 1000) {
      socket._callMediaRate = { windowStart: now, count: 1 };
    } else {
      socket._callMediaRate.count += 1;
      if (socket._callMediaRate.count > 10) {
        return;
      }
    }

    const target = data.to.trim();
    for (const sid of getTargetSocketIds(target)) {
      if (isSameOrgTarget(socket, sid)) {
        socket.to(sid).emit("call-media-state", {
          from: verifiedFrom,
          muted: data.muted,
          cameraOff: data.cameraOff,
        });
      }
    }
  });

  // Voice calling for group chats
  socket.on("outgoing-group-voice-call", (data) => {
    socket.to(data.chatId).emit("incoming-group-voice-call", {
      from: data.from,
      chatId: data.chatId,
    });
  });

  socket.on("accept-group-call", (data) => {
    const { chatId, userId } = data;
    socket.to(chatId).emit("user-joined-group-call", {
      userId: userId,
      chatId: chatId,
    });
  });

  socket.on("reject-group-call", (data) => {
    const { chatId, userId } = data;
    socket.to(chatId).emit("user-rejected-group-call", {
      userId,
      chatId,
    });
  });

  socket.on("member-left-group-call", (data) => {
    const { chatId, memberId } = data;
    socket.to(chatId).emit("member-has-left", { memberId, chatId });
  });


  socket.on("end-group-call", (data) => {
    const { chatId, from } = data;
    socket.to(chatId).emit("group-call-ended", { chatId, from });
  });

  socket.on("outgoing-group-video-call", (data) => {
    socket.to(data.chatId).emit("incoming-group-video-call", {
      from: data.from,
      chatId: data.chatId,
    });
  });

  socket.on("end-group-video-call", (data) => {

    socket.to(data.chatId).emit("group-video-call-ended", { chatId: data.chatId });
  })

  socket.on("reject-group-video-call", (data) => {
    socket.to(data.chatId).emit("group-video-call-rejected", { chatId: data.chatId });
  })


  socket.on("participant-picked-up", (data) => {
    const { chatId, pickedUpBy } = data;
    socket.to(chatId).emit("user-picked-up", { userId: pickedUpBy, chatId });
  });

  // Namespaced 1:N mesh group calls (groups only)
  socket.on("group-call:start", async (data = {}, ack) => {
    if (!allowGroupCallEvent(socket)) return;
    const uid = String(socket.identity?.subjectId || "");
    const uname = String(socket.identity?.username || "Unknown");
    const orgId = String(socket.identity?.orgId || "");
    const isGlobalSuper = socket.identity?.globalRole === "super_admin";
    const chatId = typeof data?.chatId === "string" ? data.chatId.trim() : "";
    const type = data?.type === "video" ? "video" : "voice";
    const callMessageId =
      typeof data?.callMessageId === "string" ? data.callMessageId.trim() : null;

    if (!uid || !chatId) {
      if (typeof ack === "function") ack({ ok: false, code: "INVALID_PAYLOAD" });
      return;
    }

    const access = await verifyGroupAccess({
      chatId,
      userId: uid,
      orgId,
      isGlobalSuper,
    });
    if (!access.ok) {
      socket.emit("group-call:error", { code: access.code || "FORBIDDEN" });
      if (typeof ack === "function") ack({ ok: false, code: access.code || "FORBIDDEN" });
      return;
    }

    const existing = activeGroupCalls.get(chatId);
    if (existing) {
      socket.emit("group-call:error", {
        code: "ALREADY_ACTIVE",
        callId: existing.callId,
      });
      if (typeof ack === "function") {
        ack({ ok: false, code: "ALREADY_ACTIVE", callId: existing.callId });
      }
      return;
    }

    const rawPeerId = typeof data?.peerId === "string" ? data.peerId.trim() : "";
    const peerPrefix = `rq-${uid}`;
    const validPeerId =
      rawPeerId === peerPrefix || rawPeerId.startsWith(`${peerPrefix}-`)
        ? rawPeerId
        : peerPrefix;

    const callId = createCallId();
    const starterParticipant = {
      userId: uid,
      name: uname,
      avatar: "",
      peerId: validPeerId,
      muted: false,
      cameraOff: type !== "video",
      joinedAt: Date.now(),
      socketIds: new Set([socket.id]),
    };

    const callObj = {
      callId,
      type,
      organizationId: orgId,
      starterId: uid,
      callMessageId,
      startedAt: new Date(),
      firstConnectedAt: null,
      finalized: false,
      participants: new Map([[uid, starterParticipant]]),
      ringingUserIds: new Set(),
      ringTimer: null,
      disconnectTimers: new Map(),
    };

    for (const memberId of access.memberIds) {
      if (memberId === uid) continue;
      callObj.ringingUserIds.add(memberId);
      io.to(`user:${memberId}`).emit("group-call:incoming", {
        chatId,
        callId,
        type,
        groupName: access.groupName,
        starter: { id: uid, name: uname, avatar: "" },
      });
    }

    callObj.ringTimer = setTimeout(() => {
      const current = activeGroupCalls.get(chatId);
      if (current && current.callId === callId && current.participants.size <= 1) {
        endGroupCall(chatId, "no-answer");
      }
    }, CALL_RING_TIMEOUT_MS);
    if (typeof callObj.ringTimer.unref === "function") callObj.ringTimer.unref();

    activeGroupCalls.set(chatId, callObj);

    const serialized = [serializeParticipant(starterParticipant)];
    if (typeof ack === "function") {
      ack({ ok: true, callId, participants: serialized });
    }
  });

  socket.on("group-call:join", async (data = {}, ack) => {
    if (!allowGroupCallEvent(socket)) return;
    const uid = String(socket.identity?.subjectId || "");
    const uname = String(socket.identity?.username || "Unknown");
    const orgId = String(socket.identity?.orgId || "");
    const isGlobalSuper = socket.identity?.globalRole === "super_admin";
    const chatId = typeof data?.chatId === "string" ? data.chatId.trim() : "";

    if (!uid || !chatId) {
      if (typeof ack === "function") ack({ ok: false, code: "INVALID_PAYLOAD" });
      return;
    }

    const access = await verifyGroupAccess({
      chatId,
      userId: uid,
      orgId,
      isGlobalSuper,
    });
    if (!access.ok) {
      socket.emit("group-call:error", { code: access.code || "FORBIDDEN" });
      if (typeof ack === "function") ack({ ok: false, code: access.code || "FORBIDDEN" });
      return;
    }

    const call = activeGroupCalls.get(chatId);
    if (!call) {
      socket.emit("group-call:error", { code: "NOT_ACTIVE" });
      if (typeof ack === "function") ack({ ok: false, code: "NOT_ACTIVE" });
      return;
    }

    const maxP = getMaxParticipants(call.type);
    if (!call.participants.has(uid) && call.participants.size >= maxP) {
      socket.emit("group-call:error", { code: "FULL", callId: call.callId });
      if (typeof ack === "function") ack({ ok: false, code: "FULL" });
      return;
    }

    const pendingTimer = call.disconnectTimers.get(uid);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      call.disconnectTimers.delete(uid);
    }

    const existingList = Array.from(call.participants.values())
      .filter((p) => p.userId !== uid)
      .map(serializeParticipant);

    const rawPeerId = typeof data?.peerId === "string" ? data.peerId.trim() : "";
    const peerPrefix = `rq-${uid}`;
    const validPeerId =
      rawPeerId === peerPrefix || rawPeerId.startsWith(`${peerPrefix}-`)
        ? rawPeerId
        : peerPrefix;

    let participant = call.participants.get(uid);
    if (!participant) {
      participant = {
        userId: uid,
        name: uname,
        avatar: "",
        peerId: validPeerId,
        muted: false,
        cameraOff: call.type !== "video",
        joinedAt: Date.now(),
        socketIds: new Set([socket.id]),
      };
      call.participants.set(uid, participant);
    } else {
      for (const oldSid of participant.socketIds || []) {
        if (oldSid && oldSid !== socket.id) {
          io.to(oldSid).emit("group-call:ended", {
            chatId,
            callId: call.callId,
            reason: "joined-elsewhere",
          });
        }
      }
      participant.peerId = validPeerId;
      participant.socketIds = new Set([socket.id]);
    }

    if (!call.firstConnectedAt && call.participants.size >= 2) {
      call.firstConnectedAt = new Date();
    }
    if (call.ringTimer && call.participants.size >= 2) {
      clearTimeout(call.ringTimer);
      call.ringTimer = null;
    }

    const serializedSelf = serializeParticipant(participant);
    socket.emit("group-call:joined", {
      chatId,
      callId: call.callId,
      type: call.type,
      participants: existingList,
    });

    for (const p of call.participants.values()) {
      if (p.userId !== uid) {
        io.to(`user:${p.userId}`).emit("group-call:participant-joined", {
          chatId,
          participant: serializedSelf,
        });
      }
    }

    if (typeof ack === "function") {
      ack({ ok: true, callId: call.callId, participants: existingList });
    }
  });

  socket.on("group-call:decline", async (data = {}) => {
    if (!allowGroupCallEvent(socket)) return;
    const uid = String(socket.identity?.subjectId || "");
    const chatId = typeof data?.chatId === "string" ? data.chatId.trim() : "";
    if (!uid || !chatId) return;

    const call = activeGroupCalls.get(chatId);
    if (!call) return;
    call.ringingUserIds.delete(uid);
    if (call.starterId && call.starterId !== uid) {
      io.to(`user:${call.starterId}`).emit("group-call:participant-declined", {
        chatId,
        userId: uid,
      });
    }
  });

  socket.on("group-call:leave", (data = {}) => {
    if (!allowGroupCallEvent(socket)) return;
    const uid = String(socket.identity?.subjectId || "");
    const chatId = typeof data?.chatId === "string" ? data.chatId.trim() : "";
    if (!uid || !chatId) return;
    removeParticipantFromGroupCall(chatId, uid);
  });

  socket.on("group-call:media-state", (data = {}) => {
    if (!allowGroupCallEvent(socket)) return;
    const uid = String(socket.identity?.subjectId || "");
    const chatId = typeof data?.chatId === "string" ? data.chatId.trim() : "";
    if (
      !uid ||
      !chatId ||
      typeof data?.muted !== "boolean" ||
      typeof data?.cameraOff !== "boolean"
    ) {
      return;
    }

    const call = activeGroupCalls.get(chatId);
    if (!call) return;
    const p = call.participants.get(uid);
    if (!p) return;

    p.muted = data.muted;
    p.cameraOff = data.cameraOff;

    for (const other of call.participants.values()) {
      if (other.userId !== uid) {
        io.to(`user:${other.userId}`).emit("group-call:participant-media", {
          chatId,
          userId: uid,
          muted: data.muted,
          cameraOff: data.cameraOff,
        });
      }
    }
  });

  socket.on("group-call:status", async (data = {}, ack) => {
    if (!allowGroupCallEvent(socket)) return;
    const uid = String(socket.identity?.subjectId || "");
    const orgId = String(socket.identity?.orgId || "");
    const isGlobalSuper = socket.identity?.globalRole === "super_admin";
    const chatId = typeof data?.chatId === "string" ? data.chatId.trim() : "";
    if (!uid || !chatId) {
      if (typeof ack === "function") ack({ active: false });
      return;
    }
    const access = await verifyGroupAccess({
      chatId,
      userId: uid,
      orgId,
      isGlobalSuper,
    });
    if (!access.ok) {
      if (typeof ack === "function") ack({ active: false });
      return;
    }
    if (typeof ack === "function") {
      ack(getActiveCallStatus(chatId));
    }
  });

  // Channels (org-scoped approval notifications & room-validated channel sends)
  socket.on("channel-approval-request", (channelData = {}) => {
    const { channelId, channelName, creatorRole, privacy } = channelData;
    const orgId = socket.identity?.orgId || "";
    const verifiedCreator = socket.identity?.username || "";
    if (!channelId) return;
    const payload = {
      channelId,
      channelName,
      createdBy: verifiedCreator,
      creatorRole,
      privacy,
    };
    if (orgId) {
      socket.to(`org:${orgId}`).emit("notify-admin", payload);
    }
  });

  socket.on("channel-approve", (channelData = {}) => {
    const isAdmin =
      socket.identity?.role === "admin" ||
      socket.identity?.globalRole === "super_admin";
    if (!isAdmin) return;
    const { channelId, channelName, createdBy, creatorRole } = channelData;
    for (const sid of getTargetSocketIds(createdBy)) {
      if (isSameOrgTarget(socket, sid)) {
        io.to(sid).emit("channel-approved", {
          channelId,
          channelName,
          createdBy,
          creatorRole,
          message: `Your channel "${channelName}" has been approved by an admin.`,
        });
      }
    }
  });

  socket.on("channel-reject", (channelData = {}) => {
    const isAdmin =
      socket.identity?.role === "admin" ||
      socket.identity?.globalRole === "super_admin";
    if (!isAdmin) return;
    const { channelId, channelName, createdBy, creatorRole } = channelData;
    for (const sid of getTargetSocketIds(createdBy)) {
      if (isSameOrgTarget(socket, sid)) {
        io.to(sid).emit("channel-rejected", {
          channelId,
          channelName,
          createdBy,
          creatorRole,
          message: `Your channel "${channelName}" has been rejected by an admin.`,
        });
      }
    }
  });

  socket.on("send-channel-msg", (data, ack) => {
    const { channelId, message, id, date } = data || {};
    const room = String(channelId || "");
    const cleanText = String(message || "").replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "");
    if (!room || !socket.rooms.has(room) || !cleanText) {
      if (typeof ack === "function") ack({ ok: false, error: "Invalid message or unauthorized channel room" });
      return;
    }
    const verifiedUsername = socket.identity?.username || "Unknown";
    const verifiedSubjectId = socket.identity?.subjectId || "";

    socket.to(room).emit("channel-msg-receive", {
      id,
      message,
      messageType: data?.messageType || undefined,
      feedback: data?.feedback || null,
      attachments: Array.isArray(data?.attachments) ? data.attachments : [],
      senderName: verifiedUsername,
      sender: verifiedSubjectId,
      channelId: room,
      replyTo: data?.replyTo || null,
      date: date || new Date(),
    });
    socket.to(room).emit("getChannelNotification", {
      sender: verifiedSubjectId,
      msg: message,
      messageType: data?.messageType || undefined,
      channelId: room,
      isRead: false,
      date: date || new Date(),
    });
    if (typeof ack === "function") {
      ack({ ok: true });
    }
  });

  socket.on("channel-file-upload", (data, ack) => {
    const { channelId, message, id, date } = data || {};
    const room = String(channelId || "");
    if (!room || !socket.rooms.has(room)) {
      if (typeof ack === "function") ack({ ok: false, error: "Unauthorized channel room" });
      return;
    }
    const verifiedSubjectId = socket.identity?.subjectId || "";

    socket.to(room).emit("channel-file-receive", {
      id,
      message: data.Url,
      from: verifiedSubjectId,
      sender: verifiedSubjectId,
      messageDetails: data.messageDetails,
      channelId: room,
      date: date || new Date(),
    });

    socket.to(room).emit("getChannelNotification", {
      sender: verifiedSubjectId,
      msg: data?.messageDetails?.caption || message,
      channelId: room,
      isRead: false,
      date: date || new Date(),
    });
    if (typeof ack === "function") {
      ack({ ok: true });
    }
  });
})