const Coupon = require("../models/couponModel");

async function listFeaturedCoupons(now = new Date()) {
  return Coupon.find({ isActive: true, $and: [
    { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
    { $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }] },
  ] }).sort({ createdAt: -1 }).limit(5).select("code type value minSubtotal maxDiscount expiresAt").lean();
}

module.exports = { listFeaturedCoupons };
