const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/userModel");
const requireAdmin = require("../middleware/adminMiddleware");

const router = express.Router();
router.use(requireAdmin);

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const serverError = (res, error) => {
  console.error(error);
  return sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
};

// Makes text safe to use inside a search pattern
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const customerPayload = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || "",
  isVerified: user.isVerified,
  isBlocked: user.isBlocked,
  signedUpWithGoogle: Boolean(user.googleId),
  createdAt: user.createdAt,
});

// Only customers (role "user"); admins never show up here
const CUSTOMERS = { role: "user" };

const STATUS_FILTERS = {
  active: { isBlocked: false, isVerified: true },
  unverified: { isBlocked: false, isVerified: false },
  blocked: { isBlocked: true },
};

// GET /api/admin/customers?search=&status=&page=&limit=
router.get("/", async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);

    const filter = { ...CUSTOMERS };

    const search =
      typeof req.query.search === "string" ? req.query.search.trim().slice(0, 60) : "";
    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: pattern }, { email: pattern }, { phone: pattern }];
    }

    if (typeof req.query.status === "string" && STATUS_FILTERS[req.query.status]) {
      Object.assign(filter, STATUS_FILTERS[req.query.status]);
    }

    const [items, total, all, active, unverified, blocked] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: -1, _id: -1 }) // newest first
        .skip((page - 1) * limit)
        .limit(limit),
      User.countDocuments(filter),
      User.countDocuments(CUSTOMERS),
      User.countDocuments({ ...CUSTOMERS, ...STATUS_FILTERS.active }),
      User.countDocuments({ ...CUSTOMERS, ...STATUS_FILTERS.unverified }),
      User.countDocuments({ ...CUSTOMERS, ...STATUS_FILTERS.blocked }),
    ]);

    return res.json({
      items: items.map(customerPayload),
      total,
      page,
      limit,
      pages: Math.max(Math.ceil(total / limit), 1),
      counts: { all, active, unverified, blocked },
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// PATCH /api/admin/customers/:id/block   body: { isBlocked: true | false }
router.patch("/:id/block", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Customer not found.");
    }

    const { isBlocked } = req.body || {};
    if (typeof isBlocked !== "boolean") {
      return sendError(res, 400, "INVALID_INPUT", "isBlocked must be true or false.");
    }

    const customer = await User.findOneAndUpdate(
      { _id: req.params.id, ...CUSTOMERS },
      { isBlocked },
      { new: true }
    );

    if (!customer) {
      return sendError(res, 404, "NOT_FOUND", "Customer not found.");
    }

    return res.json({ customer: customerPayload(customer) });
  } catch (error) {
    return serverError(res, error);
  }
});

module.exports = router;
