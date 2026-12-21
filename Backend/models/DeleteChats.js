const mongoose = require("mongoose");

const deletedChatSchema = new mongoose.Schema({
    chatId: {
        type: String, 
        ref:"Chat"
    },
    userId: {
        type: String, 
        ref:"User"
    },
    conversationType: {
        type: String,
        enum: ["dm", "group", "channel", ""],
        default: "",
    },
    clearedAt: {
        type: Date,
        default: null,
    },
    deletedAt: {
        type: Date,
        default: Date.now
    },
    reason: {
        type: String,
        default: "User removed from group"
    }
}, {
    timestamps: true
});

deletedChatSchema.index({ userId: 1, conversationType: 1, chatId: 1 });

const { getChatDB } = require("../config/db");
const chatDB = getChatDB();

module.exports = chatDB.models.DeletedChats || chatDB.model("DeletedChats", deletedChatSchema);
