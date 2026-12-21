const { verifyCentralToken } = require("../services/tokenService");

function extractToken(req) {
  const authHeader = req.headers?.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  if (req.cookies?.token) {
    return req.cookies.token;
  }
  return null;
}

function requireCentralAuth(expectedAppCode) {
  return async (req, res, next) => {
    try {
      const token = extractToken(req);
      if (!token) {
        return res.status(401).json({ success: false, message: "Unauthorized: No token provided" });
      }

      const verified = await verifyCentralToken(token, expectedAppCode);
      req.identity = {
        subjectId: String(verified.subject._id),
        subjectType: verified.subjectType,
        email: String(verified.subject.email).toLowerCase(),
        name: verified.subject.name,
        globalRole: verified.globalRole,
        appCode: verified.appCode,
        role: verified.role,
        permissions: verified.permissions,
      };
      req.user = {
        id: String(verified.subject._id),
        userId: String(verified.subject._id),
        subjectType: verified.subjectType,
        role: verified.role,
        globalRole: verified.globalRole,
        permissions: verified.permissions,
      };
      return next();
    } catch (error) {
      const status = error.statusCode || 401;
      return res.status(status).json({
        success: false,
        message: error.message || "Unauthorized",
      });
    }
  };
}

function requireGlobalSuperAdmin(req, res, next) {
  if (!req.identity || req.identity.globalRole !== "super_admin") {
    return res.status(403).json({
      success: false,
      message: "Forbidden: Global Super Admin access required",
    });
  }
  return next();
}

function requireAppRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.identity) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    if (req.identity.globalRole === "super_admin") {
      return next();
    }
    if (!allowedRoles.includes(req.identity.role)) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: Insufficient application role",
      });
    }
    return next();
  };
}

module.exports = {
  extractToken,
  requireCentralAuth,
  requireGlobalSuperAdmin,
  requireAppRole,
};
