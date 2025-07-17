const mongoose = require("mongoose");

const chatSchema = new mongoose.Schema({
    chatName: {
        type: String,
    },
    profilePic: {
        type: String, 
    },
    isGroupChat: {
        type: Boolean,
        default: false
    },

    users: [{
       userId:{
            type: mongoose.Schema.Types.ObjectId,
            ref: "User"
       },
       status:{
        type:String,
        enum:["active","inactive","left"],
        default:"active"
       },
       leftAt:{
        type:Date
       }
    }],

    latestMessage: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Messages"
    },
    groupAdmin: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    }
}, {
    timestamps: true
});

module.exports = mongoose.model("Chat", chatSchema);
