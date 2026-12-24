const express = require("express");
const router = express.Router();
const { verifyToken, requirePermission } = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimitMiddleware");
const { getChatUserProfile } = require("../controllers/chatUsersController");

const profileRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyFn: (req) => String(req.identity?.subjectId || req.ip || "unknown"),
  message: "Too many profile requests. Please try again later.",
});

router.use(verifyToken);

router.get(
  "/:userId/profile",
  requirePermission("chat:read"),
  profileRateLimiter,
  getChatUserProfile
);

module.exports = router;
