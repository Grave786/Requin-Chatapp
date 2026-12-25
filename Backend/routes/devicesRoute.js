const express = require("express");
const router = express.Router();
const { verifyToken, requireChatAdmin } = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimitMiddleware");
const {
  registerDevice,
  unregisterDevice,
  getDevicePrefs,
  updateDevicePrefs,
  getDeviceStatus,
  sendTestPush,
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
router.get("/status", requireChatAdmin, getDeviceStatus);
router.post("/test-push", requireChatAdmin, testPushRateLimiter, sendTestPush);

module.exports = router;
