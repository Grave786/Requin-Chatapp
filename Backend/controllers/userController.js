const mongoose = require("mongoose");
const AWS = require("aws-sdk");
const { getChatDB, getHrmsDB } = require("../config/db");
const {
  authService,
  adminService,
  chatRolePolicy,
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
  getHrmsRoleModel,
  getUserApplicationAccessModel,
} = require("../Identity");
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
    const isSelf = String(req.identity?.subjectId || "") === String(req.params.id || "");
    const userPayload = isSelf
      ? {
          ...enriched,
          permissions: Array.isArray(req.identity?.permissions)
            ? req.identity.permissions
            : [],
          appRole: req.identity?.role || enriched.role,
          globalRole: req.identity?.globalRole || "",
        }
      : enriched;
    return res.json({
      status: 200,
      message: "fetched successfully",
      user: userPayload,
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

const getAdminUsers = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(50, parseInt(req.query.limit, 10) || 20));
    const search = String(req.query.search || "").trim().toLowerCase();
    const roleFilter = String(req.query.role || "").trim().toLowerCase();
    const statusFilter = String(req.query.status || "").trim().toLowerCase();

    const orgId = req.identity?.orgId ? String(req.identity.orgId) : "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const Employee = getHrmsEmployeeModel();
    const SuperAdmin = getHrmsSuperAdminModel();
    const Role = getHrmsRoleModel();
    const UserApplicationAccess = getUserApplicationAccessModel();
    const hrmsDB = getHrmsDB();

    const empFilter = !isGlobalSuper && orgId ? { org_id: orgId } : {};
    const allowlist = {
      _id: 1,
      first_name: 1,
      last_name: 1,
      name: 1,
      email: 1,
      avatar: 1,
      designation: 1,
      role_id: 1,
      dept_id: 1,
      emp_id: 1,
      org_id: 1,
      status: 1,
      role: 1,
    };

    const [employees, superAdmins, accesses, depts, roles] = await Promise.all([
      Employee.find(empFilter, allowlist).lean(),
      isGlobalSuper ? SuperAdmin.find({}, allowlist).lean() : Promise.resolve([]),
      UserApplicationAccess.find(
        { appCode: "CHAT" },
        { subjectId: 1, status: 1, roleCode: 1, permissions: 1, blockedPermissions: 1 }
      ).lean(),
      hrmsDB
        .collection("departments")
        .find({}, { projection: { _id: 1, dept_name: 1 } })
        .toArray(),
      Role.find({}, { _id: 1, role_name: 1 }).lean(),
    ]);

    const deptMap = new Map(
      (depts || []).filter((d) => d?._id && d?.dept_name).map((d) => [String(d._id), String(d.dept_name)])
    );
    const roleMap = new Map(
      (roles || []).filter((r) => r?._id && r?.role_name).map((r) => [String(r._id), String(r.role_name)])
    );
    const accessMap = new Map(
      (accesses || []).map((a) => [String(a.subjectId), a])
    );

    const mapRecord = (doc, subjectType) => {
      const idStr = String(doc._id);
      const access = accessMap.get(idStr);
      const fullName = `${doc.first_name || ""} ${doc.last_name || ""}`.trim();
      const username =
        doc.name || fullName || (doc.email ? String(doc.email).split("@")[0] : "Unknown User");
      const hrmsRole =
        subjectType === "SuperAdmin"
          ? "Super Admin"
          : (doc.role_id ? roleMap.get(String(doc.role_id)) : "") ||
            doc.designation ||
            "Employee";
      const department = doc.dept_id ? deptMap.get(String(doc.dept_id)) || "" : "";
      const status = String(doc.status || "Active");
      const chatAccess =
        subjectType === "SuperAdmin"
          ? "active"
          : access?.status || "none";
      const chatRole =
        subjectType === "SuperAdmin"
          ? "super_admin"
          : access?.roleCode || "none";
      const diagnosticsEnabled =
        subjectType === "SuperAdmin"
          ? true
          : Boolean(
              access?.status === "active" &&
                Array.isArray(access?.permissions) &&
                access.permissions.includes("diagnostics:view") &&
                !(access.blockedPermissions || []).includes("diagnostics:view")
            );

      return {
        _id: doc._id,
        username,
        email: doc.email ? String(doc.email).toLowerCase() : "",
        employeeId: doc.emp_id || "",
        profilePicture: doc.avatar || "",
        hrmsRole,
        department,
        status,
        chatAccess,
        chatRole,
        diagnosticsEnabled,
        orgId: doc.org_id ? String(doc.org_id) : "",
      };
    };

    const allMapped = [
      ...(superAdmins || []).map((sa) => mapRecord(sa, "SuperAdmin")),
      ...(employees || []).map((emp) => mapRecord(emp, "Employee")),
    ];

    const availableRoles = [...new Set(allMapped.map((u) => u.hrmsRole).filter(Boolean))].sort();
    const availableStatuses = [...new Set(allMapped.map((u) => u.status).filter(Boolean))].sort();

    const filtered = allMapped
      .filter((u) => {
        if (roleFilter && roleFilter !== "all" && u.hrmsRole.toLowerCase() !== roleFilter) {
          return false;
        }
        if (statusFilter && statusFilter !== "all" && u.status.toLowerCase() !== statusFilter) {
          return false;
        }
        if (search) {
          const hay = `${u.username} ${u.email} ${u.employeeId} ${u.department} ${u.hrmsRole}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => a.username.localeCompare(b.username));

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const users = filtered.slice(start, start + limit);

    return res.status(200).json({
      status: 200,
      users,
      total,
      page: safePage,
      limit,
      totalPages,
      hasMore: safePage < totalPages,
      filters: {
        roles: availableRoles,
        statuses: availableStatuses,
      },
    });
  } catch (error) {
    return res.status(500).json({
      status: 500,
      message: error.message || "Failed to load HRMS users",
    });
  }
};

const updateUserDiagnosticsPermission = async (req, res) => {
  try {
    const targetId = String(req.params?.userId || "").trim();
    if (!targetId || !mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({ status: false, msg: "Valid userId is required" });
    }
    const enabled = Boolean(req.body?.enabled);

    const orgId = req.identity?.orgId ? String(req.identity.orgId) : "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const Employee = getHrmsEmployeeModel();
    const Role = getHrmsRoleModel();
    const UserApplicationAccess = getUserApplicationAccessModel();

    const emp = await Employee.findById(targetId).lean();
    if (!emp) {
      return res.status(404).json({ status: false, msg: "User not found" });
    }
    if (!isGlobalSuper && orgId && emp.org_id && String(emp.org_id) !== orgId) {
      return res.status(403).json({ status: false, msg: "Forbidden" });
    }

    const [access, roleDoc] = await Promise.all([
      UserApplicationAccess.findOne({ subjectId: targetId, appCode: "CHAT" }).lean(),
      emp.role_id ? Role.findById(emp.role_id).lean() : Promise.resolve(null),
    ]);

    if (!access || access.status !== "active") {
      return res.status(400).json({
        status: false,
        msg: "User does not have active CHAT access",
      });
    }

    const resolved = chatRolePolicy.resolveChatRolePolicy({
      subject: emp,
      subjectType: "Employee",
      roleDoc,
      access,
    });

    const nextPerms = new Set(resolved.permissions || []);
    let nextBlocked = Array.isArray(access.blockedPermissions)
      ? [...access.blockedPermissions]
      : [];

    if (enabled) {
      nextPerms.add("diagnostics:view");
      nextBlocked = nextBlocked.filter((p) => p !== "diagnostics:view");
    } else {
      nextPerms.delete("diagnostics:view");
    }

    await adminService.assignAppAccess({
      targetSubjectId: targetId,
      targetSubjectType: access.subjectType || "Employee",
      appCode: "CHAT",
      roleCode: access.roleCode || resolved.roleCode || "user",
      status: access.status,
      permissions: Array.from(nextPerms),
      blockedPermissions: nextBlocked,
      actorId: req.identity?.subjectId || null,
      ip: req.ip,
    });

    return res.status(200).json({
      status: true,
      userId: targetId,
      diagnosticsEnabled: enabled,
    });
  } catch (error) {
    console.error("updateUserDiagnosticsPermission error:", error.message);
    return res.status(500).json({
      status: false,
      msg: error.message || "Failed to update diagnostics permission",
    });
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
  getAdminUsers,
  updateUserDiagnosticsPermission,
};
