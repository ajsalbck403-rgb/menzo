const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
  variantId: { type: String, default: "" },
  order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
  quantity: { type: Number, required: true },
  previousQuantity: { type: Number, default: null },
  updatedQuantity: { type: Number, default: null },
  type: { type: String, enum: ["order", "sale", "restock", "cancel", "return", "damage", "admin"], required: true },
  actor: {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, default: "System" },
    email: { type: String, default: "" },
    role: { type: String, enum: ["admin", "user", "system"], default: "system" },
  },
  idempotencyKey: { type: String, required: true, unique: true },
  note: { type: String, default: "" },
}, { timestamps: true });
schema.index({ product: 1, createdAt: -1 });
schema.index({ type:  1, createdAt: -1 });
module.exports = mongoose.model("StockMovement", schema);
