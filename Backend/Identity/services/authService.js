const bcrypt = require("bcryptjs");
const {
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
  getHrmsRoleModel,
} = require("../models/HrmsModels");
const { getApplicationModel } = require("../models/Application");
const { getUserApplicationAccessModel } = require("../models/UserApplicationAccess");
const { signCentralToken, isSubjectActive } = require("./tokenService");
const { writeAuditLog } = require("./auditService");
const { resolveChatRolePolicy } = require("./chatRolePolicy");

function sanitizeSubject(subject, subjectType) {
  return {
    _id: subject._id,
    subjectType,
    emp_id: subject.emp_id,
    name:
      subject.name ||
      `${subject.first_name || ""} ${subject.last_name || ""}`.trim() ||
      subject.email,
    first_name: subject.first_name,
    last_name: subject.last_name,
    email: String(subject.email).toLowerCase(),
    avatar: subject.avatar || "",
    org_id: subject.org_id || null,
    dept_id: subject.dept_id || null,
    role_id: subject.role_id || null,
    status: subjectType === "SuperAdmin" ? subject.status || "Active" : subject.status,
    globalRole:
      subjectType === "SuperAdmin" && subject.role === "superadmin"
        ? "super_admin"
        : "user",
  };
}

async function findHrmsSubjectByEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return null;

  const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const emailRegex = new RegExp(`^${escapeRegex(normalized)}$`, "i");

  const SuperAdmin = getHrmsSuperAdminModel();
  const sa = await SuperAdmin.findOne({
    $or: [{ email: emailRegex }, { emp_id: emailRegex }],
  }).select("+password");
  if (sa) return { subject: sa, subjectType: "SuperAdmin" };

  const Employee = getHrmsEmployeeModel();
  const emp = await Employee.findOne({
    $or: [{ email: emailRegex }, { emp_id: emailRegex }],
  }).select("+password");
  if (emp) return { subject: emp, subjectType: "Employee" };

  return null;
}

async function resolveAppAuthorization(subject, subjectType, appCode) {
  const normalizedApp = String(appCode || "HRMS").toUpperCase();
  const isGlobalSuper =
    subjectType === "SuperAdmin" && subject.role === "superadmin";

  const Application = getApplicationModel();
  const appDoc = await Application.findOne({ appCode: normalizedApp });
  if (appDoc && appDoc.status !== "active") {
    const err = new Error(`Application ${normalizedApp} is currently disabled`);
    err.statusCode = 403;
    throw err;
  }

  const UserApplicationAccess = getUserApplicationAccessModel();
  const access = await UserApplicationAccess.findOne({
    subjectId: subject._id,
    appCode: normalizedApp,
  });

  if (access && access.status === "revoked" && !isGlobalSuper) {
    const err = new Error(`Access to ${normalizedApp} is revoked`);
    err.statusCode = 403;
    throw err;
  }

  if (isGlobalSuper) {
    return {
      appCode: normalizedApp,
      roleCode: normalizedApp === "HRMS" ? "superadmin" : "super_admin",
      permissions: ["*"],
    };
  }

  if (normalizedApp === "HRMS") {
    if (subjectType === "SuperAdmin") {
      return {
        appCode: "HRMS",
        roleCode: subject.role || "admin",
        permissions: ["*"],
      };
    }
    const Role = getHrmsRoleModel();
    const roleDoc = subject.role_id ? await Role.findById(subject.role_id) : null;
    if (!roleDoc) {
      const err = new Error("Employee role not found");
      err.statusCode = 403;
      throw err;
    }
    const blocked = new Set(subject.blocked_permissions || []);
    const permissions = [
      ...new Set([
        ...(roleDoc.permissions || []),
        ...(subject.additional_permissions || []),
      ].filter((p) => !blocked.has(p))),
    ];
    return {
      appCode: "HRMS",
      roleCode: roleDoc.role_name,
      permissions,
    };
  }

  // Non-HRMS applications (e.g. CHAT, CRM): explicit UserApplicationAccess required!
  // Being an HRMS Admin does NOT grant Chat Admin or Chat access automatically.
  if (normalizedApp === "CHAT") {
    let roleDoc = null;
    if (subjectType === "Employee") {
      const Role = getHrmsRoleModel();
      roleDoc = subject.role_id ? await Role.findById(subject.role_id) : null;
    }
    return resolveChatRolePolicy({ subject, subjectType, roleDoc, access });
  }

  if (!access || access.status !== "active") {
    const err = new Error(`You do not have active access to ${normalizedApp}`);
    err.statusCode = 403;
    throw err;
  }

  const blocked = new Set(access.blockedPermissions || []);
  const permissions = (access.permissions || []).filter((p) => !blocked.has(p));

  return {
    appCode: normalizedApp,
    roleCode: access.roleCode,
    permissions,
  };
}

