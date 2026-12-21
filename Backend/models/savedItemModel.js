const mongoose = require("mongoose");
const { getChatDB } = require("../config/db");

const SavedItemSchema = new mongoose.Schema(
  {
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    orgId: {
      type: String,
      default: "",
    },
    messageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Messages",
      required: true,
    },
    conversationId: {
      type: String,
      required: true,
    },
    conversationType: {
      type: String,
      enum: ["dm", "group", "channel"],
      required: true,
    },
    conversationName: {
      type: String,
      default: "",
    },
    senderId: {
      type: String,
      default: "",
    },
    senderSnapshot: {
      type: new mongoose.Schema(
        {
          name: { type: String, default: "" },
          avatar: { type: String, default: "" },
        },
        { _id: false }
      ),
      default: null,
    },
    savedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

SavedItemSchema.index({ ownerId: 1, messageId: 1 }, { unique: true });
SavedItemSchema.index({ ownerId: 1, savedAt: -1 });

const chatDB = getChatDB();
module.exports =
  chatDB.models.SavedItem || chatDB.model("SavedItem", SavedItemSchema);
