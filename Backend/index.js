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
const { setSocketContext } = require("./utils/notificationService");
const { connectDB, getSharedConnection, getHrmsDB } = require("./config/db");
const { setHrmsIdentityConnection, identityRoutes, tokenService } = require("../../Requin-Office-Identity");
const { buildDisplayName } = require("./utils/hrmsIdentityResolver");
const Messages = require("./models/messageModel");
const app = express();
require("dotenv").config();

setHrmsIdentityConnection(getHrmsDB());

const allowedOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(",").map((o) => o.trim())
  : ["http://localhost:3000", "http://localhost:3001", "http://localhost:5173", "https://frontendchatapp-five.vercel.app"];

const corsOptions = {
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

app.use(bodyParser.json({ limit: "25mb" }));
app.use(bodyParser.urlencoded({ extended: true, limit: "25mb" }));
app.use(fileUpload());
app.use(cors(corsOptions));
app.use(express.json({ limit: "25mb" }));
app.use(cookieParser());
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Requin-Chat Backend is running",
    dbConnected: getSharedConnection().readyState === 1,
  });
});
app.use("/api/chat", chatRoute);
app.use("/api/auth", userRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/channel", ChannelRoutes);
app.use("/api/notes", NotesRoute);
app.use("/api/notifications", notificationRoute);
app.use("/api/saved", savedRoute);
app.use("/api/identity", identityRoutes);

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);

const peerServer = ExpressPeerServer(server, {
  debug: true,
  path: "/myapp",
});

app.use("/peerjs", peerServer);

const io = socket(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
    credentials: true,
  },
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

