const express = require("express");
const router = express.Router();
const { verifyToken } = require("../middleware/authMiddleware");
const {
  getVapidKey,
  getNotifications,
  markAsRead,
  markConversationAsRead,
  markAllAsRead,
  subscribePush,
  unsubscribePush,
} = require("../controllers/notificationController");

router.use(verifyToken);

router.get("/vapid-public-key", getVapidKey);
router.get("/", getNotifications);
router.put("/read-all", markAllAsRead);
router.put("/read-conversation/:conversationId", markConversationAsRead);
router.put("/:id/read", markAsRead);
router.post("/push/subscribe", subscribePush);
router.post("/push/unsubscribe", unsubscribePush);

module.exports = router;
