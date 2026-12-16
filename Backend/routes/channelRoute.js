const express = require("express")
const {addChannel, approveChannel, getAllChannels, rejectChannel, joinChannel}= require("../controllers/channelController")
const { verifyToken, requireChatAdmin, requirePermission } = require("../middleware/authMiddleware")
const router = express.Router()

router.use(verifyToken)

router.post("/add-channel/:id", requirePermission("chat:channel:create", "chat:channel"), addChannel)
router.put("/approve-channel/:channelId/:adminId", requireChatAdmin, requirePermission("chat:channel:approve"), approveChannel)
router.get("/getChannels", requirePermission("chat:channel:read", "chat:channel"), getAllChannels)
router.put("/reject-channel/:channelId/:adminId", requireChatAdmin, requirePermission("chat:channel:approve"), rejectChannel)
router.post("/join-channel/:channelId/:userId", requirePermission("chat:channel:read", "chat:channel"), joinChannel)
module.exports= router