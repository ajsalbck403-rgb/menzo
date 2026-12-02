const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/userModel");
const Address = require("../models/addressModel");
const WalletTransaction = require("../models/walletTransactionModel");
const requireAuth = require("../middleware/authMiddleware");
const crypto = require("crypto");
const { sendOtpEmail } = require("../utils/sendEmail");
const bcrypt = require("bcryptjs");
const notify = require("../utils/notify");
const { rateLimit } = require("express-rate-limit");
const router = express.Router();
router.use(requireAuth);

const PHONE_RE = /^\+?[0-9][0-9\s-]{8,14}$/;
const PIN_RE = /^(?!([0-9])\1{5}$)\d{6}$/;
const LABELS = ["Home", "Work", "Other"];
const MAX_ADDRESSES = 10;
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: {
      code: "TOO_MANY_REQUESTS",
      message: "Too many attempts. Try again later.",
    },
  },
});
const emailRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: { code: "TOO_MANY_REQUESTS", message: "Too many attempts. Try again later." },
  },
});

const emailVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: { code: "TOO_MANY_REQUESTS", message: "Too many attempts. Try again later." },
  },
});

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const serverError = (res, error) => {
  console.error(error);
  return sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
};

const getUserId = (req) => req.user._id || req.user.id;

const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  phone: u.phone || "",
  dob: u.dob || null,
  isVerified: u.isVerified,
  role: u.role,
  createdAt: u.createdAt,
});

const isText = (v, min, max) =>
  typeof v === "string" && v.trim().length >= min && v.trim().length <= max;

// Checks the body and returns { data } or { error }
const readAddress = (body = {}) => {
  const { label, fullName, phone, line1, line2 = "", city, state, pincode, note = "" } = body;

  if (!LABELS.includes(label)) return { error: "Choose an address type." };
  if (!isText(fullName, 2, 60)) return { error: "Enter the recipient's name." };
  if (typeof phone !== "string" || !PHONE_RE.test(phone.trim()))
    return { error: "Enter a valid mobile number." };
  if (!isText(line1, 5, 120)) return { error: "Enter the street address." };
  if (typeof line2 !== "string" || line2.trim().length > 120)
    return { error: "Address line 2 is too long." };
  if (!isText(city, 2, 60)) return { error: "Enter the city." };
  if (!isText(state, 2, 60)) return { error: "Enter the state." };
  if (typeof pincode !== "string" || !PIN_RE.test(pincode.trim()))
    return { error: "Enter a valid 6-digit PIN code." };
  if (typeof note !== "string" || note.trim().length > 200)
    return { error: "Dispatch instructions are too long." };

  return {
    data: {
      label,
      fullName: fullName.trim(),
      phone: phone.trim(),
      line1: line1.trim(),
      line2: line2.trim(),
      city: city.trim(),
      state: state.trim(),
      pincode: pincode.trim(),
      note: note.trim(),
    },
  };
};

// ---------- profile ----------

router.get("/me", async (req, res) => {
  try {
    const user = await User.findById(getUserId(req));
    if (!user) return sendError(res, 401, "UNAUTHORIZED", "Please sign in.");
    return res.json({ user: publicUser(user) });
  } catch (error) {
    return serverError(res, error);
  }
});

router.get("/wallet", async (req, res) => {
  try {
    const userId = getUserId(req);
    const [user, allTransactions] = await Promise.all([
      User.findById(userId).select("_id").lean(),
      WalletTransaction.find({ user: userId }).sort({ createdAt: -1 }).populate("order", "orderId returnRequest.status").lean(),
    ]);
    if (!user) return sendError(res, 401, "UNAUTHORIZED", "Please sign in.");
    // A return refund is available only after receipt; wallet purchases and cancellation refunds are ledger entries too.
    const transactions = allTransactions.filter((item) => item.type !== "return_credit" || item.order?.returnRequest?.status === "completed");
    const balance = Math.round(transactions.reduce((sum, item) => sum + (item.type === "wallet_purchase" ? -item.amount : item.amount), 0) * 100) / 100;
    return res.json({ balance, transactions: transactions.slice(0, 50) });
  } catch (error) {
    return serverError(res, error);
  }
});

