const mongoose = require("mongoose");
const Order = require("../models/orderModel");
const { reserveOrderStock } = require("./orderInventoryService");
const { creditCancelledRazorpayOrderToWallet } = require("./walletService");
const { createAdminNotification } = require("./adminNotificationService");

const requestError = (status, message) => Object.assign(new Error(message), { status });

async function recordVerifiedPayment(orderId, razorpayOrderId, razorpayPaymentId) {
  const session = await mongoose.startSession();
  let order;
  try {
    try {
      await session.withTransaction(async () => {
        const current = await Order.findById(orderId).session(session);
        if (!current) throw requestError(404, "Order not found.");
        if (current.payments.some((entry) => entry.providerPaymentId === razorpayPaymentId && entry.status === "captured")) {
          order = current;
          return;
        }
        if (current.paymentStatus === "paid" && current.stockAdjusted) throw requestError(409, "Another payment has already completed for this order.");
        if (current.status === "Cancelled") {
          current.paymentStatus = "refund_pending";
          current.payments.push({ providerOrderId: razorpayOrderId, providerPaymentId: razorpayPaymentId, status: "captured" });
          await creditCancelledRazorpayOrderToWallet(current, session);
          await current.save({ session });
          order = current;
          return;
        }
        if (current.status !== "Pending" || !["pending", "failed"].includes(current.paymentStatus)) {
          throw requestError(409, "This order cannot accept another payment.");
        }
        await reserveOrderStock(current._id, session);
        const paidOrder = await Order.findById(current._id).session(session);
        paidOrder.paymentStatus = "paid";
        paidOrder.payments.push({ providerOrderId: razorpayOrderId, providerPaymentId: razorpayPaymentId, status: "captured" });
        await paidOrder.save({ session });
        order = paidOrder;
      });
    } catch (error) {
      if (error.status !== 409) throw error;
      // Razorpay captured funds, but order state or available stock prevented allocation.
      await session.withTransaction(async () => {
        const current = await Order.findById(orderId).session(session);
        if (!current || current.paymentStatus === "paid" || current.payments.some((entry) => entry.providerPaymentId === razorpayPaymentId && entry.status === "captured")) {
          order = current || order;
          return;
        }
        current.status = "Cancelled";
        current.paymentStatus = "refund_pending";
        current.cancelReason ||= "Payment captured but stock could not be allocated.";
        current.payments.push({ providerOrderId: razorpayOrderId, providerPaymentId: razorpayPaymentId, status: "captured" });
        await creditCancelledRazorpayOrderToWallet(current, session);
        await current.save({ session });
        order = current;
      });
    }
    if (order?.paymentStatus === "paid") {
      await createAdminNotification({
        eventKey: `order-placed:${order._id}`,
        type: "order",
        title: "New order paid online",
        message: `${order.customer?.name || "A customer"} paid for order ${order.orderId}.`,
        href: `/admin/orders/${order._id}`,
        order: order._id,
      }).catch((error) => console.error("Could not create admin payment notification:", error));
    }
    return { order };
  } finally {
    await session.endSession();
  }
}

module.exports = { recordVerifiedPayment };
