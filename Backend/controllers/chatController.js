const crypto = require("crypto");
const path = require("path");
const mongoose = require("mongoose");
const Chat = require("../models/chatModel");
const Channel = require("../models/ChannelModel");
const DeletedChats = require("../models/DeleteChats");
const Notification = require("../models/notificationModel");
const ConversationPreference = require("../models/ConversationPreferenceModel");
const {
  buildSpacesObjectUrl,
  signSpacesUrl,
  uploadPrivateObject,
} = require("../utils/fileUploadGuard");
const {
  findHrmsUserById,
  findHrmsUsersByIds,
  listAuthorizedChatUsers,
  hydrateDocsWithHrmsUsers,
  assertUsersInOrg,
} = require("../utils/hrmsIdentityResolver");
const AWS = require("aws-sdk");
const s3 = new AWS.S3({
  endpoint:"https://nyc3.digitaloceanspaces.com",
  region:"us-east-1",
  accessKeyId: process.env.AWS_ACCESSKEYID,
  secretAccessKey: process.env.AWS_SECRETACCESSKEY
});
const createGroup = async (req, res) => {
  try {
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const perms = Array.isArray(req.identity?.permissions)
      ? req.identity.permissions
      : [];
    const canCreate =
      isGlobalSuper ||
      perms.includes("*") ||
      perms.includes("chat:group:create");
    if (!canCreate) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: Only admin, lead, or manager roles can create groups.",
      });
    }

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
    const orgCheck = await assertUsersInOrg(
      users,
      req.identity?.orgId || "",
      isGlobalSuper
    );
    const userMap = orgCheck.userMap;
    if (userMap.size !== users.length) {
      return res.status(400).json({
        success: false,
        message: "Some users are invalid.",
      });
    }
    if (!orgCheck.ok) {
      return res.status(403).json({
        success: false,
        message: "Cross-organization group creation is not allowed.",
      });
    }

    const adminUser = await findHrmsUserById(groupAdmin);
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
    const rawGroupChat = await Chat.findById(chat._id).lean();
    const fullGroupChat = await hydrateDocsWithHrmsUsers(rawGroupChat, [
      "users.userId",
      "groupAdmin",
    ]);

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
    const { chatId, participantId } = req.body;
    const actingUserId = String(req.identity?.subjectId || "");
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    if (!chatId || !actingUserId) {
      return res.status(400).json({
        success: false,
        message: "Chat ID is required.",
      });
    }
    const chat = await Chat.findById(chatId);
    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Group chat not found.",
      });
    }

    if (chat.groupAdmin?.toString() !== actingUserId && !isGlobalSuper) {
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
    const actingUserId = String(req.identity?.subjectId || "");
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    if (!isGlobalSuper && String(req.params.id) !== actingUserId) {
      return res.status(403).json({ success: false, msg: "Forbidden" });
    }
    const targetUserId = isGlobalSuper && req.params.id ? req.params.id : actingUserId;
    const baseFilter = { "users.userId": targetUserId };
    if (req.query.search && String(req.query.search).trim()) {
      const escapedSearch = String(req.query.search)
        .trim()
        .slice(0, 100)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      baseFilter.chatName = {
        $regex: escapedSearch,
        $options: "i",
      };
    }

    const hasPagination =
      req.query.limit !== undefined || req.query.page !== undefined;
    const safeLimit = hasPagination
      ? Math.max(1, Math.min(100, Number(req.query.limit) || 20))
      : 0;
    const safePage = hasPagination ? Math.max(1, Number(req.query.page) || 1) : 1;

    let query = Chat.find(baseFilter)
      .sort({ updatedAt: -1, createdAt: -1 })
      .select([
        "chatName",
        "isGroupChat",
        "users",
        "groupAdmin",
        "profilePic",
        "latestMessage",
        "createdAt",
        "updatedAt",
        "_id",
      ]);

    if (hasPagination) {
      query = query.skip((safePage - 1) * safeLimit).limit(safeLimit + 1);
    }

    const rawChats = await query.lean();
    const hasMore = hasPagination ? rawChats.length > safeLimit : false;
    const slicedChats = hasPagination ? rawChats.slice(0, safeLimit) : rawChats;

    const chat = await hydrateDocsWithHrmsUsers(slicedChats, [
      "users.userId",
      "groupAdmin",
    ]);

    if (hasPagination) {
      return res.json({
        status: 200,
        chat,
        page: safePage,
        limit: safeLimit,
        hasMore,
      });
    }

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
  const { chatId } = req.body;
  const actingUserId = String(req.identity?.subjectId || "");
  const isGlobalSuper = req.identity?.globalRole === "super_admin";

  try {
    const rawUpdatedChat = await Chat.findById(chatId).lean();

    if (!rawUpdatedChat) {
      return res
        .status(404)
        .json({ success: false, message: "Chat not found" });
    }

    const isMember = (rawUpdatedChat.users || []).some(
      (u) => String(u?.userId) === actingUserId
    );
    const isAdmin = rawUpdatedChat.groupAdmin?.toString() === actingUserId;
    if (!isAdmin && !isMember && !isGlobalSuper) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const targetRemoveId =
      (isAdmin || isGlobalSuper) && req.body?.userId
        ? String(req.body.userId)
        : actingUserId;

    const deletedRecord = await DeletedChats.create({
      chatId: chatId,
      userId: targetRemoveId,
      reason: "User removed from group",
    });

    const updatedChat = await hydrateDocsWithHrmsUsers(rawUpdatedChat, [
      "users.userId",
      "groupAdmin",
    ]);

    const isAdminRemoved = updatedChat.groupAdmin?._id?.toString() === targetRemoveId;

    if (isAdminRemoved) {
      const sortedUsers = updatedChat.users
        .filter((user) => user.userId._id.toString() !== targetRemoveId)
        .sort((a, b) => a.userId.username.localeCompare(b.userId.username));
      if (sortedUsers.length > 0) {
        await Chat.findByIdAndUpdate(chatId, {
          $set: { groupAdmin: sortedUsers[0].userId._id },
        });
      }
    }

    await Chat.findByIdAndUpdate(
      chatId,
      {
        $pull: { users: { userId: targetRemoveId } },
      },
      { new: true }
    );

    const rawDeletedRecord = await DeletedChats.findById(deletedRecord._id)
      .populate("chatId")
      .lean();
    const populatedDeletedRecord = await hydrateDocsWithHrmsUsers(
      rawDeletedRecord,
      ["userId"]
    );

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
    const actingUserId = String(req.identity?.subjectId || "");
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const existingChat = await Chat.findById(req.params.id);
    if (!existingChat) {
      return res
        .status(404)
        .json({ success: false, message: "Chat not found" });
    }

    const isMember = (existingChat.users || []).some(
      (u) => String(u?.userId) === actingUserId && u?.status !== "left"
    );
    if (!isMember && !isGlobalSuper) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    if (chatName) existingChat.chatName = chatName;
    const chat = existingChat;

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
  const { chatId } = req.body;
  const actingUserId = String(req.identity?.subjectId || "");

  try {
    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res
        .status(404)
        .json({ success: false, message: "Chat not found" });
    }
    const userIndex = chat.users.findIndex(
      (user) => user.userId.toString() === actingUserId
    );

    if (userIndex === -1) {
      return res
        .status(403)
        .json({ success: false, message: "User is not part of the group" });
    }
    chat.users[userIndex].status = "left";
    chat.users[userIndex].leftAt = new Date();
    if (chat.groupAdmin?.toString() === actingUserId) {
      const activeUserIds = chat.users
        .filter((user) => user.status !== "left")
        .map((user) => user.userId);
      const userMap = await findHrmsUsersByIds(activeUserIds);
      const sortedUsers = Array.from(userMap.values()).sort((a, b) =>
        a.username.localeCompare(b.username)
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
    const { chatId, userIdToAdd } = req.body;
    const actingUserId = String(req.identity?.subjectId || "");
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const chat = await Chat.findById(chatId);
    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Group chat not found.",
      });
    }

    if (chat.groupAdmin?.toString() !== actingUserId && !isGlobalSuper) {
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


    const userToAdd = await findHrmsUserById(userIdToAdd);
    if (!userToAdd) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }
    if (!isGlobalSuper && req.identity?.orgId && userToAdd.orgId && userToAdd.orgId !== req.identity.orgId) {
      return res.status(403).json({
        success: false,
        message: "Cannot add user from another organization.",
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

const clearChatForUser = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    const conversationType = String(req.body?.conversationType || "")
      .trim()
      .toLowerCase();
    const conversationId = String(req.body?.conversationId || "").trim();

    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }
    if (
      !["dm", "group", "channel"].includes(conversationType) ||
      !conversationId
    ) {
      return res.status(400).json({
        status: false,
        msg: "Valid conversationType and conversationId are required",
      });
    }

    const orgId = req.identity?.orgId ? String(req.identity.orgId) : "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    let canonicalId = conversationId;

    if (conversationType === "group") {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({ status: false, msg: "Invalid group id" });
      }
      const chat = await Chat.findById(conversationId)
        .select("isGroupChat users groupAdmin")
        .lean();
      if (!chat || !chat.isGroupChat) {
        return res.status(404).json({ status: false, msg: "Group not found" });
      }
      const isMember = (chat.users || []).some(
        (u) => String(u?.userId || "") === userId
      );
      if (!isMember) {
        return res
          .status(403)
          .json({ status: false, msg: "Not a member of this group" });
      }
    } else if (conversationType === "channel") {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({ status: false, msg: "Invalid channel id" });
      }
      const channel = await Channel.findById(conversationId)
        .select("isChannel participants privacy status createdBy")
        .lean();
      if (!channel || !channel.isChannel) {
        return res.status(404).json({ status: false, msg: "Channel not found" });
      }
      const isParticipant = (channel.participants || []).some(
        (p) => String(p?.user?._id || p?.user || p?.userId || "") === userId
      );
      const isApprovedPublic =
        channel.privacy === "public" && channel.status === "approved";
      if (!isParticipant && !isApprovedPublic && !isGlobalSuper) {
        return res
          .status(403)
          .json({ status: false, msg: "Not a participant of this channel" });
      }
    } else {
      const orgUsers = await listAuthorizedChatUsers({
        excludeId: null,
        orgId,
        isGlobalSuper,
      });
      const peer = (orgUsers || []).find(
        (u) =>
          String(u?._id || "") === conversationId ||
          String(u?.username || "").trim().toLowerCase() ===
            conversationId.toLowerCase()
      );
      if (!peer?._id) {
        return res.status(403).json({
          status: false,
          msg: "Forbidden: Conversation not accessible in your organization",
        });
      }
      canonicalId = String(peer._id);
    }

    const clearedAt = new Date();
    await DeletedChats.findOneAndUpdate(
      { userId, conversationType, chatId: canonicalId },
      {
        $set: {
          clearedAt,
          deletedAt: clearedAt,
          reason: "User cleared chat",
        },
      },
      { upsert: true, new: true }
    );

    // Mark notifications for this conversation as read so unread badges reset cleanly
    await Notification.updateMany(
      {
        recipientId: userId,
        conversationId: canonicalId,
        isRead: false,
      },
      { $set: { isRead: true, readAt: clearedAt } }
    ).catch(() => {});

    const io = req.app?.get("io");
    if (io) {
      io.to(`user:${userId}`).emit("chat-cleared", {
        conversationType,
        conversationId: canonicalId,
        clearedAt,
      });
    }

    return res.status(200).json({
      status: true,
      conversationType,
      conversationId: canonicalId,
      clearedAt,
    });
  } catch (error) {
    console.error("clearChatForUser error:", error.message);
    return res
      .status(500)
      .json({ status: false, msg: "Failed to clear chat" });
  }
};

