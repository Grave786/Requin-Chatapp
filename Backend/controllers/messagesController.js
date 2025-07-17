const Messages = require("../models/messageModel");
const Chat = require("../models/chatModel");
const Channel = require("../models/ChannelModel")
const User = require("../models/userModel")
const AWS = require("aws-sdk");
const path = require("path"); // Import path module
require("dotenv").config();

const s3 = new AWS.S3({
  endpoint: "https://nyc3.digitaloceanspaces.com",
  region: "us-east-1",
  accessKeyId: process.env.AWS_ACCESSKEYID,
  secretAccessKey: process.env.AWS_SECRETACCESSKEY,
  correctClockSkew: true, // Automatically adjusts for clock skew
});


const addMessage = async (req, res, next) => {
  try {
      const { from, to, message } = req.body;

      // Create the message document
      const data = await Messages.create({
          message: { text: message },
          users: [from, to], 
          sender: from, 
      });

      await User.findOneAndUpdate(
          { username: from },
          { $push: { messages: data.createdAt } }
      );
      await User.findOneAndUpdate(
          { username: to },
          { $push: { messages: data.createdAt } }
      );

      return res.json({
          status: 200,
          success: true,
          msg: "Message added successfully.",
          data: data,
      });
  } 
  catch (error) {
      console.error("Error adding message:", error);
      return res.status(400).json({
          status: 400,
          msg: error.message || "An error occurred",
      });
  }
};

// api to get all the text messages for single user
const getallMessage = async (req, res) => {
  try {
    const { from, to } = req.body;

    const messages = await Messages.find({
      users: {
        $all: [from, to],
      },
    }).sort({ updatedAt: 1 });

    const projectedMessages = messages.map((msg) => {
      return {
        fromSelf: msg.sender.toString() === from,
        message: msg.message.text,
        messageDetails: msg.messageDetails,
        date: msg.createdAt,
        Id: msg._id,
      };
    });
    res.json(projectedMessages);
  } catch (error) {
    return res.json({
      status: 400,
      msg: error.msg,
    });
  }
};

const getMsgHistory = async (req, res, next) => {
  try {
    const allMessages = await Messages.find({});

    return res.json({
      status: 200,
      data: allMessages,
    });
  } catch (error) {
    return res.json({
      status: 400,
      msg: error.message,
    });
  }
};

