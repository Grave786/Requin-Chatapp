const jwt = require("jsonwebtoken");
const { centralAuth, tokenService } = require("../Identity");

const verifyToken = async (req, res, next) => {
  const token = centralAuth.extractToken(req);
  if (!token) {
    return res.status(401).json({ status: false, msg: "Unauthorized" });
  }

  try {
    const verified = await tokenService.verifyCentralToken(token, "CHAT");
    const email = String(verified.subject.email).toLowerCase();

    req.identity = {
      subjectId: String(verified.subject._id),
      subjectType: verified.subjectType,
      email,
      name: verified.subject.name,
      globalRole: verified.globalRole,
      appCode: verified.appCode,
      role: verified.role,
      permissions: verified.permissions,
      hrmsRoleName: verified.hrmsRoleName || verified.role,
      orgId: verified.orgId || (verified.subject.org_id ? String(verified.subject.org_id) : ""),
      deptId: verified.deptId || (verified.subject.dept_id ? String(verified.subject.dept_id) : ""),
    };
    req.user = {
      id: String(verified.subject._id),
      hrmsIdentityId: String(verified.subject._id),
      subjectType: verified.subjectType,
      role: verified.role,
      globalRole: verified.globalRole,
      permissions: verified.permissions,
      orgId: req.identity.orgId,
      deptId: req.identity.deptId,
    };
    return next();
  } catch (centralErr) {
    return res.status(centralErr.statusCode || 401).json({
      status: false,
      msg: centralErr.message || "Unauthorized",
    });
  }
};

const requireChatAdmin = centralAuth.requireAppRole("admin", "super_admin");

const requireSuperAdmin = (req, res, next) => {
  if (!req.identity) {
    return res.status(401).json({ status: false, msg: "Unauthorized" });
  }
  if (req.identity.globalRole !== "super_admin") {
    return res.status(403).json({
      status: false,
      msg: "Forbidden: SuperAdmin access required",
    });
  }
  return next();
};

const requirePermission = (...requiredPerms) => {
  return (req, res, next) => {
    if (!req.identity) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }
    if (req.identity.globalRole === "super_admin") {
      return next();
    }
    const perms = Array.isArray(req.identity.permissions) ? req.identity.permissions : [];
    if (perms.includes("*")) {
      return next();
    }
    const hasPerm =
      requiredPerms.length === 0 || requiredPerms.some((p) => perms.includes(p));
    if (!hasPerm) {
      return res.status(403).json({
        status: false,
        msg: "Forbidden: Insufficient Chat permissions",
      });
    }
    return next();
  };
};

module.exports = { verifyToken, requireChatAdmin, requireSuperAdmin, requirePermission };
