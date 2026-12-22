const mongoose = require("mongoose");

const ReplyToSchema = new mongoose.Schema(
  {
    messageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Messages",
      default: null,
    },
    senderId: { type: String, default: "" },
    senderName: { type: String, default: "" },
    snippet: { type: String, default: "" },
    type: { type: String, default: "text" },
    thumbnailUrl: { type: String, default: "" },
  },
  { _id: false }
);

const ReactionSchema = new mongoose.Schema(
  {
    emoji: { type: String, required: true },
    userId: { type: String, required: true },
    userName: { type: String, default: "" },
    reactedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const FeedbackMetaSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: ["comments", "bug", "question"],
      required: true,
    },
  },
  { _id: false }
);

const AttachmentSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    fileName: { type: String, default: "" },
    fileSize: { type: Number, default: 0 },
    mimeType: { type: String, default: "" },
    key: { type: String, default: "" },
  },
  { _id: false }
);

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
    feedback: {
      type: FeedbackMetaSchema,
      default: null,
    },
    attachments: {
      type: [AttachmentSchema],
      default: [],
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
    isDeletedForEveryone: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: String,
      default: "",
    },
    deletedFor: {
      type: [
        new mongoose.Schema(
          {
            userId: { type: String, required: true },
            at: { type: Date, default: Date.now },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    editedAt: {
      type: Date,
      default: null,
    },
    replyTo: {
      type: ReplyToSchema,
      default: null,
    },
    reactions: {
      type: [ReactionSchema],
      default: [],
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

