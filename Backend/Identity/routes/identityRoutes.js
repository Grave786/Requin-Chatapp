const express = require("express");
const rateLimit = require("express-rate-limit");
const authService = require("../services/authService");
const adminService = require("../services/adminService");
const { requireCentralAuth, requireGlobalSuperAdmin } = require("../middleware/centralAuth");

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many authentication attempts, please try again later." },
});

router.post("/login", authLimiter, async (req, res) => {
  try {
    const { email, password, appCode } = req.body;
    const result = await authService.login({
      email,
      password,
      appCode: appCode || "HRMS",
      ip: req.ip,
    });
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Authentication failed",
    });
  }
});

router.post("/logout", requireCentralAuth(), async (req, res) => {
  try {
    await authService.logout({
      subjectId: req.identity.subjectId,
      subjectType: req.identity.subjectType,
      appCode: req.identity.appCode,
      ip: req.ip,
    });
    return res.status(200).json({ success: true, message: "Logged out and tokens revoked" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get("/me", requireCentralAuth(), async (req, res) => {
  return res.status(200).json({ success: true, identity: req.identity });
});

router.post("/change-password", requireCentralAuth(), async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    await authService.changePassword({
      subjectId: req.identity.subjectId,
      subjectType: req.identity.subjectType,
      currentPassword,
      newPassword,
      actorId: req.identity.subjectId,
      ip: req.ip,
    });
    return res.status(200).json({
      success: true,
      message: "HRMS password updated; all connected apps now use the new password.",
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
});

router.get("/admin/users", requireCentralAuth(), requireGlobalSuperAdmin, async (req, res) => {
  try {
    const users = await adminService.listHrmsUsersWithAccess(req.query);
    return res.status(200).json({ success: true, users });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.put("/admin/users/:id/status", requireCentralAuth(), requireGlobalSuperAdmin, async (req, res) => {
  try {
    const user = await adminService.setAccountStatus({
      targetSubjectId: req.params.id,
      targetSubjectType: req.body.subjectType || "Employee",
      status: req.body.status,
      actorId: req.identity.subjectId,
      ip: req.ip,
    });
    return res.status(200).json({ success: true, user });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.put("/admin/users/:id/access", requireCentralAuth(), requireGlobalSuperAdmin, async (req, res) => {
  try {
    const access = await adminService.assignAppAccess({
      targetSubjectId: req.params.id,
      targetSubjectType: req.body.subjectType || "Employee",
      appCode: req.body.appCode,
      roleCode: req.body.roleCode,
      status: req.body.status || "active",
      permissions: req.body.permissions || [],
      blockedPermissions: req.body.blockedPermissions || [],
      actorId: req.identity.subjectId,
      ip: req.ip,
    });
    return res.status(200).json({ success: true, access });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.get("/admin/applications", requireCentralAuth(), requireGlobalSuperAdmin, async (req, res) => {
  try {
    const applications = await adminService.listApplications();
    return res.status(200).json({ success: true, applications });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.post("/admin/applications", requireCentralAuth(), requireGlobalSuperAdmin, async (req, res) => {
  try {
    const app = await adminService.upsertApplication(req.body);
    return res.status(200).json({ success: true, application: app });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get("/admin/audit-logs", requireCentralAuth(), requireGlobalSuperAdmin, async (req, res) => {
  try {
    const logs = await adminService.listAuditLogs(req.query);
    return res.status(200).json({ success: true, logs });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
