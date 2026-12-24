const express = require("express");
const router = express.Router();
const { verifyToken, requirePermission } = require("../middleware/authMiddleware");
const {
  getCallHistory,
  getMissedCallCount,
} = require("../controllers/callHistoryController");

router.use(verifyToken);

router.get("/history", requirePermission("chat:read"), getCallHistory);
router.get("/missed-count", requirePermission("chat:read"), getMissedCallCount);

module.exports = router;