const MAX_PINNED_CONVERSATIONS = 5;
const ALWAYS_MUTE_DATE = new Date("9999-12-31T23:59:59.999Z");
const VALID_COLOR_IDS = new Set([
  "",
  "default",
  "emerald",
  "ocean",
  "indigo",
  "rose",
  "amber",
]);
const VALID_WALLPAPER_IDS = new Set([
  "",
  "none",
  "custom",
  "wallpaper_1",
  "wallpaper_2",
  "wallpaper_3",
  "wallpaper_4",
  "wallpaper_5",
]);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_WALLPAPER_BYTES = 5 * 1024 * 1024;

function detectWallpaperImageType(file) {
  const buf = file?.data;
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const mime = String(file?.mimetype || "").toLowerCase().trim();
  const ext = path.extname(String(file?.name || "")).toLowerCase();
  if (
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff &&
    (!mime || mime === "image/jpeg" || mime === "image/jpg") &&
    (!ext || ext === ".jpg" || ext === ".jpeg")
  ) {
    return { ext: ".jpg", mime: "image/jpeg" };
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    (!mime || mime === "image/png") &&
    (!ext || ext === ".png")
  ) {
    return { ext: ".png", mime: "image/png" };
  }
  if (
    buf.slice(0, 4).toString("ascii") === "RIFF" &&
    buf.slice(8, 12).toString("ascii") === "WEBP" &&
    (!mime || mime === "image/webp") &&
    (!ext || ext === ".webp")
  ) {
    return { ext: ".webp", mime: "image/webp" };
  }
  return null;
}

