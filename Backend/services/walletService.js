const Order = require("../models/orderModel");
const User = require("../models/userModel");
const WalletTransaction = require("../models/walletTransactionModel");

const round = (amount) => Math.round(amount * 100) / 100;
const requestError = (status, message) => Object.assign(new Error(message), { status });

async function walletLedgerBalance(userId, session) {
  const transactions = await WalletTransaction.find({ user: userId }).session(session).lean();
  const returnOrderIds = transactions.filter((item) => item.type === "return_credit").map((item) => item.order);
  const completedReturns = returnOrderIds.length
    ? new Set((await Order.find({ _id: { $in: returnOrderIds }, "returnRequest.status": "completed" }).select("_id").session(session).lean()).map((item) => String(item._id)))
    : new Set();
  const balance = transactions.reduce((sum, item) => {
    if (item.type === "wallet_purchase") return sum - item.amount;
    if (item.type === "wallet_refund") return sum + item.amount;
    if (item.type === "return_credit" && completedReturns.has(String(item.order))) return sum + item.amount;
    return sum;
  }, 0);
  return round(Math.max(0, balance));
}

async function creditReturnToWallet(order, session) {
  const idempotencyKey = `return-wallet:${order._id}`;
  let transaction = await WalletTransaction.findOne({ idempotencyKey }).session(session);
  let creditedNow = false;
  // Credit only selected products; allocate the order discount proportionally.
  const returnedItems = order.returnRequest?.items?.length ? order.returnRequest.items : order.items;
  const returnedSubtotal = returnedItems.reduce((sum, item) => sum + Number(item.lineTotal ?? Number(item.unitPrice || 0) * Number(item.quantity || 0)), 0);
  const discountShare = Number(order.subtotal) > 0 ? Number(order.discount || 0) * returnedSubtotal / Number(order.subtotal) : 0;
  const amount = round(Math.max(0, returnedSubtotal - discountShare));
  const currentBalance = await walletLedgerBalance(order.user, session);
  if (!transaction) {
    if (order.paymentStatus !== "paid") throw requestError(409, "Only paid orders can be credited to the wallet.");
    const updatedUser = await User.updateOne({ _id: order.user }, { $set: { walletBalance: round(currentBalance + amount) } }, { session });
    if (updatedUser.modifiedCount !== 1) throw requestError(404, "Customer account not found.");
    [transaction] = await WalletTransaction.create([{
      user: order.user,
      order: order._id,
      type: "return_credit",
      amount,
      description: `Return refund for order ${order.orderId} (${returnedItems.map((item) => item.name).join(", ")})`.slice(0, 240),
      idempotencyKey,
    }], { session });
    creditedNow = true;
  } else if (order.returnRequest.status !== "completed") {
    // Replace legacy pending credit with the final product value at completion.
    const updatedUser = await User.updateOne({ _id: order.user }, { $set: { walletBalance: round(currentBalance + amount) } }, { session });
    if (updatedUser.modifiedCount !== 1) throw requestError(404, "Customer account not found.");
    transaction.amount = amount;
    await transaction.save({ session });
    creditedNow = true;
  }
  order.returnRequest.walletCreditedAt ||= transaction.createdAt || new Date();
  order.returnRequest.walletCreditedAmount = transaction.amount;
  order.paymentStatus = "wallet_refunded";
  return { transaction, creditedNow };
}

async function creditCancelledRazorpayOrderToWallet(order, session) {
  if (order.paymentMethod !== "razorpay" || order.status !== "Cancelled") throw requestError(409, "Only cancelled Razorpay orders can be credited here.");
  if (!order.payments?.some((payment) => payment.status === "captured" && payment.providerPaymentId)) throw requestError(409, "Verified captured payment record not found.");

  const idempotencyKey = `online-wallet-refund:${order._id}`;
  let transaction = await WalletTransaction.findOne({ idempotencyKey }).session(session);
  let creditedNow = false;
  if (!transaction) {
    if (!["paid", "refund_pending"].includes(order.paymentStatus)) throw requestError(409, "This order has no verified payment available to refund.");
    const currentBalance = await walletLedgerBalance(order.user, session);
    const amount = round(Number(order.total));
    const updatedUser = await User.updateOne({ _id: order.user }, { $set: { walletBalance: round(currentBalance + amount) } }, { session });
    if (updatedUser.modifiedCount !== 1) throw requestError(404, "Customer account not found.");
    [transaction] = await WalletTransaction.create([{
      user: order.user,
      order: order._id,
      type: "wallet_refund",
      amount,
      description: `Online payment refund for cancelled order ${order.orderId}`,
      idempotencyKey,
    }], { session });
    creditedNow = true;
  }
  order.paymentStatus = "wallet_refunded";
  order.refundClaimedAt = undefined;
  return { transaction, amount: transaction.amount, creditedNow };
}

async function refundWalletPurchase(order, session) {
  const idempotencyKey = `wallet-cancel:${order._id}`;
  const existing = await WalletTransaction.findOne({ idempotencyKey }).session(session);
  if (!existing) {
    const currentBalance = await walletLedgerBalance(order.user, session);
    const updatedUser = await User.updateOne({ _id: order.user }, { $set: { walletBalance: round(currentBalance + order.total) } }, { session });
    if (updatedUser.modifiedCount !== 1) throw requestError(404, "Customer account not found.");
    await WalletTransaction.create([{
      user: order.user,
      order: order._id,
      type: "wallet_refund",
      amount: order.total,
      description: `Wallet refund for cancelled order ${order.orderId}`,
      idempotencyKey,
    }], { session });
  }
  order.paymentStatus = "wallet_refunded";
}

module.exports = { walletLedgerBalance, creditReturnToWallet, refundWalletPurchase, creditCancelledRazorpayOrderToWallet };