router.patch("/me", async (req, res) => {
  try {
    const { name, phone, dob } = req.body || {};

    if (!isText(name, 2, 60)) {
      return sendError(res, 400, "INVALID_NAME", "Enter your name.");
    }

    if (phone !== undefined && phone !== "" && (typeof phone !== "string" || !PHONE_RE.test(phone.trim()))) {
      return sendError(res, 400, "INVALID_PHONE", "Enter a valid mobile number.");
    }

    const hasDob = Object.prototype.hasOwnProperty.call(req.body || {}, "dob");
    let dobValue;
    if (hasDob) {
      dobValue = null;
      if (dob) {
        dobValue = new Date(dob);
        if (Number.isNaN(dobValue.getTime()) || dobValue > new Date() || dobValue.getFullYear() < 1900) {
          return sendError(res, 400, "INVALID_DOB", "Enter a valid date of birth.");
        }
      }
    }

    const user = await User.findById(getUserId(req));
    if (!user) return sendError(res, 401, "UNAUTHORIZED", "Please sign in.");

    user.name = name.trim();
    user.phone = typeof phone === "string" ? phone.trim() : "";
    if (hasDob) user.dob = dobValue;
    await user.save();

    return res.json({ user: publicUser(user) });
  } catch (error) {
    return serverError(res, error);
  }
});
router.post("/change-password", passwordLimiter, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string" ||
      !currentPassword ||
      !newPassword
    ) {
      return sendError(res, 400, "INVALID_INPUT", "Current and new password are required.");
    }

    const strong =
      newPassword.length >= 8 &&
      /[A-Z]/.test(newPassword) &&
      /[0-9]|[^A-Za-z0-9]/.test(newPassword);

    if (!strong) {
      return sendError(
        res,
        400,
        "WEAK_PASSWORD",
        "Password needs 8+ characters, one uppercase letter, and one number or symbol."
      );
    }

    const user = await User.findById(getUserId(req)).select("+passwordHash");
    if (!user) return sendError(res, 401, "UNAUTHORIZED", "Please sign in.");

    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return sendError(res, 400, "WRONG_PASSWORD", "Current password is incorrect.");
    }

    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      return sendError(
        res,
        400,
        "SAME_PASSWORD",
        "Choose a password different from the current one."
      );
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();
        notify(user._id, {
      type: "security",
      title: "Password changed",
      message: "Your MENZO password was changed. If this wasn't you, reset it right away.",
    });

    return res.json({ message: "Password updated." });
  } catch (error) {
    return serverError(res, error);
  }
});
// ---------- change email (OTP goes to the NEW address) ----------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_OTP_EXPIRY_MS = 10 * 60 * 1000;
const EMAIL_OTP_RESEND_MS = 60 * 1000;
const EMAIL_OTP_MAX_ATTEMPTS = 5;

router.post("/email-change/request", emailRequestLimiter, async (req, res) => {
  try {
    const { newEmail, password } = req.body || {};

    if (typeof newEmail !== "string" || typeof password !== "string" || !password) {
      return sendError(res, 400, "INVALID_INPUT", "New email and current password are required.");
    }

    const normalized = newEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      return sendError(res, 400, "INVALID_EMAIL", "Enter a valid email address.");
    }

    const user = await User.findById(getUserId(req)).select(
      "+passwordHash +emailOtpSentAt"
    );
    if (!user) return sendError(res, 401, "UNAUTHORIZED", "Please sign in.");

    if (!(await bcrypt.compare(password, user.passwordHash))) {
      return sendError(res, 400, "WRONG_PASSWORD", "Current password is incorrect.");
    }

    if (normalized === user.email) {
      return sendError(res, 400, "SAME_EMAIL", "That is already your email address.");
    }

    if (await User.exists({ email: normalized })) {
      return sendError(res, 409, "EMAIL_EXISTS", "An account with this email already exists.");
    }

    if (
      user.emailOtpSentAt &&
      Date.now() - user.emailOtpSentAt.getTime() < EMAIL_OTP_RESEND_MS
    ) {
      return sendError(res, 429, "OTP_COOLDOWN", "Please wait a minute before requesting a new code.");
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    user.pendingEmail = normalized;
    user.emailOtpHash = await bcrypt.hash(otp, 10);
    user.emailOtpExpires = new Date(Date.now() + EMAIL_OTP_EXPIRY_MS);
    user.emailOtpAttempts = 0;
    user.emailOtpSentAt = new Date();
    await user.save();

    await sendOtpEmail(normalized, user.name, otp);

    return res.json({ message: "Verification code sent.", email: normalized });
  } catch (error) {
    return serverError(res, error);
  }
});

