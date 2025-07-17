const {addMessage, getallMessage, getMsgHistory, getUploadFile, getUploadFileUrl,startCall,startVideoCall, getaudioUrl, sendMessageToGroup, getGroupMessages, getUploadFileForGroup, getAudioUrlForGroup, startGroupCall, startGroupVideoCall, sendMessageToChannel, getChannelMessages, getUploadFileForChannel, getAudioForChannel } = require("../controllers/messagesController");
const router = require("express").Router();
  
router.post("/addmsg",addMessage);
router.post("/getmsg",getallMessage);
router.get("/getallmsgHistory", getMsgHistory);
router.post("/get-files", getUploadFile);
router.post("/open-files", getUploadFileUrl);
router.post("/get-audio", getaudioUrl);
router.post("/addMsg-to-grp",sendMessageToGroup)
router.get("/group/:chatId/:userId",getGroupMessages)
router.post("/getFiles",getUploadFileForGroup)
router.post("/getVoiceFiles",getAudioUrlForGroup)
router.post("/start-voice-call", startCall);
router.post("/start-video-call", startVideoCall);
router.post("/start-group-call", startGroupCall);
router.post("/start-group-video-call",startGroupVideoCall)
router.post("/addMsg-to-channel",sendMessageToChannel)
router.get("/channel/:channelId/:userId",getChannelMessages)
router.post("/get-channel-files",getUploadFileForChannel)
router.post("/get-channel-audio",getAudioForChannel)
module.exports = router