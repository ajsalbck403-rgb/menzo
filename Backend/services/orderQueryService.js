const Order = require("../models/orderModel");

async function listCustomerOrders(userId, query = {}) {
  const { q = "", page = 1, limit = 10 } = query;
  const filter = { user: userId, $and: [{ $or: [{ paymentMethod: { $ne: "razorpay" } }, { paymentStatus: { $in: ["pending", "failed", "paid", "refund_pending", "wallet_refunded"] } }] }] };
  if (typeof query.status === "string" && ["Pending", "Confirmed", "Shipped", "Out for Delivery", "Delivered", "Cancelled"].includes(query.status)) filter.status = query.status;
  if (query.returns === "1") filter["returnRequest.status"] = { $in: ["requested", "accepted", "pickup_scheduled", "picked_up", "rejected", "completed"] };
  if (q) filter.$and.push({ $or: [{ orderId: { $regex: String(q).slice(0, 50), $options: "i" } }, { status: { $regex: String(q).slice(0, 50), $options: "i" } }] });
  const currentPage = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(limit) || 10));
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip((currentPage - 1) * pageSize).limit(pageSize).lean(),
    Order.countDocuments(filter),
  ]);
  return { orders, page: currentPage, pages: Math.ceil(total / pageSize), total };
}

async function listAdminOrders(query = {}) {
  const { q = "", status, page = 1, limit = 20, sort = "newest", returnStatus } = query;
  const filter = { $and: [{ $or: [{ paymentMethod: { $ne: "razorpay" } }, { paymentStatus: { $in: ["pending", "failed", "paid", "refund_pending", "wallet_refunded"] } }] }] };
  if (status) filter.status = status;
  if (returnStatus === "active") filter["returnRequest.status"] = { $in: ["requested", "accepted", "pickup_scheduled", "picked_up"] };
  else if (returnStatus) filter["returnRequest.status"] = returnStatus;
  if (q) filter.$and.push({ $or: [{ orderId: { $regex: String(q).slice(0, 50), $options: "i" } }, { "customer.email": { $regex: String(q).slice(0, 50), $options: "i" } }, { "customer.name": { $regex: String(q).slice(0, 50), $options: "i" } }] });
  const currentPage = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: sort === "oldest" ? 1 : -1 }).skip((currentPage - 1) * pageSize).limit(pageSize).lean(),
    Order.countDocuments(filter),
  ]);
  return { orders, page: currentPage, pages: Math.ceil(total / pageSize), total };
}

module.exports = { listCustomerOrders, listAdminOrders };
