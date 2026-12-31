const mongoose = require("mongoose");
const { getChatDB } = require("../config/db");

const ConversationPreferenceSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    conversationType: {
      type: String,
      enum: ["dm", "group", "channel"],
      required: true,
    },
    conversationId: { type: String, required: true },
    pinned: { type: Boolean, default: false },
    pinnedAt: { type: Date, default: null },
    mutedUntil: { type: Date, default: null },
    theme: {
      colorId: { type: String, default: "" },
      wallpaperId: { type: String, default: "" },
      customWallpaper: { type: String, default: "" },
      customColor: { type: String, default: "" },
      dimStrength: { type: Number, default: null },
    },
  },
  { timestamps: true }
);

ConversationPreferenceSchema.index(
  { userId: 1, conversationType: 1, conversationId: 1 },
  { unique: true }
);
ConversationPreferenceSchema.index({ userId: 1, pinned: 1, pinnedAt: -1 });

const chatDB = getChatDB();

module.exports =
  chatDB.models.ConversationPreference ||
  chatDB.model("ConversationPreference", ConversationPreferenceSchema);
