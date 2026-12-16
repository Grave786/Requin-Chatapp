const mongoose = require("mongoose");
const AWS = require("aws-sdk");
const { getChatDB } = require("../config/db");
const {
  authService,
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
} = require("../../../Requin-Office-Identity");
const {
  findHrmsUserById,
  listAuthorizedChatUsers,
  toNormalizedChatUser,
  invalidateHrmsUserCache,
} = require("../utils/hrmsIdentityResolver");
require("dotenv").config();

const UserStatusSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    presence: {
      type: String,
      enum: ["online", "away", "busy", "meeting", "leave", "offline"],
      default: "online",
    },
    customStatus: {
      emoji: { type: String, default: "💬" },
      text: { type: String, default: "" },
      clearAfter: { type: String, default: "never" },
      clearAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

const chatDB = getChatDB();
const UserStatus =
  chatDB.models.UserStatus || chatDB.model("UserStatus", UserStatusSchema);

function normalizeUserStatusDoc(doc) {
  if (!doc) {
    return {
      presence: "online",
      customStatus: { emoji: "💬", text: "", clearAfter: "never", clearAt: null },
    };
  }
  const cs = doc.customStatus || {};
  const clearAtMs = cs.clearAt ? new Date(cs.clearAt).getTime() : null;
  const expired = Boolean(clearAtMs && Number.isFinite(clearAtMs) && Date.now() >= clearAtMs);
  return {
    presence: doc.presence || "online",
    customStatus: expired
      ? { emoji: "💬", text: "", clearAfter: "never", clearAt: null }
      : {
          emoji: cs.emoji || "💬",
          text: cs.text || "",
          clearAfter: cs.clearAfter || "never",
          clearAt: cs.clearAt || null,
        },
  };
}

async function attachStatusesToUsers(users) {
  if (!Array.isArray(users) || users.length === 0) return users;
  const ids = users.map((u) => String(u?._id || "")).filter(Boolean);
  if (ids.length === 0) return users;
  const docs = await UserStatus.find({ userId: { $in: ids } }).lean();
  const statusMap = new Map(docs.map((d) => [String(d.userId), normalizeUserStatusDoc(d)]));
  return users.map((u) => {
    const st = statusMap.get(String(u._id)) || normalizeUserStatusDoc(null);
    return {
      ...u,
      presence: st.presence,
      customStatus: st.customStatus,
    };
  });
}

const s3 = new AWS.S3({
  endpoint: "https://nyc3.digitaloceanspaces.com",
  region: "us-east-1",
  accessKeyId: process.env.AWS_ACCESSKEYID,
  secretAccessKey: process.env.AWS_SECRETACCESSKEY,
});

// Registration & credentials are owned centrally by HRMS
const register = async (req, res) => {
  return res.status(403).json({
    status: 403,
    message:
      "User registration and passwords are managed centrally in HRMS. Create the employee in HRMS and assign CHAT access.",
  });
};

const login = async (req, res) => {
  try {
    const { username, email, identifier, password } = req.body;
    const loginCredential = String(email || identifier || username || "").trim();

    const authResult = await authService.login({
      email: loginCredential,
      password,
      appCode: "CHAT",
      ip: req.ip,
    });

    const chatRole =
      authResult.role === "admin" ||
      authResult.role === "super_admin" ||
      authResult.user.globalRole === "super_admin"
        ? "admin"
        : "user";

    const normalizedUser = toNormalizedChatUser(
      authResult.user,
      authResult.subjectType,
      { status: "active", roleCode: chatRole }
    );

    return res.status(200).json({
      status: 200,
      msg: "successfully login",
      token: authResult.token,
      hrmsIdentityId: authResult.user._id,
      appRole: authResult.role,
      data: normalizedUser,
    });
  } catch (error) {
    const status = error.statusCode || 400;
    return res.status(status).json({
      status,
      msg: error.message || "Email or Password is incorrect",
    });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const hasPagination =
      req.query.limit !== undefined || req.query.page !== undefined;
    const result = await listAuthorizedChatUsers({
      excludeId: req.params.id,
      search: req.query.search || "",
      orgId: req.identity?.orgId || "",
      isGlobalSuper: req.identity?.globalRole === "super_admin",
      page: hasPagination ? req.query.page || 1 : null,
      limit: hasPagination ? req.query.limit || 20 : null,
    });

    if (hasPagination) {
      const enrichedUsers = await attachStatusesToUsers(result.users);
      return res.json({
        status: 200,
        users: enrichedUsers,
        total: result.total,
        page: result.page,
        limit: result.limit,
        hasMore: result.hasMore,
      });
    }

    const enrichedUsers = await attachStatusesToUsers(result);
    return res.json({
      status: 200,
      users: enrichedUsers,
    });
  } catch (error) {
    return res.status(400).json({
      status: 400,
      msg: error.message,
    });
  }
};

const logOut = async (req, res) => {
  try {
    if (!req.params.id) return res.json({ msg: "User id is required " });
    if (req.identity?.subjectId) {
      await authService.logout({
        subjectId: req.identity.subjectId,
        subjectType: req.identity.subjectType,
        appCode: "CHAT",
        ip: req.ip,
      });
      const io = req.app?.get("io");
      if (io) {
        io.in(`user:${String(req.identity.subjectId)}`).disconnectSockets(true);
      }
    }
    return res.status(200).send();
  } catch (error) {
    return res.json({
      status: 400,
      msg: error.message,
    });
  }
};

const updateUserDetails = async (req, res) => {
  try {
    const targetId = req.params.id;
    const isSelf = req.identity?.subjectId === String(targetId);
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    if (!isSelf && !isGlobalSuper) {
      return res.status(403).json({ status: 403, message: "Forbidden" });
    }

    const profilePictures = req.files?.profilePicture;
    let profilePicture;
    if (Array.isArray(profilePictures) && profilePictures.length > 0) {
      profilePicture = profilePictures[0];
    } else if (profilePictures && profilePictures.data) {
      profilePicture = profilePictures;
    }

    const { firstName, lastName, personalMobile, designation, removeProfilePicture } = req.body;
    const updates = {};
    if (firstName !== undefined) updates.first_name = firstName;
    if (lastName !== undefined) updates.last_name = lastName;
    if (personalMobile !== undefined) updates.phone = personalMobile;
    if (designation !== undefined) updates.designation = designation;

    if (removeProfilePicture === true || removeProfilePicture === "true") {
      updates.avatar = "";
    } else if (profilePicture) {
      const allowedMimes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
      const allowedExts = /\.(jpe?g|png|webp)$/i;
      const maxSizeBytes = 5 * 1024 * 1024;
      const mime = String(profilePicture.mimetype || "").toLowerCase();
      const origName = String(profilePicture.name || "avatar.png");

      if (!allowedMimes.includes(mime) || !allowedExts.test(origName)) {
        return res.status(400).json({
          status: 400,
          message: "Invalid image format. Only JPG, JPEG, PNG, and WebP are allowed.",
        });
      }
      if (profilePicture.size > maxSizeBytes) {
        return res.status(400).json({
          status: 400,
          message: "Image size must be 5 MB or less.",
        });
      }

      const safeName = origName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const uniqueKey = `${targetId}_${Date.now()}_${safeName}`;
      const awsuploads = await ReuploadFileOnly(
        profilePicture.data,
        uniqueKey,
        "",
        mime
      );
      if (awsuploads.statusCode !== 200) {
        return res.status(500).json({
          status: 500,
          message: "Failed to upload profile image.",
        });
      }
      updates.avatar = awsuploads.data;
    }

    const SuperAdmin = getHrmsSuperAdminModel();
    const Employee = getHrmsEmployeeModel();

    let updated = await Employee.findByIdAndUpdate(
      targetId,
      { $set: updates },
      { new: true }
    ).lean();
    let subjectType = "Employee";

    if (!updated) {
      updated = await SuperAdmin.findByIdAndUpdate(
        targetId,
        { $set: updates },
        { new: true }
      ).lean();
      subjectType = "SuperAdmin";
    }

    if (!updated) {
      return res.status(404).json({ status: 404, message: "User not found" });
    }

    invalidateHrmsUserCache(updated._id);
    const normalized = await findHrmsUserById(updated._id);
    return res.json({
      status: 200,
      message: "User Profile Updated",
      user: normalized || toNormalizedChatUser(updated, subjectType),
    });
  } catch (error) {
    return res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};

const ReuploadFileOnly = (fileContent, fileName, ContentEncoding, ContentType) => {
  var params = {
    Bucket: process.env.AWS_BUCKETNAME,
    Key: `userProfileImage/${fileName}`,
    Body: fileContent,
    ACL: "public-read",
  };

  if (ContentEncoding) {
    params.ContentEncoding = ContentEncoding;
  }
  if (ContentType) {
    params.ContentType = ContentType;
  }

  return new Promise((resolve) => {
    s3.upload(params, function (err, data) {
      if (err) {
        resolve({ statusCode: 500, error: err });
        return;
      }
      resolve({ statusCode: 200, data: data.Location });
    });
  });
};

const fetchingCurrentUserDetails = async (req, res) => {
  try {
    const user = await findHrmsUserById(req.params.id);
    if (!user) {
      return res.status(404).json({ status: 404, message: "User not found" });
    }
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    if (!isGlobalSuper && req.identity?.orgId && user.orgId && user.orgId !== req.identity.orgId) {
      return res.status(403).json({ status: 403, message: "Forbidden: Cross-organization access denied" });
    }
    const [enriched] = await attachStatusesToUsers([user]);
    return res.json({
      status: 200,
      message: "fetched successfully",
      user: enriched,
    });
  } catch (error) {
    return res.json({
      status: 400,
      message: error.message,
    });
  }
};

const allUsers = async (req, res) => {
  try {
    const users = await listAuthorizedChatUsers({
      excludeId: req.user?.id,
      search: req.query.search,
      orgId: req.identity?.orgId || "",
      isGlobalSuper: req.identity?.globalRole === "super_admin",
    });
    const enriched = await attachStatusesToUsers(users);
    res.status(200).json(enriched);
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

const updateUserStatus = async (req, res) => {
  try {
    const targetId = String(req.params.userId || req.identity?.subjectId || "");
    const isSelf = String(req.identity?.subjectId || "") === targetId;
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    if (!targetId || (!isSelf && !isGlobalSuper)) {
      return res.status(403).json({ status: false, msg: "Forbidden" });
    }

    const allowedPresence = ["online", "away", "busy", "meeting", "leave", "offline"];
    const rawPresence = String(req.body?.presence || "online").toLowerCase();
    const presence = allowedPresence.includes(rawPresence) ? rawPresence : "online";

    const rawCs = req.body?.customStatus || {};
    const clearAfter = String(rawCs.clearAfter || "never");
    const clearAtVal = rawCs.clearAt ? new Date(rawCs.clearAt) : null;
    const customStatus = {
      emoji: String(rawCs.emoji || "💬").slice(0, 16),
      text: String(rawCs.text || "").trim().slice(0, 80),
      clearAfter,
      clearAt: clearAtVal && !isNaN(clearAtVal.getTime()) ? clearAtVal : null,
    };

    const updated = await UserStatus.findOneAndUpdate(
      { userId: targetId },
      { $set: { userId: targetId, presence, customStatus } },
      { upsert: true, new: true }
    ).lean();

    const normalized = normalizeUserStatusDoc(updated);
    const io = req.app?.get("io");
    const orgId = req.identity?.orgId || "";
    const payload = {
      userId: targetId,
      presence: normalized.presence,
      customStatus: normalized.customStatus,
    };
    if (io) {
      if (orgId) {
        io.to(`org:${orgId}`).emit("user-status-updated", payload);
      } else {
        io.emit("user-status-updated", payload);
      }
    }

    return res.status(200).json({ status: true, ...payload });
  } catch (error) {
    console.error("updateUserStatus error:", error.message);
    return res.status(500).json({ status: false, msg: "Failed to update status" });
  }
};

module.exports = {
  register,
  login,
  getAllUsers,
  logOut,
  updateUserDetails,
  fetchingCurrentUserDetails,
  allUsers,
  updateUserStatus,
};