global.onlineUsers = new Map();
app.set("io", io);
setSocketContext(io, global.onlineUsers);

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
  socket.on("add-user", () => {
    const verifiedUserId = socket.identity?.username;
    const verifiedRole = socket.identity?.role;
    const orgId = socket.identity?.orgId || "";
    if (!verifiedUserId) return;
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

  // Join chat room
  socket.on("join chat", (chatId, userId) => {
    socket.join(chatId);
    console.log(`User ${userId} joined chat room ${chatId}`);

    console.log(`Rooms for socket ${socket.id}:`, socket.rooms);
    socket.to(chatId).emit("user-joined", { userId, chatId });
    socket.emit("joined-chat", {
      message: `You have joined chat ${chatId}`,
      chatId,
    });
  });

  socket.on("disconnect", () => {
    const userId = [...onlineUsers].find(
      ([id, sockId]) => sockId === socket.id
    )?.[0];

    if (userId) {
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

  // Join channel room (new functionality)
  socket.on("join-channel", (channelId, userId) => {
    socket.join(channelId);  // Join the channel room
    console.log(`User ${userId} joined channel ${channelId}`);

    // Optionally, notify the channel that the user joined
    socket.to(channelId).emit("user-joined-channel", { userId, channelId });

    // Notify the user that they have joined the channel
    socket.emit("joined-channel", {
      message: `You have joined channel ${channelId}`,
      channelId,
    });
  });
  //Messages
  socket.on("send-msg", (data, ack) => {
    const sendUserSocket = onlineUsers.get(data?.to);
    const senderOrg = socket.identity?.orgId || "";
    const targetSock = sendUserSocket ? io.sockets.sockets.get(sendUserSocket) : null;
    const targetOrg = targetSock?.identity?.orgId || "";
    const sameOrg =
      !senderOrg ||
      !targetOrg ||
      senderOrg === targetOrg ||
      socket.identity?.globalRole === "super_admin";

    if (sendUserSocket && sameOrg) {
      socket.to(sendUserSocket).emit("msg-recieve", {
        id: data.id,
        message: data.message,
        sender: data.from,
        date: data.date || new Date(),
      });
      socket.to(sendUserSocket).emit("getNotification", {
        senderName: data.from,
        msg: data.message,
        isRead: false,
        date: data.date || new Date(),
      });
    }
    if (typeof ack === "function") {
      ack({ ok: true, delivered: Boolean(sendUserSocket && sameOrg) });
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
    const { chatId, message, from, senderName, chatName, id, date } = data || {};
    if (!chatId) {
      if (typeof ack === "function") ack({ ok: false, error: "Missing chatId" });
      return;
    }

    socket.to(chatId).emit("group-msg-receive", {
      id,
      message,
      senderName,
      chatName,
      sender: from,
      chatId,
      date: date || new Date(),
    });

    socket.to(chatId).emit("getGroupNotification", {
      sender: from,
      msg: message,
      chatName,
      chatId,
      isRead: false,
      date: date || new Date(),
    });

    if (typeof ack === "function") {
      ack({ ok: true });
    }
  });

  socket.on("group-file-upload", (data, ack) => {
    const { chatId, message, from, chatName, id, date } = data || {};
    if (!chatId) {
      if (typeof ack === "function") ack({ ok: false, error: "Missing chatId" });
      return;
    }

    socket.to(chatId).emit("group-file-receive", {
      id,
      message: data.Url,
      messageDetails: data.messageDetails,
      chatId: chatId,
      sender: from,
      chatName: chatName,
      date: date || new Date(),
    });
    socket.to(chatId).emit("getGroupNotification", {
      sender: from,
      msg: message,
      chatName,
      chatId,
      isRead: false,
      date: date || new Date(),
    });
    if (typeof ack === "function") {
      ack({ ok: true });
    }
  });

  //Files
  socket.on("send-file", (data, ack) => {
    const sendUserSocket = onlineUsers.get(data?.to);
    const senderOrg = socket.identity?.orgId || "";
    const targetSock = sendUserSocket ? io.sockets.sockets.get(sendUserSocket) : null;
    const targetOrg = targetSock?.identity?.orgId || "";
    const sameOrg =
      !senderOrg ||
      !targetOrg ||
      senderOrg === targetOrg ||
      socket.identity?.globalRole === "super_admin";

    if (sendUserSocket && sameOrg) {
      socket.to(sendUserSocket).emit("file-upload", {
        id: data.id,
        message: data.Url,
        messageDetails: data.messageDetails,
        sender: data.from,
        date: data.date || new Date(),
      });

      socket.to(sendUserSocket).emit("getNotification", {
        senderName: data.from,
        msg: data.message,
        isRead: false,
        date: data.date || new Date(),
      });
    }
    if (typeof ack === "function") {
      ack({ ok: true, delivered: Boolean(sendUserSocket && sameOrg) });
    }
  });

  //voice calling

  socket.on("outgoing-voice-call", (data) => {

    const sendUserSocket = onlineUsers.get(data.to)
    if (sendUserSocket) {
      socket.to(sendUserSocket).emit("incoming-voice-call", {
        from: data.from,
        to: data.to,
        message: data.message,
        profilePicture: data.profilePicture
      });
    }
  })

  socket.on("reject-voice-call", (data) => {
    const sendUserSocket = onlineUsers.get(data.to);
    if (sendUserSocket) {
      socket.to(sendUserSocket).emit("voice-call-rejected", {});
    }
  });

  socket.on("accept-incoming-call", ({ id }) => {
    const sendUserSocket = onlineUsers.get(id);
    socket.to(sendUserSocket).emit("voice-call-accepted");
  });

  socket.on("end-voice-call", ({ from, to }) => {
    const receiverSocketId = onlineUsers.get(to);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit("voice-call-ended", { from });
    }
  });

  //video call
  socket.on("outgoing-video-call", (data) => {
    const sendUserSocket = onlineUsers.get(data.to);
    if (sendUserSocket) {
      socket.to(sendUserSocket).emit("incoming-video-call", {
        from: data.from,
        to: data.to,
        message: data.message,
      });
    }
  });

  socket.on("reject-video-call", (data) => {
    const sendUserSocket = onlineUsers.get(data.to)
    if (sendUserSocket) {
      socket.to(sendUserSocket).emit("video-call-rejected", {
        from: data.from,
        to: data.to,
      });
    }
  })

  socket.on("accept-incoming-call", ({ id }) => {
    const sendUserSocket = onlineUsers.get(id);
    socket.to(sendUserSocket).emit("accept-video-call");
  });

  socket.on("end-video-call", ({ from, to }) => {
    const receiverSocketId = onlineUsers.get(to);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit("Video-call-ended", { from });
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

  // Channels

  socket.on("channel-approval-request", (channelData) => {
    const { channelId, channelName, createdBy, creatorRole, privacy } = channelData

    if (channelData) {

      onlineUsers.forEach((value, key) => {
        console.log("value", value);
        if (value && key !== createdBy) {
          io.to(value).emit("notify-admin", {
            channelId, channelName, createdBy, creatorRole, privacy
          })
          console.log(`Notification sent to ${key} (socket ID: ${value})`);
          console.log("Notification Data:", {
            channelId,
            channelName,
            createdBy,
            creatorRole,
            privacy,
          });

        }
      })
    }
  })

  // Assuming you already have an object 'onlineUsers' that maps user IDs to socket IDs
  socket.on("channel-approve", (channelData) => {
    const { channelId, channelName, createdBy, creatorRole } = channelData;

    console.log("channelData", channelData);

    if (channelData) {
      // Check if the creator of the channel is online
      if (onlineUsers.has(createdBy)) {
        const creatorSocketId = onlineUsers.get(createdBy);

        // Emit the approval notification to the creator
        io.to(creatorSocketId).emit("channel-approved", {
          channelId,
          channelName,
          createdBy,
          creatorRole,
          message: `Your channel "${channelName}" has been approved by an admin.`
        });
      } else {
        console.log(`User with ID ${createdBy} is not online.`);
      }
    }
  });

  socket.on("channel-reject", (channelData) => {
    const { channelId, channelName, createdBy, creatorRole } = channelData
    if (channelData) {
      if (onlineUsers.has(createdBy)) {
        const creatorSocketId = onlineUsers.get(createdBy)
        io.to(creatorSocketId).emit("channel-rejected", {
          channelId,
          channelName,
          createdBy,
          creatorRole,
          message: `Your channel "${channelName}" has been rejected by an admin.`
        })
      } else {
        console.log(`User with ID ${createdBy} is not online.`);
      }
    }
  })

  socket.on("send-channel-msg", (data, ack) => {
    const { channelId, message, from, senderName, id, date } = data || {};
    if (!channelId) {
      if (typeof ack === "function") ack({ ok: false, error: "Missing channelId" });
      return;
    }

    socket.to(channelId).emit("channel-msg-receive", {
      id,
      message,
      senderName,
      sender: from,
      channelId: channelId,
      date: date || new Date(),
    });
    socket.to(channelId).emit("getChannelNotification", {
      sender: from,
      msg: message,
      channelId: channelId,
      isRead: false,
      date: date || new Date(),
    });
    if (typeof ack === "function") {
      ack({ ok: true });
    }
  })

  socket.on("channel-file-upload", (data, ack) => {
    const { channelId, message, from, id, date } = data || {};
    if (!channelId) {
      if (typeof ack === "function") ack({ ok: false, error: "Missing channelId" });
      return;
    }

    socket.to(channelId).emit("channel-file-receive", {
      id,
      message: data.Url,
      from: from,
      sender: from,
      messageDetails: data.messageDetails,
      channelId: channelId,
      date: date || new Date(),
    })

    socket.to(channelId).emit("getChannelNotification", {
      sender: from,
      msg: message,
      channelId: channelId,
      isRead: false,
      date: date || new Date(),
    })
    if (typeof ack === "function") {
      ack({ ok: true });
    }
  })
})