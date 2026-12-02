const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../models/orderModel");
const User = require("../models/userModel");
const Cart = require("../models/cartModel");
const Address = require("../models/addressModel");
const WalletTransaction = require("../models/walletTransactionModel");
const { walletLedgerBalance } = require("./walletService");
const { priceCart, assertOrderStockAvailable } = require("./orderPricingService");
const { reserveOrderStock } = require("./orderInventoryService");
const { createRazorpayAttempt } = require("./razorpayService");
const { roundMoney } = require("../utils/money");
const { createAdminNotification } = require("./adminNotificationService");

const requestError = (status, message) => Object.assign(new Error(message), { status });

async function existingCheckout(userId, paymentMethod, idempotencyKey) {
  const order = await Order.findOne({ user: userId, checkoutKey: idempotencyKey });
  if (!order) return null;
  if (order.paymentMethod !== paymentMethod) throw requestError(409, "This checkout key belongs to a different payment method. Start a fresh checkout.");
  if (order.status === "Cancelled") throw requestError(409, "This checkout was cancelled. Start a new checkout.");
  if (order.paymentMethod === "razorpay" && order.paymentStatus !== "paid" && order.paymentStatus !== "refund_pending" && !order.stockAdjusted) {
    await assertOrderStockAvailable(order);
    return { order, razorpayOrder: await createRazorpayAttempt(order), statusCode: 200 };
  }
  return { order, razorpayOrder: null, statusCode: 200 };
}

async function resumeDuplicateCheckout(userId, paymentMethod, idempotencyKey) {
  const duplicate = await Order.findOne({ user: userId, checkoutKey: idempotencyKey });
  if (!duplicate) return null;
  if (duplicate.paymentMethod !== paymentMethod) throw requestError(409, "This checkout key belongs to a different payment method.");
  if (duplicate.status === "Cancelled") throw requestError(409, "This checkout was cancelled. Start a new checkout.");
  if (duplicate.paymentMethod === "razorpay" && ["pending", "failed"].includes(duplicate.paymentStatus) && !duplicate.stockAdjusted) {
    await assertOrderStockAvailable(duplicate);
    return { order: duplicate, razorpayOrder: await createRazorpayAttempt(duplicate), statusCode: 200 };
  }
  return { order: duplicate, razorpayOrder: null, statusCode: 200 };
}

async function createCheckout({ user, addressId, paymentMethod, idempotencyKey, couponCode = "" }) {
  const uid = user._id || user.id;
  const existing = await existingCheckout(uid, paymentMethod, idempotencyKey);
  if (existing) return existing;

  const session = await mongoose.startSession();
  try {
    const address = await Address.findOne({ _id: addressId, user: uid }).lean();
    if (!address) throw requestError(400, "Choose a saved delivery address.");
    const pricing = await priceCart(uid, couponCode, paymentMethod);
    if (couponCode.trim() && !pricing.couponCode) throw requestError(400, pricing.couponError || "That coupon code is not valid.");
    const order = new Order({
      orderId: `MZ-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
      user: uid,
      customer: { name: user.name, email: user.email },
      address,
      ...pricing,
      paymentMethod,
      checkoutKey: idempotencyKey,
      status: paymentMethod === "razorpay" ? "Pending" : "Confirmed",
      paymentStatus: paymentMethod === "wallet" ? "paid" : "pending",
    });

    await session.withTransaction(async () => {
      await order.save({ session });
      if (paymentMethod === "razorpay") await assertOrderStockAvailable(order, session);
      if (paymentMethod === "wallet") {
        const available = await walletLedgerBalance(uid, session);
        if (available < pricing.total) throw requestError(409, `Insufficient wallet balance. Available: ₹${available.toLocaleString("en-IN")}.`);
        const updatedUser = await User.updateOne({ _id: uid }, { $set: { walletBalance: roundMoney(available - pricing.total) } }, { session });
        if (updatedUser.modifiedCount !== 1) throw requestError(404, "Customer account not found.");
        await WalletTransaction.create([{
          user: uid,
          order: order._id,
          type: "wallet_purchase",
          amount: pricing.total,
          description: `Wallet payment for order ${order.orderId}`,
          idempotencyKey: `wallet-order:${order._id}`,
        }], { session });
      }
      if (paymentMethod === "cod" || paymentMethod === "wallet") await reserveOrderStock(order._id, session);
      await Cart.updateOne({ user: uid }, { $set: { items: [] } }, { session });
    });

    if (paymentMethod !== "razorpay") {
      await createAdminNotification({
        eventKey: `order-placed:${order._id}`,
        type: "order",
        title: "New order placed",
        message: `${user.name || "A customer"} placed order ${order.orderId}.`,
        href: `/admin/orders/${order._id}`,
        order: order._id,
      }).catch((error) => console.error("Could not create admin order notification:", error));
    }

    const razorpayOrder = paymentMethod === "razorpay" ? await createRazorpayAttempt(order) : null;
    return { order, razorpayOrder, statusCode: 201 };
  } catch (error) {
    if (error.code === 11000) {
      try {
        const duplicate = await resumeDuplicateCheckout(uid, paymentMethod, idempotencyKey);
        if (duplicate) return duplicate;
      } catch (resumeError) {
        throw resumeError;
      }
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

module.exports = { createCheckout };
