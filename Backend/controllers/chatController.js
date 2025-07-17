const Chat = require("../models/chatModel");
const User = require("../models/userModel");
const DeletedChats = require("../models/DeleteChats");
const AWS = require("aws-sdk");
const s3 = new AWS.S3({
  endpoint:"https://nyc3.digitaloceanspaces.com",
  region:"us-east-1",
  accessKeyId: process.env.AWS_ACCESSKEYID,
  secretAccessKey: process.env.AWS_SECRETACCESSKEY
});
const createGroup = async (req, res) => {
  try {
    const { chatName, users, groupAdmin } = req.body;

    if (!chatName || !users || users.length < 3 || !groupAdmin) {
      return res.status(400).json({
        success: false,
        message:
          "All fields are required, and at least three users are needed.",
      });
    }

    const existingChat = await Chat.findOne({ chatName });
    if (existingChat) {
      return res.status(400).json({
        success: false,
        message: "A group chat with this name already exists.",
      });
    }
    const userDocs = await User.find({ _id: { $in: users } });
    if (userDocs.length !== users.length) {
      return res.status(400).json({
        success: false,
        message: "Some users are invalid.",
      });
    }

    const adminUser = await User.findById(groupAdmin);
    if (!adminUser) {
      return res.status(400).json({
        success: false,
        message: "Invalid group admin.",
      });
    }
    const formattedUsers = users.map((userId) => ({
      userId,
      status:
        userId.toString() === groupAdmin.toString() ? "active" : "inactive",
      leftAt: null,
    }));

    const chat = new Chat({
      chatName,
      isGroupChat: true,
      users: formattedUsers,
      groupAdmin,
    });

    await chat.save();
    const fullGroupChat = await Chat.findById(chat._id)
      .populate("users.userId", "-password")
      .populate("groupAdmin", "-password");

    return res.status(200).json({
      success: true,
      message: "Group chat created successfully",
      data: fullGroupChat,
    });
  } catch (error) {
    //console.error("Error creating group chat:", error);
    return res.status(500).json({
      success: false,
      message: "Server error. Please try again later.",
    });
  }
};

const removeParticipant = async (req, res) => {
  try {
    const { chatId, userId, participantId } = req.body;

    if (!chatId || !userId) {
      return res.status(400).json({
        success: false,
        message: "Chat ID and User ID are required.",
      });
    }
    const chat = await Chat.findById(chatId);
    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Group chat not found.",
      });
    }

    if (chat.groupAdmin.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "Only the group admin can remove participants.",
      });
    }

    const userIndex = chat.users.findIndex(
      (user) => user.userId.toString() === participantId?.toString()
    );
    if (userIndex === -1) {
      return res.status(404).json({
        success: false,
        message: "User is not part of this group chat.",
      });
    }

    chat.users.splice(userIndex, 1);

    await chat.save();

    return res.status(200).json({
      success: true,
      message: "Participant removed successfully.",
      data: chat,
    });
  } catch (error) {
    //console.error("Error removing participant:", error);
    return res.status(500).json({
      success: false,
      message: "Server error. Please try again later.",
    });
  }
};

const getAllChats = async (req, res, next) => {
  try {
    const chat = await Chat.find({ "users.userId": req.params.id })
      .sort({ createdAt: -1 })
      .populate({
        path: "users.userId",
        select: "username email profilePicture",
      })
      .populate("groupAdmin", "-password")
      .select([
        "chatName",
        "isGroupChat",
        "users",
        "profilePic",
        "latestMessage",
        "_id",
      ])
      .lean();

      
    return res.json({
      status: 200,
      chat,
    });
  } catch (error) {
    // console.error("Error fetching chats:", error.message);
    return res.json({
      status: 400,
      msg: error.message,
    });
  }
};

