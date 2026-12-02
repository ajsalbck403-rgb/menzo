const { listFeaturedCoupons } = require("../services/couponService");

async function featured(req, res, next) {
  try {
    return res.json({ items: await listFeaturedCoupons() });
  } catch (error) {
    return next(error);
  }
}

module.exports = { featured };
