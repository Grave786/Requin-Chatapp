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
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    readAt: {
      type: Date,
      default: null,
    },
    messageType: {
      type: String,
      default: "text",
    },
    call: {
      type: Object,
      default: null,
    },
    parentMessageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Messages",
      default: null,
    },
    replyCount: {
      type: Number,
      default: 0,
    },
    lastReplyAt: {
      type: Date,
      default: null,
    },
    lastReplySenderName: {
      type: String,
      default: "",
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    
  },
  {
    timestamps: true,
  }
);

const { getChatDB } = require("../config/db");
MessageSchema.index({ users: 1, createdAt: -1 });
MessageSchema.index({ chat: 1, createdAt: -1 });
MessageSchema.index({ channels: 1, createdAt: -1 });
MessageSchema.index({ sender: 1, createdAt: -1 });
MessageSchema.index({ parentMessageId: 1, createdAt: 1 });
MessageSchema.index({ chat: 1, parentMessageId: 1, createdAt: -1 });
MessageSchema.index({ channels: 1, parentMessageId: 1, createdAt: -1 });
MessageSchema.index({ users: 1, parentMessageId: 1, createdAt: -1 });
MessageSchema.index({ chat: 1, isDeleted: 1, createdAt: -1 });
MessageSchema.index({ channels: 1, isDeleted: 1, createdAt: -1 });
MessageSchema.index({ chat: 1, _id: -1 });
MessageSchema.index({ channels: 1, _id: -1 });
MessageSchema.index({ users: 1, _id: -1 });
const chatDB = getChatDB();

module.exports = chatDB.models.Messages || chatDB.model("Messages", MessageSchema);