async function login({ email, password, appCode = "HRMS", ip = "" }) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail || !password) {
    const err = new Error("Email and password are required");
    err.statusCode = 400;
    throw err;
  }

  const found = await findHrmsSubjectByEmail(normalizedEmail);
  if (!found) {
    await writeAuditLog({
      action: "LOGIN_FAILED",
      appCode,
      metadata: { email: normalizedEmail, reason: "user_not_found" },
      ip,
    });
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }

  const { subject, subjectType } = found;
  const isPasswordValid = await bcrypt.compare(password, subject.password);
  if (!isPasswordValid) {
    await writeAuditLog({
      targetUserId: subject._id,
      action: "LOGIN_FAILED",
      appCode,
      metadata: { reason: "invalid_password" },
      ip,
    });
    const err = new Error("Invalid credentials");
    err.statusCode = 401;
    throw err;
  }

  if (!isSubjectActive(subject, subjectType)) {
    if (
      subjectType === "Employee" &&
      subject.status === "On Notice Period" &&
      subject.resignation_date &&
      new Date() >= new Date(subject.resignation_date)
    ) {
      subject.status = "Inactive";
      await subject.save();
    }
    await writeAuditLog({
      targetUserId: subject._id,
      action: "LOGIN_BLOCKED_INACTIVE",
      appCode,
      ip,
    });
    const err = new Error("User is inactive");
    err.statusCode = 403;
    throw err;
  }

  const authz = await resolveAppAuthorization(subject, subjectType, appCode);
  const globalRole =
    subjectType === "SuperAdmin" && subject.role === "superadmin"
      ? "super_admin"
      : "user";

  const token = signCentralToken({
    subject,
    subjectType,
    globalRole,
    appCode: authz.appCode,
    roleCode: authz.roleCode,
    permissions: authz.permissions,
  });

  await writeAuditLog({
    actorId: subject._id,
    targetUserId: subject._id,
    action: "LOGIN_SUCCESS",
    appCode: authz.appCode,
    metadata: { subjectType, role: authz.roleCode },
    ip,
  });

  return {
    token,
    user: sanitizeSubject(subject, subjectType),
    subjectType,
    appCode: authz.appCode,
    role: authz.roleCode,
    permissions: authz.permissions,
  };
}

async function logout({ subjectId, subjectType, appCode = "HRMS", ip = "" }) {
  if (!subjectId) return;
  const Model =
    subjectType === "SuperAdmin"
      ? getHrmsSuperAdminModel()
      : getHrmsEmployeeModel();
  await Model.findByIdAndUpdate(subjectId, { $inc: { tokenVersion: 1 } });
  await writeAuditLog({
    actorId: subjectId,
    targetUserId: subjectId,
    action: "LOGOUT_REVOKED_TOKENS",
    appCode,
    ip,
  });
}

async function changePassword({
  subjectId,
  subjectType,
  currentPassword,
  newPassword,
  actorId,
  isAdminOverride = false,
  ip = "",
}) {
  if (!newPassword || newPassword.length < 8) {
    const err = new Error("New password must be at least 8 characters long");
    err.statusCode = 400;
    throw err;
  }

  const Model =
    subjectType === "SuperAdmin"
      ? getHrmsSuperAdminModel()
      : getHrmsEmployeeModel();
  const subject = await Model.findById(subjectId).select("+password");
  if (!subject) {
    const err = new Error("HRMS user not found");
    err.statusCode = 404;
    throw err;
  }

  if (!isAdminOverride) {
    if (!currentPassword) {
      const err = new Error("Current password is required");
      err.statusCode = 400;
      throw err;
    }
    const valid = await bcrypt.compare(currentPassword, subject.password);
    if (!valid) {
      const err = new Error("Current password is incorrect");
      err.statusCode = 401;
      throw err;
    }
  }

  subject.password = await bcrypt.hash(newPassword, 10);
  if (subject.previewPassword !== undefined) {
    subject.previewPassword = "[UPDATED_CENTRALLY]";
  }
  subject.tokenVersion = (subject.tokenVersion || 0) + 1;
  await subject.save();

  await writeAuditLog({
    actorId: actorId || subject._id,
    targetUserId: subject._id,
    action: "PASSWORD_CHANGED",
    appCode: "HRMS",
    metadata: { subjectType, isAdminOverride },
    ip,
  });

  return { success: true };
}

module.exports = {
  login,
  logout,
  changePassword,
  findHrmsSubjectByEmail,
  resolveAppAuthorization,
  sanitizeSubject,
};