async function deleteWallpaperObject(key) {
  const cleanKey = String(key || "").trim();
  if (!cleanKey || !process.env.AWS_BUCKETNAME) return;
  await s3
    .deleteObject({ Bucket: process.env.AWS_BUCKETNAME, Key: cleanKey })
    .promise()
    .catch(() => {});
}

async function formatPreference(doc) {
  if (!doc) return null;
  const rawWallpaper = String(doc.theme?.wallpaperId || "");
  const customKey = String(doc.theme?.customWallpaper || "").trim();
  const customWallpaperUrl = customKey
    ? await signSpacesUrl(buildSpacesObjectUrl(customKey))
    : "";
  return {
    conversationType: doc.conversationType,
    conversationId: doc.conversationId,
    pinned: Boolean(doc.pinned),
    pinnedAt: doc.pinnedAt || null,
    mutedUntil: doc.mutedUntil || null,
    theme: {
      colorId: String(doc.theme?.colorId || ""),
      wallpaperId: VALID_WALLPAPER_IDS.has(rawWallpaper) ? rawWallpaper : "none",
      customWallpaper: customKey,
      customWallpaperUrl,
      customColor: String(doc.theme?.customColor || ""),
      dimStrength:
        typeof doc.theme?.dimStrength === "number" &&
        Number.isFinite(doc.theme.dimStrength)
          ? doc.theme.dimStrength
          : null,
    },
  };
}

