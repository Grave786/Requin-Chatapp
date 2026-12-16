const mongoose = require("mongoose");

const channelSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    description: {
      type: String,
    },
    isChannel: {
      type: Boolean,
      default: false,
    },
    // Members are only for private channels or after admin approval for public channels
    members: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      },
    ],
    privacy: {
      type: String,
      enum: ["public", "private", "admin"], // 'admin' for admin-created channels
      default: "private",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending", // Only applies to public channels
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    messages: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Message",
      },
    ],
    participants: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
        },
        joinedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
  },
  {
    timestamps: true,
  }
);

const { getChatDB } = require("../config/db");
channelSchema.index({ privacy: 1, status: 1 });
channelSchema.index({ "participants.user": 1 });
channelSchema.index({ createdBy: 1 });
const chatDB = getChatDB();

module.exports = chatDB.models.Channel || chatDB.model("Channel", channelSchema);
