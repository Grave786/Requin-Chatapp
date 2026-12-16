const mongoose = require("mongoose");
const { getChatDB } = require("../config/db");

const PushSubscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    orgId: {
      type: String,
      default: "",
    },
    endpoint: {
      type: String,
      required: true,
      unique: true,
    },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

PushSubscriptionSchema.index({ userId: 1, orgId: 1 });

const chatDB = getChatDB();
module.exports =
  chatDB.models.PushSubscription ||
  chatDB.model("PushSubscription", PushSubscriptionSchema);