const getConversationPreferences = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }
    const docs = await ConversationPreference.find({ userId })
      .sort({ pinned: -1, pinnedAt: -1, updatedAt: -1 })
      .lean();
    const formatted = await Promise.all(docs.map(formatPreference));
    return res.status(200).json({
      status: true,
      data: formatted,
    });
  } catch (error) {
    console.error("getConversationPreferences error:", error.message);
    return res.status(500).json({ status: false, msg: "Failed to load preferences" });
  }
};

const updateConversationPreference = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const conversationType = String(req.params?.type || "").trim().toLowerCase();
    const conversationId = String(req.params?.conversationId || "").trim();
    if (!["dm", "group", "channel"].includes(conversationType) || !conversationId) {
      return res.status(400).json({
        status: false,
        msg: "Valid conversationType (dm|group|channel) and conversationId are required",
      });
    }

    const existing = await ConversationPreference.findOne({
      userId,
      conversationType,
      conversationId,
    }).lean();

    const body = req.body || {};
    const update = {};

    if (body.pinned !== undefined) {
      const nextPinned = Boolean(body.pinned);
      if (nextPinned && !existing?.pinned) {
        const pinnedCount = await ConversationPreference.countDocuments({
          userId,
          pinned: true,
        });
        if (pinnedCount >= MAX_PINNED_CONVERSATIONS) {
          return res.status(400).json({
            status: false,
            msg: `You can pin up to ${MAX_PINNED_CONVERSATIONS} conversations.`,
          });
        }
      }
      update.pinned = nextPinned;
      update.pinnedAt = nextPinned ? existing?.pinnedAt || new Date() : null;
    }

    if (body.muteDuration !== undefined) {
      const dur = String(body.muteDuration || "").trim().toLowerCase();
      if (dur === "8h") {
        update.mutedUntil = new Date(Date.now() + 8 * 60 * 60 * 1000);
      } else if (dur === "1w") {
        update.mutedUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      } else if (dur === "always") {
        update.mutedUntil = ALWAYS_MUTE_DATE;
      } else if (dur === "off" || dur === "" || body.muteDuration === null) {
        update.mutedUntil = null;
      } else {
        return res.status(400).json({ status: false, msg: "Invalid muteDuration" });
      }
    } else if (body.mutedUntil !== undefined) {
      if (body.mutedUntil === null || body.mutedUntil === "") {
        update.mutedUntil = null;
      } else {
        const parsed = new Date(body.mutedUntil);
        if (Number.isNaN(parsed.getTime())) {
          return res.status(400).json({ status: false, msg: "Invalid mutedUntil" });
        }
        update.mutedUntil = parsed;
      }
    }

    if (body.theme !== undefined && body.theme && typeof body.theme === "object") {
      if (body.theme.colorId !== undefined) {
        const cid = String(body.theme.colorId || "").trim().slice(0, 48);
        if (!VALID_COLOR_IDS.has(cid)) {
          return res.status(400).json({ status: false, msg: "Invalid theme colorId" });
        }
        update["theme.colorId"] = cid;
      }
      if (body.theme.wallpaperId !== undefined) {
        const wid = String(body.theme.wallpaperId || "").trim().slice(0, 48);
        if (!VALID_WALLPAPER_IDS.has(wid)) {
          return res.status(400).json({ status: false, msg: "Invalid theme wallpaperId" });
        }
        update["theme.wallpaperId"] = wid;
      }
      if (body.theme.customColor !== undefined) {
        const hex = String(body.theme.customColor || "").trim();
        if (hex && !HEX_COLOR_RE.test(hex)) {
          return res.status(400).json({
            status: false,
            msg: "customColor must be a #RRGGBB hex color",
          });
        }
        update["theme.customColor"] = hex;
      }
      if (body.theme.customWallpaper === "" || body.theme.customWallpaper === null) {
        if (existing?.theme?.customWallpaper) {
          deleteWallpaperObject(existing.theme.customWallpaper);
        }
        update["theme.customWallpaper"] = "";
      }
      if (body.theme.dimStrength !== undefined) {
        if (body.theme.dimStrength === null || body.theme.dimStrength === "") {
          update["theme.dimStrength"] = null;
        } else {
          const num = Number(body.theme.dimStrength);
          if (!Number.isFinite(num) || num < 0 || num > 90) {
            return res.status(400).json({
              status: false,
              msg: "dimStrength must be between 0 and 90",
            });
          }
          update["theme.dimStrength"] = Math.round(num);
        }
      }
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ status: false, msg: "No valid fields provided" });
    }

    const updated = await ConversationPreference.findOneAndUpdate(
      { userId, conversationType, conversationId },
      { $set: update },
      { upsert: true, new: true }
    ).lean();

    const payload = await formatPreference(updated);
    const io = req.app?.get("io");
    if (io) {
      io.to(`user:${userId}`).emit("conversation:prefs-updated", payload);
    }

    return res.status(200).json({ status: true, data: payload });
  } catch (error) {
    console.error("updateConversationPreference error:", error.message);
    return res.status(500).json({ status: false, msg: "Failed to update preference" });
  }
};

