const express = require("express");
const { verifyToken, requirePermission } = require("../middleware/authMiddleware");
const {
  getSavedItemIds,
  getSavedItems,
  saveMessage,
  removeSavedMessage,
} = require("../controllers/savedController");

const router = express.Router();

router.use(verifyToken);

router.get("/", requirePermission("chat:read"), getSavedItems);
router.get("/ids", requirePermission("chat:read"), getSavedItemIds);
router.post("/", requirePermission("chat:read"), saveMessage);
router.delete("/:messageId", requirePermission("chat:read"), removeSavedMessage);

module.exports = router;
