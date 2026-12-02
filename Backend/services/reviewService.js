const mongoose = require("mongoose");
const Review = require("../models/reviewModel");
const Product = require("../models/productModel");
const Order = require("../models/orderModel");
const User = require("../models/userModel");

const httpError = (status, message) => Object.assign(new Error(message), { status });
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function listProductReviews(productId) {
  if (!mongoose.isValidObjectId(productId)) throw httpError(404, "Product not found.");
  const [reviews, [stats]] = await Promise.all([
    Review.find({ product: productId, status: "approved" }).sort({ createdAt: -1 }).limit(100).populate("user", "name").lean(),
    Review.aggregate([{ $match: { product: new mongoose.Types.ObjectId(productId), status: "approved" } }, { $group: { _id: null, total: { $sum: 1 }, rating: { $avg: "$rating" } } }]),
  ]);
  return { total: stats?.total || 0, rating: stats ? Math.round(stats.rating * 10) / 10 : 0, reviews: reviews.map((review) => ({ ...review, customerName: review.user?.name || "Customer" })) };
}

async function submitReview(uid, { productId, rating, comment }) {
  const product = await Product.findOne({ _id: productId, isDeleted: false, isPublished: true });
  if (!product) throw httpError(404, "Product not found.");
  const order = await Order.findOne({ user: uid, status: "Delivered", "returnRequest.status": { $ne: "completed" }, "items.product": product._id }).sort({ createdAt: -1 });
  if (!order) throw httpError(403, "You can review this product after it has been delivered to you.");
  const existing = await Review.findOne({ product: product._id, user: uid });
  if (existing && existing.status !== "rejected") throw httpError(409, existing.status === "pending" ? "Your review is awaiting admin approval." : "You have already reviewed this product.");
  const review = existing
    ? await Review.findByIdAndUpdate(existing._id, { order: order._id, rating, comment, status: "pending", reviewedAt: null }, { new: true, runValidators: true })
    : await Review.create({ product: product._id, user: uid, order: order._id, rating, comment });
  return review;
}

async function listReviews({ page = 1, limit = 20, status = "", search = "" }) {
  const filter = {};
  if (["pending", "approved", "rejected"].includes(status)) filter.status = status;
  const patternText = String(search).trim().slice(0, 60);
  if (patternText) {
    const pattern = new RegExp(escapeRegex(patternText), "i");
    const [users, products] = await Promise.all([User.find({ $or: [{ name: pattern }, { email: pattern }] }).distinct("_id"), Product.find({ name: pattern }).distinct("_id")]);
    filter.$or = [{ comment: pattern }, { product: { $in: products } }, { user: { $in: users } }];
  }
  const [items, total] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("product", "name").populate("user", "name email").lean(),
    Review.countDocuments(filter),
  ]);
  return { items: items.map((item) => ({ ...item, productName: item.product?.name || "Deleted product", customerName: item.user?.name || "Customer", customerEmail: item.user?.email || "" })), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

async function moderateReview(id, status) {
  if (!mongoose.isValidObjectId(id)) return null;
  return Review.findByIdAndUpdate(id, { status, reviewedAt: new Date() }, { new: true, runValidators: true });
}

async function deleteReview(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  return Review.findByIdAndDelete(id);
}

module.exports = { httpError, listProductReviews, submitReview, listReviews, moderateReview, deleteReview };