const getUploadFile = async (req, res) => {
  try {
    const uploadFiles = req.files;
    const { from, to } = req.body;

    // Validate input
    if (!uploadFiles || !uploadFiles.files || !uploadFiles.files.data || !uploadFiles.files.name) {
      return res.status(400).json({ status: 400, message: "No files found in the request." });
    }

    // Upload file to S3
    const awsuploads = await uploadFileOnly(
      uploadFiles.files.data,
      uploadFiles.files.name,
      ""
    );

    // Check AWS upload response
    if (awsuploads.statusCode !== 200) {
      return res.status(500).json({
        status: 500,
        message: "File upload failed.",
        error: awsuploads.error,
      });
    }

    // Extract file name from URL
    const uploadedFileUrl = awsuploads.data;
    const fileName = path.basename(uploadedFileUrl);

    // Save message in the database
    const data = new Messages({
      message: { text: uploadedFileUrl || "" },
      messageDetails: { fileName },
      users: [from, to],
      sender: from,
    });
    await data.save();

    return res.status(200).json({
      status: 200,
      msg: "File uploaded successfully.",
      data: data,
    });
  } catch (error) {
    console.error("Error in getUploadFile:", error);
    return res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};


//api for voice recording audio files
const getaudioUrl = async (req, res) => {
  try {
    const { from, to, audio } = req.body;

    if (!audio) {
      return res.status(400).json({
        status: 400,
        msg: "Audio file is required.",
      });
    }

    const base64Data = audio.replace(/^data:audio\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");

    const params = {
      Bucket: process.env.AWS_BUCKETNAME,
      Key: `audio/${Date.now()}.webm`,
      Body: buffer,
      ContentType: "audio/webm",
      ACL:'public-read'
    };

    const awsUploadResponse = await s3.upload(params).promise();

    const data = new Messages({
      message: { text: awsUploadResponse.Location },
      users: [from, to],
      sender: from,
    });

    await data.save();

    return res.status(200).json({
      status: 200,
      msg: "Audio file uploaded successfully.",
      data: data,
    });
  } catch (error) {
    return res.status(400).json({
      status: 400,
      msg: error.message,
    });
  }
};

const getUploadFileUrl = async (req, res) => {
  try {
    const fileUrl = req.body.file;
    const getFile = await get_secure_url(fileUrl);

    return res.status(200).json({
      status: 200,
      data: getFile,
    });
  } catch (error) {
    return res.json({
      status: 400,
      msg: error.message,
    });
  }
};

const uploadFileOnly = (fileContent, fileName, ContentEncoding) => {
  // Setting up S3 upload parameters
  var params = {
    Bucket: process.env.AWS_BUCKETNAME,
    Key: fileName,
    Body: fileContent,
    ACL:'public-read'
  };

  if (ContentEncoding) {
    params.ContentEncoding = ContentEncoding;
  }

  // Uploading files to the bucket
  return new Promise((resolve, reject) => {
    s3.upload(params, function (err, data) {
      if (err) {
        resolve({
          statusCode: 500,
          error: err,
        });
        return;
      }
      resolve({
        statusCode: 200,
        data: data.Location,
      });
    });
  });
};

const sendMessageToGroup = async (req, res) => {
  const {
    chatId,
    chatName,
    senderName,
    senderId,
    messageContent,
    messageDetails,
  } = req.body;

  // if (!chatId || !senderId || !messageContent) {
  //   return res.status(400).json({ error: "All fields are required." });
  // }

  try {
    const chat = await Chat.findById(chatId).populate({
      path: "users.userId",
      select: "username email profilePicture",
    });

    if (!chat) {
      return res.status(404).json({ error: "Chat not found." });
    }
    const userInChat = chat.users.find(
      (user) => user.userId._id.toString() === senderId.toString()
    );

    if (!userInChat) {
      return res.status(400).json({ error: "User is not part of the group." });
    }

    if (userInChat.status === "left") {
      return res
        .status(403)
        .json({ error: "You have left the group and cannot send messages." });
    }
    const newMessage = new Messages({
      message: { text: messageContent },
      chatName: chatName,
      chat: chatId,
      messageDetails: messageDetails || {},
      users: chat.users,
      sender: senderId,
      senderName: senderName,
    });
    const savedMessage = await newMessage.save();

    chat.latestMessage = savedMessage._id;
    await chat.save();
    const populatedMessage = await Messages.findById(savedMessage._id)
      .populate("sender", "username profilePicture email")
      .populate({
        path: "chat",
        populate: {
          path: "users.userId",
          select: "username email profilePicture",
        },
      });
      // console.log("populatedMessage",populatedMessage);
     
    res.status(200).json(populatedMessage);
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ error: "An error occurred while sending the message." });
  }
};

const getGroupMessages = async (req, res) => {
  try {
    const { chatId, userId } = req.params;

    const chat = await Chat.findById(chatId).populate(
      "users.userId",
      "-password"
    );

    console.log("chat", chat);
    
    if (!chat || !chat.isGroupChat) {
      return res
        .status(404)
        .json({ success: false, msg: "Group chat not found." });
    }

    const userDetail = chat.users.find(
      (item) => item.userId._id.toString() === userId
    );
    if (!userDetail) {
      return res.status(403).json({
        success: false,
        msg: "You are not a member of this group chat.",
      });
    }

    const condition = { chat: chatId };
    if (userDetail.status === "left" && userDetail.leftAt) {
      condition.createdAt = { $lt: userDetail.leftAt };
    } else {
      //console.log("User is active in the group, fetching all messages.");
    }

    const messages = await Messages.find(condition)
      .populate("sender", "username profilePicture email")
      .sort({ createdAt: 1 });

    const projectedMessages = messages.map((msg) => ({
      message: msg.message.text,
      messageDetails: msg.messageDetails,
      date: msg.createdAt,
      id: msg._id,
      fromSelf: msg.sender._id.toString() === userId,
      sender: {
        id: msg.sender._id,
        username: msg.sender.username,
        profilePicture: msg.sender.profilePicture,
        email: msg.sender.email,
      },
    }));

    return res.json({
      success: true,
      data: projectedMessages,
      users: chat.users,
    });
  } catch (error) {
    //console.error("Error fetching group messages:", error);
    return res
      .status(500)
      .json({ success: false, msg: "Error fetching group chat messages." });
  }
};

