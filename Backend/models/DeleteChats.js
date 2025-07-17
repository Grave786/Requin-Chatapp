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

module.exports = mongoose.model("DeletedChats", deletedChatSchema);
