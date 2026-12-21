const jwt = require("jsonwebtoken");
const {
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
  getHrmsRoleModel,
} = require("../models/HrmsModels");
const { getApplicationModel } = require("../models/Application");
const { getUserApplicationAccessModel } = require("../models/UserApplicationAccess");
const { resolveChatRolePolicy } = require("./chatRolePolicy");

function getJwtSecret() {
  const secret =
    process.env.IDENTITY_JWT_SECRET ||
    process.env.JWT_SECRET ||
    process.env.SECRET_KEY;
  if (!secret) {
    throw new Error("JWT signing secret missing: set IDENTITY_JWT_SECRET");
  }
  return secret;
}

function getIssuer() {
  return process.env.IDENTITY_JWT_ISSUER || "requin-hrms-identity";
}

function getExpiresIn() {
  return process.env.IDENTITY_JWT_EXPIRES_IN || "7d";
}

function isSubjectActive(subject, subjectType) {
  if (!subject) return false;
  if (subjectType === "SuperAdmin") {
    return subject.status !== "Inactive";
  }
  if (subject.status === "Inactive") return false;
  if (
    subject.status === "On Notice Period" &&
    subject.resignation_date &&
    new Date() >= new Date(subject.resignation_date)
  ) {
    return false;
  }
  return true;
}

function signCentralToken({
  subject,
  subjectType,
  globalRole,
  appCode,
  roleCode,
  permissions = [],
}) {
  const normalizedApp = String(appCode || "HRMS").toUpperCase();
  const payload = {
    sub: String(subject._id),
    userId: String(subject._id),
    subjectType,
    email: String(subject.email).toLowerCase(),
    globalRole,
    appCode: normalizedApp,
    role: roleCode,
    permissions,
    tokenVersion: subject.tokenVersion || 0,
  };

  return jwt.sign(payload, getJwtSecret(), {
    issuer: getIssuer(),
    audience: normalizedApp,
    expiresIn: getExpiresIn(),
  });
}

async function verifyCentralToken(token, expectedAppCode) {
  const options = { issuer: getIssuer() };
  if (expectedAppCode) {
    options.audience = String(expectedAppCode).toUpperCase();
  }

  const decoded = jwt.verify(token, getJwtSecret(), options);
  const subjectId = decoded.sub || decoded.userId;
  const subjectType = decoded.subjectType;
  if (!subjectId || !subjectType) {
    const err = new Error("Invalid token claims");
    err.statusCode = 401;
    throw err;
  }

  let subject = null;
  if (subjectType === "SuperAdmin") {
    const SuperAdmin = getHrmsSuperAdminModel();
    subject = await SuperAdmin.findById(subjectId);
  } else if (subjectType === "Employee") {
    const Employee = getHrmsEmployeeModel();
    subject = await Employee.findById(subjectId);
  }

  if (!subject) {
    const err = new Error("HRMS identity record not found");
    err.statusCode = 401;
    throw err;
  }

  if (!isSubjectActive(subject, subjectType)) {
    const err = new Error("Account is inactive");
    err.statusCode = 403;
    throw err;
  }

  if ((decoded.tokenVersion ?? 0) !== (subject.tokenVersion ?? 0)) {
    const err = new Error("Token has been revoked");
    err.statusCode = 401;
    throw err;
  }

  const isGlobalSuper = subjectType === "SuperAdmin" && subject.role === "superadmin";
  const targetApp = expectedAppCode
    ? String(expectedAppCode).toUpperCase()
    : decoded.appCode;

  if (targetApp) {
    const Application = getApplicationModel();
    const appDoc = await Application.findOne({ appCode: targetApp });
    if (appDoc && appDoc.status !== "active") {
      const err = new Error(`Application ${targetApp} is inactive`);
      err.statusCode = 403;
      throw err;
    }

    const UserApplicationAccess = getUserApplicationAccessModel();
    const access = await UserApplicationAccess.findOne({
      subjectId: subject._id,
      appCode: targetApp,
    });

    if (access && access.status === "revoked" && !isGlobalSuper) {
      const err = new Error(`Access to ${targetApp} is revoked`);
      err.statusCode = 403;
      throw err;
    }

    if (isGlobalSuper) {
      return {
        decoded,
        subject,
        subjectType,
        globalRole: "super_admin",
        appCode: targetApp,
        role: targetApp === "HRMS" ? "superadmin" : "super_admin",
        permissions: ["*"],
        hrmsRoleName: "superadmin",
        orgId: subject.org_id ? String(subject.org_id) : "",
        deptId: subject.dept_id ? String(subject.dept_id) : "",
      };
    }

    if (targetApp === "HRMS") {
      if (subjectType === "SuperAdmin") {
        return {
          decoded,
          subject,
          subjectType,
          globalRole: "user",
          appCode: "HRMS",
          role: subject.role || "admin",
          permissions: ["*"],
        };
      }
      const Role = getHrmsRoleModel();
      const roleDoc = subject.role_id ? await Role.findById(subject.role_id) : null;
      const rolePerms = roleDoc?.permissions || [];
      const blocked = new Set(subject.blocked_permissions || []);
      const permissions = [
        ...new Set([
          ...rolePerms,
          ...(subject.additional_permissions || []),
        ].filter((p) => !blocked.has(p))),
      ];
      return {
        decoded,
        subject,
        subjectType,
        globalRole: "user",
        appCode: "HRMS",
        role: roleDoc?.role_name || "Employee",
        permissions,
      };
    }

    if (targetApp === "CHAT") {
      let roleDoc = null;
      if (subjectType === "Employee") {
        const Role = getHrmsRoleModel();
        roleDoc = subject.role_id ? await Role.findById(subject.role_id) : null;
      }
      const policy = resolveChatRolePolicy({ subject, subjectType, roleDoc, access });
      return {
        decoded,
        subject,
        subjectType,
        globalRole: "user",
        appCode: "CHAT",
        role: policy.roleCode,
        permissions: policy.permissions,
        hrmsRoleName: policy.hrmsRoleName,
        orgId: policy.orgId,
        deptId: policy.deptId,
      };
    }

    if (!access || access.status !== "active") {
      const err = new Error(`Access to ${targetApp} is not assigned`);
      err.statusCode = 403;
      throw err;
    }

    const blocked = new Set(access.blockedPermissions || []);
    const permissions = (access.permissions || []).filter((p) => !blocked.has(p));

    return {
      decoded,
      subject,
      subjectType,
      globalRole: "user",
      appCode: targetApp,
      role: access.roleCode,
      permissions,
    };
  }

  return {
    decoded,
    subject,
    subjectType,
    globalRole: isGlobalSuper ? "super_admin" : "user",
    appCode: "HRMS",
    role: decoded.role,
    permissions: decoded.permissions || [],
  };
}

module.exports = {
  signCentralToken,
  verifyCentralToken,
  isSubjectActive,
  getIssuer,
  getExpiresIn,
};
