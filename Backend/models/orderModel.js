const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true, index: true },
  checkoutKey: { type: String, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  customer: { name: String, email: String },
  address: { type: mongoose.Schema.Types.Mixed, required: true },
  items: [{ product: mongoose.Schema.Types.ObjectId, name: String, image: String, size: { type: String, default: "" }, color: { type: String, default: "" }, variantId: { type: String, default: "" }, unitPrice: Number, quantity: Number, lineTotal: Number }],
  subtotal: { type: Number, required: true },
  discount: { type: Number, default: 0 },
  couponCode: { type: String, default: "" },
  shipping: { type: Number, required: true },
  total: { type: Number, required: true },
  paymentMethod: { type: String, enum: ["cod", "razorpay", "wallet"], required: true },
  paymentStatus: { type: String, enum: ["pending", "paid", "failed", "cancelled", "refund_pending", "refunded", "wallet_refunded"], default: "pending" },
  status: { type: String, enum: ["Pending", "Confirmed", "Shipped", "Out for Delivery", "Delivered", "Cancelled"], default: "Pending" },
  stockAdjusted: { type: Boolean, default: false },
  cancelReason: { type: String, default: "" },
  tracking: { courier: { type: String, default: "" }, number: { type: String, default: "" }, url: { type: String, default: "" } },
  returnRequest: {
    reason: String,
    items: [{ product: mongoose.Schema.Types.ObjectId, name: String, image: String, size: { type: String, default: "" }, color: { type: String, default: "" }, variantId: { type: String, default: "" }, unitPrice: Number, quantity: Number, lineTotal: Number }],
    status: { type: String, enum: ["none", "requested", "accepted", "pickup_scheduled", "picked_up", "rejected", "completed"], default: "none" },
    requestedAt: Date,
    reviewedAt: Date,
    pickupScheduledAt: Date,
    pickedUpAt: Date,
    walletCreditedAt: Date,
    walletCreditedAmount: { type: Number, min: 0, default: 0 },
    tracking: {
      courier: { type: String, default: "" },
      number: { type: String, default: "" },
      url: { type: String, default: "" },
    },
  },
  payments: [{ providerOrderId: String, providerPaymentId: String, status: String, error: String, createdAt: { type: Date, default: Date.now } }],
  refunds: [{ providerRefundId: String, status: String, amount: Number, receipt: String, createdAt: { type: Date, default: Date.now } }],
  refundClaimedAt: Date,
}, { timestamps: true });

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ user: 1, checkoutKey: 1 }, { unique: true });
orderSchema.index({ "returnRequest.status": 1, createdAt: -1 });
module.exports = mongoose.model("Order", orderSchema);
