const { schemas, validateBody } = require("../validators/requestValidation");
const { priceCart } = require("../services/orderPricingService");
const { listCustomerOrders, listAdminOrders } = require("../services/orderQueryService");
const { createCheckout } = require("../services/checkoutService");
const Order = require("../models/orderModel");
const { createRazorpayAttempt, verifyCapturedPayment, fetchFailedPayment } = require("../services/razorpayService");
const { recordVerifiedPayment } = require("../services/orderPaymentService");
const { assertOrderStockAvailable } = require("../services/orderPricingService");
const { cancelCustomerOrder, requestOrderReturn, updateAdminOrderStatus } = require("../services/orderLifecycleService");

const userId = (req) => req.user._id || req.user.id;
const fail = (res, status, message) => res.status(status).json({ error: { message } });

async function listMine(req, res) {
  try { return res.json(await listCustomerOrders(userId(req), req.query)); }
  catch (error) {
    console.error("Could not load customer orders:", error);
    return fail(res, 500, "Could not load orders.");
  }
}

async function quote(req, res) {
  const validation = validateBody(schemas.quote, req.body || {});
  if (!validation.success) return fail(res, 400, validation.message);
  try {
    return res.json(await priceCart(userId(req), validation.data.couponCode, validation.data.paymentMethod));
  } catch (error) {
    console.error("Order quote failed:", error);
    return fail(res, error.status || 500, error.status ? error.message : "Could not calculate your total.");
  }
}

async function listAdmin(req, res) {
  try { return res.json(await listAdminOrders(req.query)); }
  catch (error) {
    console.error("Could not load admin orders:", error);
    return fail(res, 500, "Could not load orders.");
  }
}

async function checkout(req, res) {
  const validation = validateBody(schemas.checkout, req.body);
  if (!validation.success) return fail(res, 400, validation.message);
  try {
    const result = await createCheckout({ user: req.user, ...validation.data });
    return res.status(result.statusCode).json({
      order: result.order,
      razorpayOrder: result.razorpayOrder,
      key: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error) {
    console.error("Checkout failed:", error);
    return fail(res, error.status || 500, error.status ? error.message : "Could not place order.");
  }
}

async function verifyPayment(req, res) {
  const validation = validateBody(schemas.paymentVerification, req.body);
  if (!validation.success) return fail(res, 400, validation.message);
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = validation.data;
  try {
    const order = await Order.findOne({ _id: req.params.id, user: userId(req), paymentMethod: "razorpay" });
    if (!order) return fail(res, 404, "Order not found.");
    const capturedBefore = order.payments.some((payment) => payment.providerPaymentId === razorpay_payment_id && payment.status === "captured");
    if (capturedBefore && ["paid", "refund_pending", "wallet_refunded"].includes(order.paymentStatus)) return res.json({ order });
    const attempt = order.payments.find((payment) => payment.providerOrderId === razorpay_order_id && payment.status === "created");
    if (!attempt) return fail(res, 400, "Payment attempt could not be matched to this order.");
    await verifyCapturedPayment({ orderId: razorpay_order_id, paymentId: razorpay_payment_id, signature: razorpay_signature, expectedAmount: order.total });
    const result = await recordVerifiedPayment(order._id, razorpay_order_id, razorpay_payment_id);
    if (result.paymentNeedsRefund) return fail(res, 409, "Payment was captured, but stock could not be reserved. The order is cancelled and the refund is pending admin review.");
    return res.json({ order: result.order });
  } catch (error) {
    return fail(res, error.status || 500, error.status ? error.message : "Could not verify payment.");
  }
}

async function retryPayment(req, res) {
  try {
    const order = await Order.findOne({ _id: req.params.id, user: userId(req), paymentMethod: "razorpay", status: "Pending", paymentStatus: { $in: ["pending", "failed"] }, stockAdjusted: false });
    if (!order) return fail(res, 404, "This order cannot be paid again.");
    await assertOrderStockAvailable(order);
    const razorpayOrder = await createRazorpayAttempt(order);
    return res.json({ order, razorpayOrder, key: process.env.RAZORPAY_KEY_ID });
  } catch (error) {
    return fail(res, error.status || 500, error.status ? error.message : "Could not retry payment.");
  }
}

async function paymentFailure(req, res) {
  try {
    const errorData = req.body?.error || {};
    const paymentId = errorData.metadata?.payment_id;
    const providerOrderId = errorData.metadata?.order_id || req.body?.razorpay_order_id;
    const order = await Order.findOne({ _id: req.params.id, user: userId(req), paymentMethod: "razorpay" });
    if (!order) return fail(res, 404, "Order not found.");
    if (order.payments.some((payment) => payment.providerPaymentId === paymentId && payment.status === "failed")) return res.json({ order });
    if (order.status !== "Pending" || order.paymentStatus === "paid" || !paymentId || !order.payments.some((payment) => payment.providerOrderId === providerOrderId && payment.status === "created")) {
      return fail(res, 400, "Payment attempt could not be matched to this pending order.");
    }
    const payment = await fetchFailedPayment(paymentId);
    if (payment.order_id !== providerOrderId || payment.status !== "failed") return fail(res, 400, "Razorpay has not confirmed a failed payment.");
    order.paymentStatus = "failed";
    order.payments.push({ providerOrderId, providerPaymentId: paymentId, status: "failed", error: String(errorData.description || errorData.reason || "Payment failed").slice(0, 300) });
    await order.save();
    return res.json({ order });
  } catch (error) {
    console.error("Could not record payment failure:", error);
    return fail(res, 500, "Could not record payment failure.");
  }
}

async function cancel(req, res) {
  const validation = validateBody(schemas.cancelOrder, req.body || {});
  if (!validation.success) return fail(res, 400, validation.message);
  try {
    const order = await cancelCustomerOrder({ orderId: req.params.id, customerId: userId(req), reason: validation.data.reason, customer: req.user });
    return res.json({ order });
  } catch (error) {
    return fail(res, error.status || 500, error.message || "Could not cancel order.");
  }
}

async function requestReturn(req, res) {
  const validation = validateBody(schemas.returnOrder, req.body);
  if (!validation.success) return fail(res, 400, validation.message);
  try {
    const order = await requestOrderReturn({ orderId: req.params.id, customerId: userId(req), reason: validation.data.reason, itemIndexes: validation.data.itemIndexes });
    return res.json({ order });
  } catch (error) {
    return fail(res, error.status || 500, error.message || "Could not request a return.");
  }
}

async function updateStatus(req, res) {
  const validation = validateBody(schemas.orderStatus, req.body);
  if (!validation.success) return fail(res, 400, validation.message);
  try {
    const order = await updateAdminOrderStatus({ orderId: req.params.id, status: validation.data.status, admin: req.admin });
    return res.json({ order });
  } catch (error) {
    return fail(res, error.status || 500, error.message || "Could not update order status.");
  }
}

module.exports = { listMine, quote, listAdmin, checkout, verifyPayment, retryPayment, paymentFailure, cancel, requestReturn, updateStatus };
