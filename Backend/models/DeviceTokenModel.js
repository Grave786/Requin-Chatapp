const mongoose = require("mongoose");
const { getChatDB } = require("../config/db");

const DeviceTokenSchema = new mongoose.Schema(
  {
    organizationId: {
      type: String,
      default: "",
      index: true,
    },
    userId: {
      type: String,
      required: true,
      index: true,
    },
    token: {
      type: String,
      required: true,
      unique: true,
    },
    platform: {
      type: String,
      enum: ["android"],
      default: "android",
    },
    deviceId: {
      type: String,
      required: true,
    },
    appVersion: {
      type: String,
      default: "",
    },
    prefs: {
      messages: { type: Boolean, default: true },
      calls: { type: Boolean, default: true },
      showPreview: { type: Boolean, default: true },
    },
    capabilities: {
      dataMessages: { type: Boolean, default: false },
      callUi: { type: Boolean, default: false },
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

DeviceTokenSchema.index({ userId: 1, deviceId: 1 });
DeviceTokenSchema.index({ deviceId: 1 });

const chatDB = getChatDB();
module.exports = chatDB.model("DeviceToken", DeviceTokenSchema);
