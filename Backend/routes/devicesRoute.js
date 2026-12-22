const express = require("express");
const router = express.Router();
const { verifyToken } = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimitMiddleware");
const {
  registerDevice,
  unregisterDevice,
  getDevicePrefs,
  updateDevicePrefs,
} = require("../controllers/devicesController");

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

module.exports = router;
