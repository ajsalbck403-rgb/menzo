const mongoose = require("mongoose");

const adminNotificationSchema = new mongoose.Schema({
  eventKey: { type: String, required: true, unique: true },
  type: { type: String, enum: ["order", "return", "inventory", "system"], default: "system" },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 500 },
  href: { type: String, default: "" },
  order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
  readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
}, { timestamps: true });

adminNotificationSchema.index({ createdAt: -1 });

module.exports = mongoose.model("AdminNotification", adminNotificationSchema);
