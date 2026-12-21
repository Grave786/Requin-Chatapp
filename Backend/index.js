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
const ChannelRoutes = require("./routes/channelRoute")
const NotesRoute = require("./routes/noteRoute")
const notificationRoute = require("./routes/notificationRoute");
const savedRoute = require("./routes/savedRoute");
const uploadRoute = require("./routes/uploadRoute");
const feedbackRoute = require("./routes/feedbackRoute");
const { setSocketContext } = require("./utils/notificationService");
const { connectDB, disconnectDB, getSharedConnection, getHrmsDB } = require("./config/db");
const { apiRateLimiter } = require("./middleware/rateLimitMiddleware");
const { setHrmsIdentityConnection, identityRoutes, tokenService } = require("./Identity");
const { buildDisplayName, findHrmsUserById } = require("./utils/hrmsIdentityResolver");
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

global.onlineUsers = new Map();
const onlineUserSockets = new Map(); // username -> Set<socketId>
app.set("io", io);
setSocketContext(io, global.onlineUsers);

function getTargetSocketIds(username) {
  const key = String(username || "");
  const set = onlineUserSockets.get(key);
  if (set && set.size > 0) return Array.from(set);
  const single = onlineUsers.get(key);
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
        sender: verifiedFrom,
        replyTo: data.replyTo || null,
        date: data.date || new Date(),
      });
      socket.to(sid).emit("getNotification", {
        senderName: verifiedFrom,
        msg: data.message,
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
      msg: message,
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
        msg: data.message,
        isRead: false,
        date: data.date || new Date(),
      });
    }
    if (typeof ack === "function") {
      ack({ ok: true, delivered: targetSockets.length > 0 });
    }
  });

  //voice calling (enforce org isolation, verified sender & delivery ack)
  socket.on("outgoing-voice-call", (data = {}, ack) => {
    const verifiedFrom = socket.identity?.username;
    if (!verifiedFrom || !data.to) {
      if (typeof ack === "function") ack({ ok: false, offline: true, delivered: false });
      return;
    }
    const targetSockets = getTargetSocketIds(data.to).filter((sid) =>
      isSameOrgTarget(socket, sid)
    );
    if (targetSockets.length === 0) {
      if (typeof ack === "function") ack({ ok: false, offline: true, delivered: false });
      return;
    }
    for (const sid of targetSockets) {
      socket.to(sid).emit("incoming-voice-call", {
        from: verifiedFrom,
        callerId: socket.identity?.subjectId || "",
        to: data.to,
        message: data.message,
        profilePicture: data.profilePicture,
        callMessageId: data.callMessageId || null,
      });
    }
    if (typeof ack === "function") ack({ ok: true, delivered: true });
  });

  socket.on("reject-voice-call", (data = {}) => {
    if (!data.to) return;
    for (const sid of getTargetSocketIds(data.to)) {
      if (isSameOrgTarget(socket, sid)) {
        socket.to(sid).emit("voice-call-rejected", {});
      }
    }
  });

  socket.on("call-busy", (data = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (!data.to || !verifiedFrom) return;
    for (const sid of getTargetSocketIds(data.to)) {
      if (isSameOrgTarget(socket, sid)) {
        socket.to(sid).emit("call-busy", { from: verifiedFrom });
      }
    }
  });

  socket.on("accept-incoming-call", (data = {}) => {
    const target = data.to || data.id;
    const verifiedFrom = socket.identity?.username;
    if (!target) return;
    for (const sid of getTargetSocketIds(target)) {
      if (isSameOrgTarget(socket, sid)) {
        if (data.callType === "video") {
          socket.to(sid).emit("accept-video-call", { from: verifiedFrom, peerId: data.peerId });
        } else {
          socket.to(sid).emit("voice-call-accepted", { from: verifiedFrom, peerId: data.peerId });
        }
      }
    }
  });

  socket.on("end-voice-call", ({ to } = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (!to || !verifiedFrom) return;
    for (const sid of getTargetSocketIds(to)) {
      if (isSameOrgTarget(socket, sid)) {
        io.to(sid).emit("voice-call-ended", { from: verifiedFrom });
      }
    }
  });

  //video call
  socket.on("outgoing-video-call", (data = {}, ack) => {
    const verifiedFrom = socket.identity?.username;
    if (!verifiedFrom || !data.to) {
      if (typeof ack === "function") ack({ ok: false, offline: true, delivered: false });
      return;
    }
    const targetSockets = getTargetSocketIds(data.to).filter((sid) =>
      isSameOrgTarget(socket, sid)
    );
    if (targetSockets.length === 0) {
      if (typeof ack === "function") ack({ ok: false, offline: true, delivered: false });
      return;
    }
    for (const sid of targetSockets) {
      socket.to(sid).emit("incoming-video-call", {
        from: verifiedFrom,
        callerId: socket.identity?.subjectId || "",
        to: data.to,
        message: data.message,
        profilePicture: data.profilePicture,
        callMessageId: data.callMessageId || null,
      });
    }
    if (typeof ack === "function") ack({ ok: true, delivered: true });
  });

  socket.on("reject-video-call", (data = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (!verifiedFrom || !data.to) return;
    for (const sid of getTargetSocketIds(data.to)) {
      if (isSameOrgTarget(socket, sid)) {
        socket.to(sid).emit("video-call-rejected", {
          from: verifiedFrom,
          to: data.to,
        });
      }
    }
  });

  socket.on("end-video-call", ({ to } = {}) => {
    const verifiedFrom = socket.identity?.username;
    if (!to || !verifiedFrom) return;
    for (const sid of getTargetSocketIds(to)) {
      if (isSameOrgTarget(socket, sid)) {
        io.to(sid).emit("Video-call-ended", { from: verifiedFrom });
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
      senderName: verifiedUsername,
      sender: verifiedSubjectId,
      channelId: room,
      replyTo: data?.replyTo || null,
      date: date || new Date(),
    });
    socket.to(room).emit("getChannelNotification", {
      sender: verifiedSubjectId,
      msg: message,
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
      msg: message,
      channelId: room,
      isRead: false,
      date: date || new Date(),
    });
    if (typeof ack === "function") {
      ack({ ok: true });
    }
  });
})