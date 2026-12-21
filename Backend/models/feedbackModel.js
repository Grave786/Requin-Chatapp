const mongoose = require("mongoose");
const { getChatDB } = require("../config/db");

const FeedbackAttachmentSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    name: { type: String, required: true },
    size: { type: Number, required: true },
    mime: { type: String, required: true },
  },
  { _id: false }
);

const FeedbackSchema = new mongoose.Schema(
  {
    organizationId: { type: String, default: "", index: true },
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: ["comments", "bug", "question"],
      default: "comments",
      required: true,
    },
    message: { type: String, required: true },
    attachments: { type: [FeedbackAttachmentSchema], default: [] },
    context: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, default: "new" },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  {
    collection: "feedback",
    timestamps: false,
  }
);

FeedbackSchema.index({ userId: 1, createdAt: -1 });

const chatDB = getChatDB();
module.exports =
  chatDB.models.Feedback || chatDB.model("Feedback", FeedbackSchema);
