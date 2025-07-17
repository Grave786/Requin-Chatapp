const mongoose = require("mongoose");

const MessageSchema = mongoose.Schema(
  {
    message: {
      text: { 
        type: String,
        default: ""
      },
       },
    chat: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Chat",

    },
    chatName:{
      type:String
    },
    messageDetails:{
      type: Object,
      default: ""
    },
    users: Array,
    sender: {
      type: String,
      ref: "User",
      
    },
    senderName:{
      type:String
    },
    channels:{
     type: mongoose.Schema.Types.ObjectId,
     ref:"Channel"
    }
    
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Messages", MessageSchema);

