const crypto = require("crypto");
const Razorpay = require("razorpay");

const serviceError = (status, message) => Object.assign(new Error(message), { status });

function getRazorpayClient() {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) throw serviceError(503, "Razorpay is not configured.");
  return new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
}

async function createRazorpayAttempt(order) {
  const previous = order.payments.at(-1);
  if (previous?.status === "created" && previous.providerOrderId) {
    return { id: previous.providerOrderId, amount: Math.round(order.total * 100), currency: "INR" };
  }
  const providerOrder = await getRazorpayClient().orders.create({
    amount: Math.round(order.total * 100),
    currency: "INR",
    receipt: order.orderId,
  });
  order.payments.push({ providerOrderId: providerOrder.id, status: "created" });
  await order.save();
  return providerOrder;
}

async function verifyCapturedPayment({ orderId, paymentId, signature, expectedAmount }) {
  if (!process.env.RAZORPAY_KEY_SECRET) throw serviceError(503, "Razorpay verification is not configured.");
  const expectedSignature = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`).digest("hex");
  const expected = Buffer.from(expectedSignature);
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    throw serviceError(400, "Payment verification failed.");
  }
  const payment = await getRazorpayClient().payments.fetch(paymentId);
  if (payment.order_id !== orderId || payment.status !== "captured" || payment.currency !== "INR" || payment.amount !== Math.round(expectedAmount * 100)) {
    throw serviceError(400, "Payment is not captured for this order.");
  }
  return payment;
}

async function fetchFailedPayment(paymentId) {
  return getRazorpayClient().payments.fetch(paymentId);
}

module.exports = { createRazorpayAttempt, verifyCapturedPayment, fetchFailedPayment };