const uploadConversationWallpaper = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }
    const conversationType = String(req.params?.type || "").trim().toLowerCase();
    const conversationId = String(req.params?.conversationId || "").trim();
    if (!["dm", "group", "channel"].includes(conversationType) || !conversationId) {
      return res.status(400).json({
        status: false,
        msg: "Valid conversationType and conversationId are required",
      });
    }

    const file =
      req.files?.wallpaper || req.files?.file || req.files?.files || null;
    if (!file || Array.isArray(file)) {
      return res.status(400).json({ status: false, msg: "Wallpaper image file is required" });
    }
    const size = Number(file.size || file.data?.length || 0);
    if (size <= 0 || size > MAX_WALLPAPER_BYTES) {
      return res.status(400).json({
        status: false,
        msg: "Wallpaper must be 5 MB or smaller",
      });
    }
    const detected = detectWallpaperImageType(file);
    if (!detected) {
      return res.status(400).json({
        status: false,
        msg: "Only JPG, PNG, and WEBP images are allowed",
      });
    }

    const existing = await ConversationPreference.findOne({
      userId,
      conversationType,
      conversationId,
    }).lean();

    const rand = crypto.randomBytes(6).toString("hex");
    const key = `uploads/wallpapers/${userId}/${Date.now()}-${rand}${detected.ext}`;
    await uploadPrivateObject({
      buffer: file.data,
      key,
      contentType: detected.mime,
      originalName: `wallpaper${detected.ext}`,
    });

    const updated = await ConversationPreference.findOneAndUpdate(
      { userId, conversationType, conversationId },
      {
        $set: {
          "theme.customWallpaper": key,
          "theme.wallpaperId": "custom",
        },
      },
      { upsert: true, new: true }
    ).lean();

    if (existing?.theme?.customWallpaper && existing.theme.customWallpaper !== key) {
      deleteWallpaperObject(existing.theme.customWallpaper);
    }

    const payload = await formatPreference(updated);
    const io = req.app?.get("io");
    if (io) {
      io.to(`user:${userId}`).emit("conversation:prefs-updated", payload);
    }
    return res.status(200).json({ status: true, data: payload });
  } catch (error) {
    console.error("uploadConversationWallpaper error:", error.message);
    return res.status(500).json({ status: false, msg: "Failed to upload wallpaper" });
  }
};

