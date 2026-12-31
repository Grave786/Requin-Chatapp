const express = require("express");
const router = express.Router();
const {
  verifyToken,
  requirePermission,
  requireSuperAdmin,
} = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimitMiddleware");
const {
  registerDevice,
  unregisterDevice,
  getDevicePrefs,
  updateDevicePrefs,
  getDeviceStatus,
  sendTestPush,
  adminPushSummary,
  adminPushUser,
  adminTestPush,
} = require("../controllers/devicesController");

const testPushRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 5,
  keyFn: (req) => String(req.identity?.subjectId || req.ip || "unknown"),
  message: "Too many test push requests. Please wait a minute.",
});

const deviceRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyFn: (req) => String(req.identity?.subjectId || req.ip || "unknown"),
  message: "Too many device requests. Please try again later.",
});

router.use(verifyToken);
router.use(deviceRateLimiter);

router.post("/register", registerDevice);
router.delete("/unregister", unregisterDevice);
router.get("/prefs", getDevicePrefs);
router.put("/prefs", updateDevicePrefs);
router.get("/status", requirePermission("diagnostics:view"), getDeviceStatus);
router.post("/test-push", requirePermission("diagnostics:view"), testPushRateLimiter, sendTestPush);

router.get("/admin/summary", requireSuperAdmin, adminPushSummary);
router.get("/admin/user/:userId", requireSuperAdmin, adminPushUser);
router.post("/admin/test-push", requireSuperAdmin, testPushRateLimiter, adminTestPush);

module.exports = router;
