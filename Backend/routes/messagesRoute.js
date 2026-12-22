const {addMessage, getallMessage, getRecentChats, markMessagesDelivered, markMessagesRead, finalizeCallMessage, getMsgHistory, getAdminConversations, getAdminConversationMessages, toggleMessageReaction, downloadMessageFile, deleteMessage, bulkDeleteMessages, searchConversationMessages, sendFeedbackMessage, getUploadFile, getUploadFileUrl,startCall,startVideoCall, getaudioUrl, sendMessageToGroup, getGroupMessages, getUploadFileForGroup, getAudioUrlForGroup, startGroupCall, startGroupVideoCall, sendMessageToChannel, getChannelMessages, getUploadFileForChannel, getAudioForChannel } = require("../controllers/messagesController");
const { getThreadReplies, createThreadReply, updateThreadReply, deleteThreadReply, listUserThreads } = require("../controllers/threadController");
const { verifyToken, requireSuperAdmin, requirePermission } = require("../middleware/authMiddleware");
const { uploadRateLimiter } = require("../middleware/rateLimitMiddleware");
const express = require('express');
const router = express.Router();


router.use(verifyToken);

router.get("/recent", requirePermission("chat:read"), getRecentChats);
router.get("/search", uploadRateLimiter, requirePermission("chat:read"), searchConversationMessages);
router.post("/mark-delivered", requirePermission("chat:read"), markMessagesDelivered);
router.post("/mark-read", requirePermission("chat:read"), markMessagesRead);
router.put("/call/:id/finalize", requirePermission("chat:read"), finalizeCallMessage);
router.post("/:messageId/react", requirePermission("chat:read"), toggleMessageReaction);
router.get("/:messageId/download", requirePermission("chat:read"), downloadMessageFile);
router.post("/bulk-delete", uploadRateLimiter, requirePermission("chat:read"), bulkDeleteMessages);
router.delete("/:messageId", uploadRateLimiter, requirePermission("chat:read"), deleteMessage);
router.get("/threads/list", requirePermission("chat:read"), listUserThreads);
router.get("/threads/:parentMessageId", requirePermission("chat:read"), getThreadReplies);
router.post("/threads/:parentMessageId/reply", requirePermission("chat:send"), uploadRateLimiter, createThreadReply);
router.put("/threads/reply/:replyId", requirePermission("chat:send"), updateThreadReply);
router.delete("/threads/reply/:replyId", requirePermission("chat:send"), deleteThreadReply);
  
router.post("/addmsg", requirePermission("chat:send"), addMessage);
router.post("/feedback", requirePermission("chat:send"), uploadRateLimiter, sendFeedbackMessage);
router.post("/getmsg", requirePermission("chat:read"), getallMessage);
router.get("/getallmsgHistory", requirePermission("chat:file", "chat:read"), getMsgHistory);
router.get("/admin/conversations", requireSuperAdmin, getAdminConversations);
router.get("/admin/conversations/:type/:conversationId", requireSuperAdmin, getAdminConversationMessages);
router.post("/get-files", requirePermission("chat:file", "chat:send"), uploadRateLimiter, getUploadFile);
router.post("/open-files", requirePermission("chat:file", "chat:read"), getUploadFileUrl);
router.post("/get-audio", requirePermission("chat:send"), uploadRateLimiter, getaudioUrl);
router.post("/addMsg-to-grp", requirePermission("chat:send"), sendMessageToGroup)
router.get("/group/:chatId/:userId", requirePermission("chat:read"), getGroupMessages)
router.post("/getFiles", requirePermission("chat:file", "chat:send"), uploadRateLimiter, getUploadFileForGroup)
router.post("/getVoiceFiles", requirePermission("chat:send"), uploadRateLimiter, getAudioUrlForGroup)
router.post("/start-voice-call", requirePermission("chat:send"), startCall);
router.post("/start-video-call", requirePermission("chat:send"), startVideoCall);
router.post("/start-group-call", requirePermission("chat:send"), startGroupCall);
router.post("/start-group-video-call", requirePermission("chat:send"), startGroupVideoCall)
router.post("/addMsg-to-channel", requirePermission("chat:send"), sendMessageToChannel)
router.get("/channel/:channelId/:userId", requirePermission("chat:read"), getChannelMessages)
router.post("/get-channel-files", requirePermission("chat:file", "chat:send"), uploadRateLimiter, getUploadFileForChannel)
router.post("/get-channel-audio", requirePermission("chat:send"), uploadRateLimiter, getAudioForChannel)
module.exports = router