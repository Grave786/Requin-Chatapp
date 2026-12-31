const INTERN_CHAT_PERMISSIONS = [
  "chat:read",
  "chat:send",
  "chat:channel:read",
  "chat:note",
  "chat:file",
];

const STAFF_CHAT_PERMISSIONS = [
  "chat:read",
  "chat:send",
  "chat:group",
  "chat:channel",
  "chat:channel:read",
  "chat:channel:create",
  "chat:note",
  "chat:file",
];

const LEADERSHIP_CHAT_PERMISSIONS = [
  "chat:read",
  "chat:send",
  "chat:group",
  "chat:group:create",
  "chat:group:manage",
  "chat:channel",
  "chat:channel:read",
  "chat:channel:create",
  "chat:note",
  "chat:file",
  "chat:users:view",
];

const CHAT_ADMIN_PERMISSIONS = [
  "chat:read",
  "chat:send",
  "chat:group",
  "chat:group:create",
  "chat:group:manage",
  "chat:channel",
  "chat:channel:read",
  "chat:channel:create",
  "chat:channel:approve",
  "chat:note",
  "chat:file",
  "chat:users:view",
  "chat:history:view",
];

// Backward-compatible alias
const STANDARD_EMPLOYEE_CHAT_PERMISSIONS = STAFF_CHAT_PERMISSIONS;

/**
 * Classifies an HRMS Role document dynamically into a Chat capability tier
 * using its live HRMS permissions and role metadata without copying unrelated
 * HRMS permissions (e.g. payroll/leave) into Chat.
 */
function classifyHrmsEmployeeTier(roleDoc) {
  const roleName = String(roleDoc?.role_name || "").trim().toLowerCase();
  const hrmsPerms = new Set(roleDoc?.permissions || []);

  // Intern / Trainee roles receive restricted collaboration permissions (least privilege)
  if (/\b(intern|trainee)\b/i.test(roleName)) {
    return {
      tier: "intern",
      permissions: INTERN_CHAT_PERMISSIONS,
      needsPolicyReview: roleName === "hr trainee",
    };
  }

  // Leadership / HR / Manager / TL / Admin roles identified by HRMS management capabilities or role name
  const hasLeadershipCapabilities =
    hrmsPerms.has("ManageRole") ||
    hrmsPerms.has("AddEmployee") ||
    hrmsPerms.has("ApproveOrRejectLeaveRequest") ||
    hrmsPerms.has("GetLeaveRequestsByManager") ||
    /\b(admin|lead|manager)\b/i.test(roleName);

  if (hasLeadershipCapabilities) {
    return {
      tier: "leadership",
      permissions: LEADERSHIP_CHAT_PERMISSIONS,
      needsPolicyReview: false,
    };
  }

  // Standard full-time staff roles with self-service HRMS permissions
  if (hrmsPerms.has("view-profile") || hrmsPerms.has("GetAttendanceRecord")) {
    return {
      tier: "staff",
      permissions: STAFF_CHAT_PERMISSIONS,
      needsPolicyReview: roleName === "marketing",
    };
  }

  // Unknown / minimal future HRMS role: least-privilege fallback
  return {
    tier: "restricted_fallback",
    permissions: INTERN_CHAT_PERMISSIONS,
    needsPolicyReview: true,
  };
}

/**
 * Dynamically resolves Chat role and permissions from live HRMS identity,
 * live HRMS role, organization context, and UserApplicationAccess.
 * Never promotes HRMS Admin or normal Employee to global super_admin.
 */
function resolveChatRolePolicy({ subject, subjectType, roleDoc = null, access = null }) {
  const orgId = subject?.org_id ? String(subject.org_id) : "";
  const deptId = subject?.dept_id ? String(subject.dept_id) : "";

  const isGlobalSuper =
    subjectType === "SuperAdmin" && subject?.role === "superadmin";

  if (isGlobalSuper) {
    return {
      appCode: "CHAT",
      roleCode: "super_admin",
      tier: "super_admin",
      permissions: ["*"],
      hrmsRoleName: "superadmin",
      orgId,
      deptId,
    };
  }

  if (!access || access.status !== "active") {
    const err = new Error("You do not have active access to CHAT");
    err.statusCode = 403;
    throw err;
  }

  let hrmsRoleName = subject?.role || "Employee";
  let tierInfo = {
    tier: subjectType === "SuperAdmin" ? "admin" : "staff",
    permissions:
      access.roleCode === "admin"
        ? CHAT_ADMIN_PERMISSIONS
        : STAFF_CHAT_PERMISSIONS,
  };

  if (subjectType === "Employee") {
    if (!roleDoc) {
      const err = new Error("Employee HRMS role not found");
      err.statusCode = 403;
      throw err;
    }
    hrmsRoleName = roleDoc.role_name || "Employee";
    tierInfo = classifyHrmsEmployeeTier(roleDoc);
  }

  const effectiveRoleCode =
    access.roleCode === "admin" && subjectType === "SuperAdmin"
      ? "admin"
      : access.roleCode === "admin"
        ? "admin"
        : "user";

  const defaultPerms =
    effectiveRoleCode === "admin" ? CHAT_ADMIN_PERMISSIONS : tierInfo.permissions;

  const basePerms =
    Array.isArray(access.permissions) && access.permissions.length > 0
      ? access.permissions
      : defaultPerms;

  const blocked = new Set(access.blockedPermissions || []);
  const permissions = [...new Set(basePerms.filter((p) => !blocked.has(p)))];

  return {
    appCode: "CHAT",
    roleCode: effectiveRoleCode,
    tier: tierInfo.tier,
    permissions,
    hrmsRoleName,
    orgId,
    deptId,
  };
}

module.exports = {
  INTERN_CHAT_PERMISSIONS,
  STAFF_CHAT_PERMISSIONS,
  LEADERSHIP_CHAT_PERMISSIONS,
  STANDARD_EMPLOYEE_CHAT_PERMISSIONS,
  CHAT_ADMIN_PERMISSIONS,
  classifyHrmsEmployeeTier,
  resolveChatRolePolicy,
};