const removeConversationWallpaper = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }
    const conversationType = String(req.params?.type || "").trim().toLowerCase();
    const conversationId = String(req.params?.conversationId || "").trim();
    if (!["dm", "group", "channel"].includes(conversationType) || !conversationId) {
      return res.status(400).json({
        status: false,
        msg: "Valid conversationType and conversationId are required",
      });
    }

    const existing = await ConversationPreference.findOne({
      userId,
      conversationType,
      conversationId,
    }).lean();

    if (existing?.theme?.customWallpaper) {
      await deleteWallpaperObject(existing.theme.customWallpaper);
    }

    const nextWallpaperId =
      existing?.theme?.wallpaperId === "custom"
        ? "none"
        : existing?.theme?.wallpaperId || "none";

    const updated = await ConversationPreference.findOneAndUpdate(
      { userId, conversationType, conversationId },
      {
        $set: {
          "theme.customWallpaper": "",
          "theme.wallpaperId": nextWallpaperId,
        },
      },
      { upsert: true, new: true }
    ).lean();

    const payload = await formatPreference(updated);
    const io = req.app?.get("io");
    if (io) {
      io.to(`user:${userId}`).emit("conversation:prefs-updated", payload);
    }
    return res.status(200).json({ status: true, data: payload });
  } catch (error) {
    console.error("removeConversationWallpaper error:", error.message);
    return res.status(500).json({ status: false, msg: "Failed to remove wallpaper" });
  }
};

module.exports = {
  createGroup,
  removeParticipant,
  getAllChats,
  removeGroup,
  rename,
  exitGroup,
  addMemberToGroup,
  clearChatForUser,
  getConversationPreferences,
  updateConversationPreference,
  uploadConversationWallpaper,
  removeConversationWallpaper,
};