router.post("/email-change/verify", emailVerifyLimiter, async (req, res) => {
  try {
    const { otp } = req.body || {};

    if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      return sendError(res, 400, "INVALID_INPUT", "Enter the 6-digit code.");
    }

    const user = await User.findById(getUserId(req)).select(
      "+pendingEmail +emailOtpHash +emailOtpExpires +emailOtpAttempts"
    );
    if (!user) return sendError(res, 401, "UNAUTHORIZED", "Please sign in.");

    if (
      !user.pendingEmail ||
      !user.emailOtpHash ||
      !user.emailOtpExpires ||
      user.emailOtpExpires < new Date()
    ) {
      return sendError(res, 400, "OTP_EXPIRED", "This code has expired. Start again.");
    }

    if (user.emailOtpAttempts >= EMAIL_OTP_MAX_ATTEMPTS) {
      return sendError(res, 429, "OTP_LOCKED", "Too many incorrect attempts. Start again.");
    }

    if (!(await bcrypt.compare(otp, user.emailOtpHash))) {
      user.emailOtpAttempts += 1;
      await user.save();
      return sendError(res, 400, "OTP_INVALID", "That code is not correct. Try again.");
    }

    // Someone may have taken this email while the code was pending
    if (await User.exists({ email: user.pendingEmail, _id: { $ne: user._id } })) {
      return sendError(res, 409, "EMAIL_EXISTS", "An account with this email already exists.");
    }

    user.email = user.pendingEmail;
    user.isVerified = true;
    user.pendingEmail = undefined;
    user.emailOtpHash = undefined;
    user.emailOtpExpires = undefined;
    user.emailOtpAttempts = 0;
    await user.save();

    notify(user._id, {
      type: "security",
      title: "Email address updated",
      message: "The email on your MENZO account was changed. If this wasn't you, reset your password right away.",
    });

    return res.json({ user: publicUser(user) });
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "EMAIL_EXISTS", "An account with this email already exists.");
    }
    return serverError(res, error);
  }
});
// ---------- addresses ----------

router.get("/addresses", async (req, res) => {
  try {
    const addresses = await Address.find({ user: getUserId(req) }).sort({
      isDefault: -1,
      createdAt: -1,
    });
    return res.json({ addresses });
  } catch (error) {
    return serverError(res, error);
  }
});

router.post("/addresses", async (req, res) => {
  try {
    const userId = getUserId(req);
    const { data, error } = readAddress(req.body);
    if (error) return sendError(res, 400, "INVALID_ADDRESS", error);

    const count = await Address.countDocuments({ user: userId });
    if (count >= MAX_ADDRESSES) {
      return sendError(res, 400, "ADDRESS_LIMIT", `You can save up to ${MAX_ADDRESSES} addresses.`);
    }

    const makeDefault = req.body.isDefault === true || count === 0;
    if (makeDefault) {
      await Address.updateMany({ user: userId }, { isDefault: false });
    }

    const address = await Address.create({ ...data, user: userId, isDefault: makeDefault });
    return res.status(201).json({ address });
  } catch (error) {
    return serverError(res, error);
  }
});

router.patch("/addresses/:id/default", async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Address not found.");
    }

    const address = await Address.findOne({ _id: req.params.id, user: userId });
    if (!address) return sendError(res, 404, "NOT_FOUND", "Address not found.");

    await Address.updateMany({ user: userId }, { isDefault: false });
    address.isDefault = true;
    await address.save();

    return res.json({ address });
  } catch (error) {
    return serverError(res, error);
  }
});

router.patch("/addresses/:id", async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Address not found.");
    }

    const address = await Address.findOne({ _id: req.params.id, user: userId });
    if (!address) return sendError(res, 404, "NOT_FOUND", "Address not found.");

    const { data, error } = readAddress(req.body);
    if (error) return sendError(res, 400, "INVALID_ADDRESS", error);

    Object.assign(address, data);

    if (req.body.isDefault === true && !address.isDefault) {
      await Address.updateMany({ user: userId }, { isDefault: false });
      address.isDefault = true;
    }

    await address.save();
    return res.json({ address });
  } catch (error) {
    return serverError(res, error);
  }
});

router.delete("/addresses/:id", async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Address not found.");
    }

    const address = await Address.findOneAndDelete({ _id: req.params.id, user: userId });
    if (!address) return sendError(res, 404, "NOT_FOUND", "Address not found.");

    // If the default one was removed, make the newest remaining one default
    if (address.isDefault) {
      const next = await Address.findOne({ user: userId }).sort({ createdAt: -1 });
      if (next) {
        next.isDefault = true;
        await next.save();
      }
    }

    return res.json({ message: "Address removed." });
  } catch (error) {
    return serverError(res, error);
  }
});

module.exports = router;
