const express = require("express");
const mongoose = require("mongoose");
const Coupon = require("../models/couponModel");
const requireAdmin = require("../middleware/adminMiddleware");
const { schemas, validateBody } = require("../validators/requestValidation");

const router = express.Router();
router.use(requireAdmin);
const fail = (res, status, message) => res.status(status).json({ error: { message } });
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function couponFields(body = {}) {
  const validation = validateBody(schemas.coupon, body);
  if (!validation.success) throw new Error(validation.message);
  body = validation.data;
  const code = String(body.code || "").trim().toUpperCase();
  const type = body.type;
  const value = Number(body.value);
  const minSubtotal = Number(body.minSubtotal || 0);
  const maxDiscount = body.maxDiscount === "" || body.maxDiscount == null ? null : Number(body.maxDiscount);
  const startsAt = body.startsAt ? new Date(body.startsAt) : null;
  const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new Error("Coupon code must be 3–30 letters, numbers, _ or -.");
  if (!["percent", "fixed"].includes(type)) throw new Error("Choose a percent or fixed discount.");
  if (!Number.isFinite(value) || value <= 0 || (type === "percent" && value > 100)) throw new Error("Enter a valid discount value.");
  if (!Number.isFinite(minSubtotal) || minSubtotal < 0) throw new Error("Minimum subtotal must be zero or more.");
  if (maxDiscount !== null && (!Number.isFinite(maxDiscount) || maxDiscount <= 0)) throw new Error("Maximum discount must be greater than zero.");
  if (startsAt && Number.isNaN(startsAt.getTime())) throw new Error("Enter a valid start date.");
  if (expiresAt && Number.isNaN(expiresAt.getTime())) throw new Error("Enter a valid expiry date.");
  if (startsAt && expiresAt && expiresAt <= startsAt) throw new Error("Expiry must be after the start date.");
  return { code, type, value, minSubtotal, maxDiscount, startsAt, expiresAt, isActive: body.isActive };
}

router.get("/", async (req, res) => {
  try {
    const search = String(req.query.search || "").trim().slice(0, 60);
    const filter = search ? { code: new RegExp(escapeRegex(search), "i") } : {};
    if (req.query.status === "active") filter.isActive = true;
    if (req.query.status === "inactive") filter.isActive = false;
    const items = await Coupon.find(filter).sort({ createdAt: -1 }).lean();
    return res.json({ items, total: items.length });
  } catch (error) { console.error("Could not load coupons:", error); return fail(res, 500, "Could not load coupons."); }
});

router.post("/", async (req, res) => {
  try {
    const fields = couponFields(req.body);
    const coupon = await Coupon.create(fields);
    return res.status(201).json({ coupon });
  } catch (error) {
    if (error.code === 11000) return fail(res, 409, "That coupon code already exists.");
    return fail(res, 400, error.message || "Could not create coupon.");
  }
});

router.patch("/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, "Coupon not found.");
  try {
    const fields = couponFields(req.body);
    const coupon = await Coupon.findByIdAndUpdate(req.params.id, fields, { new: true, runValidators: true });
    return coupon ? res.json({ coupon }) : fail(res, 404, "Coupon not found.");
  } catch (error) {
    if (error.code === 11000) return fail(res, 409, "That coupon code already exists.");
    return fail(res, 400, error.message || "Could not update coupon.");
  }
});

router.delete("/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, "Coupon not found.");
  const coupon = await Coupon.findByIdAndDelete(req.params.id);
  return coupon ? res.json({ message: "Coupon deleted." }) : fail(res, 404, "Coupon not found.");
});

module.exports = router;