const getUploadFileForGroup = async (req, res) => {
  try {
    const uploadFiles = req.files;
    const { chatName, senderName, sender, chatId } = req.body
    

    if (!chatId || !sender) {
      return res.status(400).json({
        status: 400,
        message: "Sender and Chat ID are required.",
      });
    }

    const chat = await Chat.findById(chatId).populate({
      path: "users.userId",
      select: "username email profilePicture",
    });

    if (!chat || !chat.isGroupChat) {
      return res.status(404).json({
        status: 404,
        message: "Group chat not found.",
      });
    }

    const userInChat = chat.users.find(
      (user) => user.userId._id.toString() === sender.toString()
    );

    if (!userInChat) {
      return res.status(400).json({
        status: 400,
        message: "User is not part of the group.",
      });
    }

    // Check if the user's status is "left"
    if (userInChat.status === "left") {
      return res.status(403).json({
        status: 403,
        message: "You have left the group and cannot upload files.",
      });
    }
    
    const awsuploads = await uploadFileOnly(
      uploadFiles.files.data,
      uploadFiles.files.name,
      ""
    );

    // Extract file name from URL
    const uploadedFileUrl = awsuploads.data; // URL returned by S3 upload
    const fileName = path.basename(uploadedFileUrl);
    const data = new Messages({
      message: { text: awsuploads.data },
       messageDetails: {fileName},
      users: chat.users.map((user) => user._id),
      sender: sender,
      chatName: chatName,
      senderName: senderName,
      chat: chatId,
    });
    
    await data.save();

    return res.status(200).json({
      status: 200,
      msg: "File uploaded to group chat",
      data: data,
    });
  } catch (error) {
    //console.error("Error in getUploadFileForGroup:", error);
    return res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};


const getAudioUrlForGroup = async (req, res) => {
  try {
    const { chatName, senderName, sender, chatId, audio } = req.body;

    if (!audio || !chatId) {
      return res.status(400).json({
        status: 400,
        msg: "Audio file and chatId are required.",
      });
    }

    const base64Data = audio.replace(/^data:audio\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");

    const chat = await Chat.findById(chatId).populate(
      "users",
      "username email profilePicture"
    );

    if (!chat) {
      return res.status(404).json({
        status: 404,
        msg: "Chat not found.",
      });
    }

    if (!chat.isGroupChat) {
      return res.status(400).json({
        status: 400,
        msg: "The chat is not a valid group chat.",
      });
    }

    const userInChat = chat.users.find(
      (user) => user.userId._id.toString() === sender.toString()
    );

    if (!userInChat) {
      return res.status(400).json({
        status: 400,
        msg: "User is not part of the group.",
      });
    }

    // Check if the user has left the group
    if (userInChat.status === "left") {
      return res.status(403).json({
        status: 403,
        msg: "You have left the group and cannot upload audio files.",
      });
    }


    // Prepare S3 upload parameters
    const params = {
      Bucket: process.env.AWS_BUCKETNAME,
      Key: `audio/group/${Date.now()}.webm`,
      Body: buffer,
      ContentType: "audio/webm",
      ACL:'public-read'
    };

    const awsUploadResponse = await s3.upload(params).promise();

    const messageData = new Messages({
      message: { text: awsUploadResponse.Location },
      users: chat.users.map((user) => user._id),
      sender: sender,
      chatName: chatName,
      senderName: senderName,
      chat: chatId,
    });

    await messageData.save();

    return res.status(200).json({
      status: 200,
      msg: "Audio file uploaded successfully to the group.",
      data: messageData,
    });
  } catch (error) {
    return res.status(500).json({
      status: 500,
      msg: "Server error. Please try again later.",
      error: error.message,
    });
  }
};
//start voice call api 
const startCall = async(req, res) => {
  try {
      const { from, to, message } = req.body;

      const voiceCall = await Messages.create({
          message: { text: message },
          users: [from, to],
          sender: from,
      });
      
      if (voiceCall) {
          res.status(201).json({
              status: 201,
              success: true,
              message: "Voice call started",
              data: voiceCall,
          });
      } else {
          res.status(500).json({
              status: 500,
              success: false,
              message: "Failed to start the voice call",
          });
      }
  } catch (error) {
      res.status(400).json({
          status: 400,
          message: error.message,
      });
  }
};

//start video call api
const startVideoCall = async (req, res) => {
  try {
    const { from, to, message } = req.body;
    const videoCall = await Messages.create({
      message: { text: message },
      users: [from, to],
      sender: from,
    });

    if (videoCall) {
      res.status(201).json({
        status: 201,
        success: true,
        message: "videoCall call started",
        data: videoCall,
      });
    } else {
      res.status(500).json({
        status: 500,
        success: false,
        message: "Failed to start the videoCall call",
      });
    }
  } catch (error) {
    res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};

const startGroupCall = async (req, res) => {
  try {
    const { from, chatId, message } = req.body;
    const chat = await Chat.findById(chatId).populate(
      "users",
      "username email profilePicture"
    );

    const groupVoiceCall = await Messages.create({
      message: { text: message },
      chat: chatId,
      users: chat.users,
      sender: from,
    });

    if (groupVoiceCall) {
      res.status(201).json({
        status: 201,
        success: true,
        message: "Group voice call started",
        data: groupVoiceCall,
      });
    } else {
      res.status(500).json({
        status: 500,
        success: false,
        message: "Failed to start the group voice call",
      });
    }
  } catch (error) {
    res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};

const startGroupVideoCall = async (req, res) => {
  try {
    const { from, chatId, message } = req.body;
    const groupChat = await Chat.findById(chatId).populate(
      "users",
      "username email profilePicture"
    );

    const groupVideoCall = await Messages.create({
      message: { text: message },
      chat: chatId,
      users: groupChat.users,
      sender: from,
    });
    if (groupVideoCall) {
      res.status(201).json({
        status: 201,
        success: true,
        message: "Group video call started",
        data: groupVideoCall,
      });
    } else {
      res.status(500).json({
        status: 500,
        success: false,
        message: "Failed to start the group video call",
      });
    }
  } catch (error) {
    res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};

const sendMessageToChannel = async (req,res)=>{
try {
  const {channelId, senderId,senderName, messageContent, messageDetails} = req.body
  const channel = await Channel.findById(channelId).populate({path:"participants.user",select:"username email profilePicture"})
  if(!channel){
    return res.status(404).json({message:"Channel Not Found"})
  }

  //Create a new Message
  const newMessage = new Messages({
    message:{text:messageContent},
    chatName:channel.name,
    sender:senderId,
    senderName:senderName,
    users: channel.participants.map(participant => participant.user.toString()),
    channels:channelId,
    messageDetails:messageDetails || {},
  })

//  console.log("new Message",newMessage);
  
  await newMessage.save()

  channel.messages.push(newMessage._id)
  await channel.save()
 
  const populatedChannelMessage = await Messages.findById(newMessage._id)
  .populate("sender","username profilePicture email") .populate({path:"channels",populate:{
    path:"participants.user", select:"username email profilePicture"
  }})
//  console.log("populatedChannelMessage",populatedChannelMessage);
  
  return res.status(201).json({message:"Message Sent",data:populatedChannelMessage})
} catch (error) {
  console.error(err);
  return res.status(500).json({message:"Server Error",error:err.message})
}
}

const getChannelMessages = async (req, res) => {
  try {
    const { channelId, userId } = req.params;

    // Find the channel and populate participant details
    const channel = await Channel.findById(channelId).populate(
      "participants.user",
      "username email profilePicture"
    );

    
    // Check if the channel exists and is a valid channel
    if (!channel || !channel.isChannel) {
      return res.status(404).json({
        success: false,
        message: "Channel not found or not a valid channel.",
      });
    }

    // // Check if the user is part of the channel
    // const userIsParticipant = channel.participants.some(
    //   (participant) => participant.user._id.toString() === userId
    // );

    // if (!userIsParticipant) {
    //   return res.status(403).json({
    //     success: false,
    //     message: "You are not a participant of this channel.",
    //   });
    // }

    // Fetch the messages associated with this channel
    const messages = await Messages.find({ channels: channelId })
      .populate("sender", "username profilePicture email")
      .sort({ createdAt: 1 });
      
    // Project the messages to match the desired response structure
    const projectedChannelMessages = messages.map((msg) => ({
      message: msg.message.text,
      messageDetails: msg.messageDetails,
      date: msg.createdAt,
      id: msg._id,
      fromSelf: msg.sender._id.toString() === userId,
      sender: {
        id: msg.sender._id,
        username: msg.sender.username,
        profilePicture: msg.sender.profilePicture,
        email: msg.sender.email,
      },
    }));

    
    // Return the response
    return res.status(200).json({
      success: true,
      message: "Messages fetched successfully.",
      data: projectedChannelMessages,
      participants: channel.participants,
    });
  } catch (error) {
    console.error("Error fetching channel messages:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching channel messages.",
      error: error.message,
    });
  }
};


const getUploadFileForChannel = async (req, res) => {
 try {
  const uploadFiles = req.files;
  const{channelId, senderName, sender, messageContent, messageDetails} = req.body

  if (!channelId || !sender) {
    return res.status(400).json({ message: "Channel ID and sender are required." });
  }

  const channel = await Channel.findById(channelId).populate({
    path: "participants.user", 
    select: "username email profilePicture",
  })

  if (!channel || !channel.isChannel) {
    return res.status(404).json({ message: "Channel not found." });
  }

  const awsuploads = await uploadFileOnly(
    uploadFiles.files.data,
    uploadFiles.files.name,
  )
  const uploadedFileUrl = awsuploads.data;
  const fileName = path.basename(uploadedFileUrl);

  const newMessage = new Messages({
    message: { text: awsuploads.data },
    chatName: channel.name,
    sender: sender,
    senderName: senderName,
    users: channel.participants.map((participant) => participant.user.toString()),
    channels: channelId,
    messageDetails: {fileName},
  })

  await newMessage.save()
  return res.status(200).json({ message: "File uploaded successfully." ,data: newMessage });
 } catch (error) {
  console.error("Error uploading file:", error);
  return res.status(500).json({ message: "File upload failed.", error: error.message });
 }
}

const getAudioForChannel = async(req, res) => {
  try {
    const {channelId,senderName,sender, audio} = req.body
    if(!audio || !channelId){
      return res.status(400).json({message:"Audio and Channel ID are required"})
    }
    const base64Data = audio.replace(/^data:audio\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");

    const channel = await Channel.findById(channelId).populate({
      path: "participants.user", 
      select: "username email profilePicture",
    })

    if (!channel || !channel.isChannel) {        
      return res.status(404).json({ message: "Channel not found." });
    }
    const params = {
      Bucket: process.env.AWS_BUCKETNAME,
      Key: `audio/channel/${Date.now()}.webm`,
      Body: buffer,
      ContentType: "audio/webm",
      ACL:'public-read'
    };

    const awsUploadResponse = await s3.upload(params).promise();

    const newMessage = new Messages({
      message: { text: awsUploadResponse.Location },
      chatName: channel.name,
      sender: sender,
      senderName: senderName,
      users: channel.participants.map((participant) => participant.user.toString()),
      channels: channelId,
    })

    await newMessage.save()
    return res.status(200).json({ message: "Audio uploaded successfully." ,data: newMessage });
  } catch (error) {
    console.error("Error uploading audio:", error);
    return res.status(500).json({ message: "Audio upload failed.", error: error.message });
    }
 
}
module.exports = {
  addMessage,
  getallMessage,
  getMsgHistory,
  getUploadFile,
  getUploadFileUrl,
  sendMessageToGroup,
  getGroupMessages,
  getUploadFileForGroup,
  getAudioUrlForGroup,
  getaudioUrl,
  startCall,
  startVideoCall,
  startGroupCall,
  startGroupVideoCall,sendMessageToChannel,getChannelMessages,getUploadFileForChannel,getAudioForChannel
};