const removeGroup = async (req, res) => {
  const { chatId, userId } = req.body;

  try {
    const deletedRecord = await DeletedChats.create({
      chatId: chatId,
      userId: userId,
      reason: "User removed from group",
    });
    const updatedChat = await Chat.findById(chatId)
      .populate("users.userId", "-password")
      .populate("groupAdmin", "-password");

    if (!updatedChat) {
      return res
        .status(400)
        .json({ success: false, message: "Chat not found" });
    }

    const isAdminRemoved = updatedChat.groupAdmin._id.toString() === userId;

    if (isAdminRemoved) {
      const sortedUsers = updatedChat.users
        .filter((user) => user.userId._id.toString() !== userId)
        .sort((a, b) => a.userId.username.localeCompare(b.userId.username));
      if (sortedUsers.length > 0) {
        updatedChat.groupAdmin = sortedUsers[0].userId;

        await updatedChat.save();
      } else {
        // console.log('No users left in the group.');
      }
    }

    await Chat.findByIdAndUpdate(
      chatId,
      {
        $pull: { users: { userId: userId } },
      },
      { new: true }
    );

    const populatedDeletedRecord = await DeletedChats.findById(
      deletedRecord._id
    )
      .populate("chatId")
      .populate("userId");

    return res.status(200).json({
      success: true,
      chat: updatedChat,
      deletedRecord: populatedDeletedRecord,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Server error", error });
  }
};

const ReuploadFileOnly = (fileContent, fileName, ContentEncoding) => {
  // Setting up S3 upload parameters
  var params = {
    Bucket: process.env.AWS_BUCKETNAME,
    Key: `userProfileImage/${fileName}`,
    Body: fileContent,
    ACL:'public-read'
  };

  if (ContentEncoding) {
    params.ContentEncoding = ContentEncoding;
  }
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

const rename = async (req, res, next) => {
  try {
    const profilePic = req.files;
    const { chatName } = req.body;

    const chat = await Chat.findByIdAndUpdate(
      req.params.id,
      { chatName },
      { new: true }
    );

    if (!chat) {
      return res
        .status(400)
        .json({ success: false, message: "Chat not found" });
    }

    if (profilePic && profilePic.profilePic) {
      const awsuploads = await ReuploadFileOnly(
        profilePic?.profilePic.data,
        profilePic?.profilePic.name,
        ""
      );
      chat.profilePic = awsuploads.data;
    }
    await chat.save();

    return res.status(200).json({
      success: true,
      message: "Group name updated successfully",
      chat,
    });
  } catch (error) {
    //console.error("Error updating group name:", error);
    return res.status(500).json({ message: "Server error" });
  }
};

const exitGroup = async (req, res) => {
  const { chatId, userId } = req.body;

  try {
    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res
        .status(400)
        .json({ success: false, message: "Chat not found" });
    }
    const userIndex = chat.users.findIndex(
      (user) => user.userId.toString() === userId.toString()
    );

    if (userIndex === -1) {
      return res
        .status(400)
        .json({ success: false, message: "User is not part of the group" });
    }
    chat.users[userIndex].status = "left";
    chat.users[userIndex].leftAt = new Date();
    if (chat.groupAdmin.toString() === userId.toString()) {
      const activeUserIds = chat.users
        .filter((user) => user.status !== "left")
        .map((user) => user.userId);
      const sortedUsers = await User.find({ _id: { $in: activeUserIds } }).sort(
        { username: 1 }
      );

      if (sortedUsers.length > 0) {
        chat.groupAdmin = sortedUsers[0]._id;
      } else {
        chat.groupAdmin = null;
      }
    }

    await chat.save();

    return res
      .status(200)
      .json({ success: true, message: "You have exited the group", chat });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Server error", error });
  }
};

const addMemberToGroup = async (req, res) => {
  try {
    const { chatId, userIdToAdd, adminId } = req.body;



    const chat = await Chat.findById(chatId);
    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Group chat not found.",
      });
    }


    if (chat.groupAdmin.toString() !== adminId.toString()) {
      return res.status(403).json({
        success: false,
        message: "Only the group admin can add members.",
      });
    }


    // Check if the user is already a member
    const userExists = chat.users.some(
      (user) => user.userId.toString() === userIdToAdd.toString()
    );
    if (userExists) {
      return res.status(400).json({
        success: false,
        message: "User is already a member of this group.",
      });
    }


    const userToAdd = await User.findById(userIdToAdd);
    if (!userToAdd) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }


    // Add the user to the group
    chat.users.push({
      userId: userIdToAdd,
      status: 'inactive',
      leftAt: null
    });


    await chat.save();


    return res.status(200).json({
      success: true,
      message: "Member added successfully.",
      data: chat,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Server error. Please try again later.",
    });
  }
};

module.exports = {
  createGroup,
  removeParticipant,
  getAllChats,
  removeGroup,
  rename,
  exitGroup,
  addMemberToGroup
};
