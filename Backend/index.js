const express = require("express");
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
const app = express();
require("dotenv").config();

const corsOptions = {
  origin: ["http://localhost:3000", "http://localhost:3001"],
  methods: ["GET", "POST", "PUT", "DELETE"],
  allowedHeaders: ["Content-Type"],
};

app.use(bodyParser.json());
app.use(fileUpload());
app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());
app.use("/api/chat", chatRoute);
app.use("/api/auth", userRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/channel", ChannelRoutes);
app.use("/api/notes",NotesRoute)
mongoose
  .connect(process.env.MONGO_URL, {})
  .then(() => {
    console.log("Database Connected Successfully");
  })
  .catch((error) => {
    console.log(error.message);
  });

const server = app.listen(process.env.PORT, () => {
  console.log(`Listening on port ${process.env.PORT}`);
});

const peerServer = ExpressPeerServer(server, {
  debug: true,
  path: "/myapp",
});

app.use("/peerjs", peerServer);

const io = socket(server, {
  cors: {
    origin: "http://localhost:3000",
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
    credentials: true,
  },
});

global.onlineUsers = new Map();

io.on("connection", (socket) => {
  global.chatSocket = socket;
  socket.on("add-user", (userId,role) => {
    onlineUsers.set(userId, socket.id,role);

    const onlineUsersArray = Array.from(onlineUsers.entries()).map(
      ([userId, {socketId,role}]) => ({
        userId,
        socketId,role
      })
    );
    io.emit("getOnlineUsers", onlineUsersArray);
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

      io.emit("user-logout", { userId });


      const onlineUsersArray = Array.from(onlineUsers.entries()).map(
        ([userId, {socketId,role}]) => ({
          userId,
          socketId,role
        })
      );

      io.emit("getOnlineUsers", onlineUsersArray);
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
  socket.on("send-msg", (data) => {
    const sendUserSocket = onlineUsers.get(data.to);

    if (sendUserSocket) {
      socket.to(sendUserSocket).emit("msg-recieve", {
        message: data.message,
        sender: data.from,
      });
      socket.to(sendUserSocket).emit("getNotification", {
        senderName: data.from,
        msg: data.message,
        isRead: false,
        date: new Date(),
      });
    }
  });

  socket.on("send-group-msg", (data) => {
    const { chatId, message, from, senderName,chatName } = data;
  
    // Emit the group message to other users in the group
    socket.to(chatId).emit("group-msg-receive", {
      message,
      senderName,
      chatName,
      sender: from,
      chatId,
      date: new Date(),
    });
    // console.log(`Group message emitted to chat ${chatId}`);
  
    // Emit group notification
    socket.to(chatId).emit("getGroupNotification", {
      sender:from,
      msg: message,
      chatName,
      chatId,
      isRead: false,
      date: new Date(),
    });
  });
  
    socket.on("group-file-upload", (data) => {
    const { chatId, message, from,chatName } = data;
     
    socket.to(chatId).emit("group-file-receive", {
      message:data.Url,
      messageDetails: data.messageDetails,
      chatId: chatId,
      sender:from,
      chatName:chatName
    });
    socket.to(chatId).emit("getGroupNotification", {
      sender:from,
      msg: message,
      chatName,
      chatId,
      isRead: false,
      date: new Date(),
    });
  });

  //Files
  socket.on("send-file", (data) => {
    const sendUserSocket = onlineUsers.get(data.to);

    
    if (sendUserSocket) {
      socket.to(sendUserSocket).emit("file-upload", {
        message: data.Url,
        messageDetails: data.messageDetails,
        sender: data.from,
      });

      socket.to(sendUserSocket).emit("getNotification", {
        senderName: data.from,
        msg: data.message,
        isRead: false,
        date: new Date(),
      });
    }
  });

  //voice calling

  socket.on("outgoing-voice-call", (data) => {
    
    const sendUserSocket = onlineUsers.get(data.to)
    if(sendUserSocket){
      socket.to(sendUserSocket).emit("incoming-voice-call", {
        from:data.from,
        to:data.to,
        message:data.message,
        profilePicture:data.profilePicture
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
    if(sendUserSocket){
      socket.to(sendUserSocket).emit("video-call-rejected", {
        from:data.from,
        to:data.to,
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
    
    socket.to(data.chatId).emit("group-video-call-ended", { chatId:data.chatId });
  })

  socket.on("reject-group-video-call", (data) => {    
    socket.to(data.chatId).emit("group-video-call-rejected", { chatId:data.chatId });
  })


  socket.on("participant-picked-up", (data) => {
    const { chatId, pickedUpBy } = data;
    socket.to(chatId).emit("user-picked-up", { userId: pickedUpBy, chatId });
});

  // Channels

  socket.on("channel-approval-request",(channelData)=>{
    const {channelId,channelName,createdBy,creatorRole,privacy}= channelData
  
    if(channelData){
      
      onlineUsers.forEach((value,key)=>{
        console.log("value",value);
        if(value && key !== createdBy){
          io.to(value).emit("notify-admin",{
            channelId,channelName,createdBy,creatorRole,privacy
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
  const {channelId, channelName,createdBy,creatorRole} = channelData
  if(channelData){
    if (onlineUsers.has(createdBy)){
      const creatorSocketId = onlineUsers.get(createdBy)
      io.to(creatorSocketId).emit("channel-rejected",{
        channelId,
        channelName,
        createdBy,
        creatorRole,
        message: `Your channel "${channelName}" has been rejected by an admin.`
      })
    }else {
      console.log(`User with ID ${createdBy} is not online.`);
    }
  }
})

socket.on("send-channel-msg",(data)=>{
  const {channelId, message, from, senderName } = data;
  
  socket.to(channelId).emit("channel-msg-receive", {
    message,
    senderName,
    sender: from,
    channelId: channelId,
    date: new Date(),
  });
  socket.to(channelId).emit("getChannelNotification", {
    sender:from,
    msg: message,
    
    channelId: channelId,
    isRead: false,
    date: new Date(),
  });
})

socket.on("channel-file-upload", (data) => {
const { channelId, message, from } = data;

socket.to(channelId).emit("channel-file-receive", {
  message:data.Url,
  from:from,
  messageDetails: data.messageDetails,
  channelId: channelId,
})

socket.to(channelId).emit("getChannelNotification", {
  sender:from,
  msg: message,
  channelId: channelId,
  isRead: false,
  date: new Date(),
})
})
})