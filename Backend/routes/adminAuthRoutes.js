const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const User = require("../models/userModel");
const requireAdmin = require("../middleware/adminMiddleware");

const router = express.Router();

// The admin cookie is only sent to /api/admin, never to customer routes
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api/admin",
};

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: {
      code: "TOO_MANY_REQUESTS",
      message: "Too many login attempts. Try again later.",
    },
  },
});

const adminPayload = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
});

router.post("/login", loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        error: { code: "INVALID_INPUT", message: "Email and password are required." },
      });
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    }).select("+passwordHash");

    // Same message for "no such user", "not an admin" and "wrong password"
    const valid =
      user && user.role === "admin" && (await bcrypt.compare(password, user.passwordHash));

    if (!valid) {
      return res.status(401).json({
        error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." },
      });
    }

    if (user.isBlocked) {
      return res.status(403).json({
        error: { code: "ACCOUNT_BLOCKED", message: "This account is blocked." },
      });
    }

    const token = jwt.sign(
      { sub: user._id.toString(), scope: "admin" },
      process.env.JWT_SECRET,
      { expiresIn: "8h" }
    );

    res.cookie("adminToken", token, {
      ...COOKIE_OPTIONS,
      maxAge: 8 * 60 * 60 * 1000,
    });

    return res.json({ admin: adminPayload(user) });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: { code: "SERVER_ERROR", message: "Something went wrong." },
    });
  }
});

router.post("/logout", (req, res) => {
  res.clearCookie("adminToken", COOKIE_OPTIONS);
  res.json({ message: "Signed out." });
});

router.get("/me", requireAdmin, (req, res) => {
  res.json({ admin: adminPayload(req.admin) });
});

module.exports = router;