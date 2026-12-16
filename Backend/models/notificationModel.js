const mongoose = require("mongoose");
const { getChatDB } = require("../config/db");

const NotificationSchema = new mongoose.Schema(
  {
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    senderName: {
      type: String,
      required: true,
      default: "Unknown",
    },
    senderAvatar: {
      type: String,
      default: "",
    },
    orgId: {
      type: String,
      default: "",
      index: true,
    },
    type: {
      type: String,
      enum: [
        "dm",
        "group",
        "channel",
        "voice_call",
        "video_call",
        "group_voice_call",
        "group_video_call",
      ],
      required: true,
    },
    conversationId: {
      type: String,
      required: true,
    },
    conversationName: {
      type: String,
      default: "",
    },
    messageId: {
      type: String,
      default: "",
    },
    dedupeKey: {
      type: String,
    },
    preview: {
      type: String,
      default: "",
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

NotificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });
NotificationSchema.index({ recipientId: 1, orgId: 1, createdAt: -1 });
NotificationSchema.index({ recipientId: 1, conversationId: 1, isRead: 1 });
NotificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

const chatDB = getChatDB();
module.exports =
  chatDB.models.Notification || chatDB.model("Notification", NotificationSchema);
