const express = require("express")
const {addChannel, approveChannel, getAllChannels, rejectChannel, joinChannel}= require("../controllers/channelController")
const router = express.Router()

router.post("/add-channel/:id",addChannel)
router.put("/approve-channel/:channelId/:adminId",approveChannel)
router.get("/getChannels",getAllChannels)
router.put("/reject-channel/:channelId/:adminId",rejectChannel)
router.post("/join-channel/:channelId/:userId",joinChannel)
module.exports= router