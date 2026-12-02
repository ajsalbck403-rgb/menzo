const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const User = require("../models/userModel");
const requireAuth = require("../middleware/authMiddleware");
const { sendOtpEmail, sendResetEmail } = require("../utils/sendEmail");
const notify = require("../utils/notify");
const { schemas, validateBody } = require("../validators/requestValidation");
const router = express.Router();
const { OAuth2Client } = require("google-auth-library");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9][0-9\s-]{8,14}$/;
// Letters only (any language), plus spaces, dots, apostrophes and hyphens. No digits.
const NAME_RE = /^[\p{L}][\p{L}\p{M}\s.'-]*$/u;
// Rejects fake numbers like 0000000000 or 1111111111 (checks the last 10 digits)
const isFakePhone = (phone) => /^(\d)\1+$/.test(phone.replace(/\D/g, "").slice(-10));

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const OTP_RESEND_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const RESET_EXPIRY_MS = 15 * 60 * 1000;

const makeLimiter = (limit, message) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "TOO_MANY_REQUESTS", message } },
  });

const registerLimiter = makeLimiter(5, "Too many registration attempts. Try again later.");
const loginLimiter = makeLimiter(5, "Too many login attempts. Try again later.");
const otpLimiter = makeLimiter(10, "Too many attempts. Try again later.");
const forgotLimiter = makeLimiter(5, "Too many requests. Try again later.");
const resetLimiter = makeLimiter(10, "Too many attempts. Try again later.");
const googleLimiter = makeLimiter(10, "Too many attempts. Try again later.");

// "postmessage" is the value Google expects when the code comes from the browser popup
const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  "postmessage"
);

// ---------- helpers ----------

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const serverError = (res, error) => {
  console.error(error);
  return sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
};

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

const userPayload = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
});

const setAuthCookie = (res, user) => {
  const token = jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

  res.cookie("authToken", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 1000,
  });
};

// Creates a new 6-digit code, saves its hash, and emails it
const issueOtp = async (user) => {
  const otp = String(crypto.randomInt(100000, 1000000));
  user.otpHash = await bcrypt.hash(otp, 10);
  user.otpExpires = new Date(Date.now() + OTP_EXPIRY_MS);
  user.otpAttempts = 0;
  user.otpSentAt = new Date();
  await user.save();
  await sendOtpEmail(user.email, user.name, otp);
};

const normalizeEmail = (email) => email.trim().toLowerCase();

// ---------- register ----------

router.post("/register", registerLimiter, async (req, res) => {
  try {
    const validation = validateBody(schemas.register, req.body);
    if (!validation.success) return sendError(res, 400, "INVALID_INPUT", validation.message);
    const { name, email, phone, password } = validation.data;

    const normalizedEmail = normalizeEmail(email);

    if (name.trim().length < 2 || name.trim().length > 60 || !NAME_RE.test(name.trim())) {
      return sendError(res, 400, "INVALID_NAME", "Name can only contain letters, not numbers.");
    }

    if (!EMAIL_RE.test(normalizedEmail)) {
      return sendError(res, 400, "INVALID_EMAIL", "Enter a valid email address.");
    }

    if (normalizedEmail.split("@")[0].length < 2) {
      return sendError(
        res,
        400,
        "INVALID_EMAIL",
        "Email must have at least 2 characters before the @."
      );
    }

    if (!PHONE_RE.test(phone.trim()) || isFakePhone(phone)) {
      return sendError(res, 400, "INVALID_PHONE", "Enter a valid mobile number.");
    }

    if (password.length < 8 || !/\d/.test(password)) {
      return sendError(
        res,
        400,
        "WEAK_PASSWORD",
        "Password must contain at least 8 characters and one number."
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);
    let user = await User.findOne({ email: normalizedEmail });

    if (user && user.isVerified) {
      return sendError(res, 409, "EMAIL_EXISTS", "An account with this email already exists.");
    }

    if (user) {
      // Earlier signup was never verified: let them start over
      user.name = name.trim();
      user.phone = phone.trim();
      user.passwordHash = passwordHash;
    } else {
      user = new User({
        name: name.trim(),
        email: normalizedEmail,
        phone: phone.trim(),
        passwordHash,
      });
    }

    await issueOtp(user);

    return res.status(201).json({
      message: "Verification code sent.",
      email: user.email,
    });
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "EMAIL_EXISTS", "An account with this email already exists.");
    }
    return serverError(res, error);
  }
});

// ---------- verify OTP (this is where the login cookie is given) ----------

router.post("/verify-otp", otpLimiter, async (req, res) => {
  try {
    const { email, otp } = req.body || {};

    if (typeof email !== "string" || typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      return sendError(res, 400, "INVALID_INPUT", "Enter the 6-digit code.");
    }

    const user = await User.findOne({ email: normalizeEmail(email) }).select(
      "+otpHash +otpExpires +otpAttempts"
    );

    if (!user || !user.otpHash || !user.otpExpires || user.otpExpires < new Date()) {
      return sendError(res, 400, "OTP_EXPIRED", "This code has expired. Request a new one.");
    }

    if (user.isBlocked) {
      return sendError(res, 403, "ACCOUNT_BLOCKED", "This account is blocked.");
    }

    if (user.otpAttempts >= OTP_MAX_ATTEMPTS) {
      return sendError(
        res,
        429,
        "OTP_LOCKED",
        "Too many incorrect attempts. Request a new code."
      );
    }

    const matches = await bcrypt.compare(otp, user.otpHash);

    if (!matches) {
      user.otpAttempts += 1;
      await user.save();
      return sendError(res, 400, "OTP_INVALID", "That code is not correct. Try again.");
    }

    user.isVerified = true;
    user.otpHash = undefined;
    user.otpExpires = undefined;
    user.otpAttempts = 0;
    await user.save();

    setAuthCookie(res, user);
        notify(user._id, {
      type: "welcome",
      title: "Welcome to MENZO",
      message: "Your account is ready. Use code MENZO20 for 20% off your first order.",
    });

    return res.json({ message: "Email verified.", user: userPayload(user) });
  } catch (error) {
    return serverError(res, error);
  }
});

// ---------- resend OTP ----------

router.post("/resend-otp", otpLimiter, async (req, res) => {
  try {
    const { email } = req.body || {};

    if (typeof email !== "string" || !EMAIL_RE.test(normalizeEmail(email))) {
      return sendError(res, 400, "INVALID_EMAIL", "Enter a valid email address.");
    }

    const user = await User.findOne({ email: normalizeEmail(email) }).select("+otpSentAt");

    // Same answer whether or not the account exists
    if (!user || user.isVerified || user.isBlocked) {
      return res.json({ message: "If this account needs verification, a new code was sent." });
    }

    if (user.otpSentAt && Date.now() - user.otpSentAt.getTime() < OTP_RESEND_MS) {
      return sendError(res, 429, "OTP_COOLDOWN", "Please wait a minute before requesting a new code.");
    }

    await issueOtp(user);

    return res.json({ message: "A new code has been sent." });
  } catch (error) {
    return serverError(res, error);
  }
});

// ---------- login ----------

router.post("/login", loginLimiter, async (req, res) => {
  try {
    const validation = validateBody(schemas.login, req.body);
    if (!validation.success) return sendError(res, 400, "INVALID_INPUT", validation.message);
    const { email, password } = validation.data;

    const user = await User.findOne({
      email: normalizeEmail(email),
    }).select("+passwordHash +otpSentAt");

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return sendError(res, 401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }

    if (user.isBlocked) {
      return sendError(res, 403, "ACCOUNT_BLOCKED", "This account is blocked.");
    }

    if (!user.isVerified) {
      // Send a fresh code unless one was sent in the last minute
      if (!user.otpSentAt || Date.now() - user.otpSentAt.getTime() >= OTP_RESEND_MS) {
        await issueOtp(user);
      }
      return sendError(res, 403, "EMAIL_NOT_VERIFIED", "Verify your email to continue.");
    }

    setAuthCookie(res, user);

    return res.json({
      message: "Login successful.",
      user: userPayload(user),
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// ---------- forgot password ----------

router.post("/forgot-password", forgotLimiter, async (req, res) => {
  try {
    const { email } = req.body || {};

    if (typeof email !== "string" || !EMAIL_RE.test(normalizeEmail(email))) {
      return sendError(res, 400, "INVALID_EMAIL", "Enter a valid email address.");
    }

    const user = await User.findOne({ email: normalizeEmail(email) });

    if (user && !user.isBlocked) {
      const token = crypto.randomBytes(32).toString("hex");
      user.resetTokenHash = sha256(token);
      user.resetTokenExpires = new Date(Date.now() + RESET_EXPIRY_MS);
      await user.save();

      const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";

      try {
        await sendResetEmail(user.email, user.name, `${clientUrl}/reset-password/${token}`);
      } catch (mailError) {
        console.error("Reset email failed:", mailError.message);
      }
    }

    // Same answer whether or not the account exists
    return res.json({
      message: "If an account exists for this email, a reset link has been sent.",
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// ---------- reset password ----------

router.post("/reset-password", resetLimiter, async (req, res) => {
  try {
    const { token, password } = req.body || {};

    if (typeof token !== "string" || !token || typeof password !== "string") {
      return sendError(res, 400, "INVALID_INPUT", "Token and new password are required.");
    }

    const strong =
      password.length >= 8 && /[A-Z]/.test(password) && /[0-9]|[^A-Za-z0-9]/.test(password);

    if (!strong) {
      return sendError(
        res,
        400,
        "WEAK_PASSWORD",
        "Password needs 8+ characters, one uppercase letter, and one number or symbol."
      );
    }

    const user = await User.findOne({
      resetTokenHash: sha256(token),
      resetTokenExpires: { $gt: new Date() },
    });

    if (!user) {
      return sendError(res, 400, "INVALID_TOKEN", "This link is invalid or has expired.");
    }

    user.passwordHash = await bcrypt.hash(password, 12);
    user.resetTokenHash = undefined;
    user.resetTokenExpires = undefined;
    user.isVerified = true; // they proved they own the email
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
// ---------- sign in with Google (two steps) ----------

// A password nobody knows: Google accounts sign in with Google until they set a password
const unusablePasswordHash = () =>
  bcrypt.hash(crypto.randomBytes(32).toString("hex"), 12);

// Step 1: check the Google code and tell the browser who it is. Nobody is signed in yet.
router.post("/google/start", googleLimiter, async (req, res) => {
  try {
    const { code } = req.body || {};

    if (typeof code !== "string" || !code || code.length > 2000) {
      return sendError(res, 400, "INVALID_INPUT", "Google sign-in failed. Try again.");
    }

    let profile;
    try {
      const { tokens } = await googleClient.getToken(code);
      const ticket = await googleClient.verifyIdToken({
        idToken: tokens.id_token,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      profile = ticket.getPayload();
    } catch (googleError) {
      console.error("Google sign-in failed:", googleError.message);
      return sendError(res, 401, "GOOGLE_FAILED", "Google sign-in failed. Try again.");
    }

    if (!profile?.email || profile.email_verified !== true) {
      return sendError(res, 401, "GOOGLE_EMAIL", "Your Google email address is not verified.");
    }

    const email = profile.email.toLowerCase();
    const name = (profile.name || email.split("@")[0]).trim().slice(0, 60);
    const picture = typeof profile.picture === "string" ? profile.picture : "";

    const existing = await User.findOne({ email });

    if (existing?.isBlocked) {
      return sendError(res, 403, "ACCOUNT_BLOCKED", "This account is blocked.");
    }

    if (existing?.googleId && existing.googleId !== profile.sub) {
      return sendError(
        res,
        409,
        "GOOGLE_MISMATCH",
        "This email is linked to a different Google account."
      );
    }

    // Short-lived proof that Google confirmed this person. It is not a login by itself.
    const ticket = jwt.sign(
      { scope: "google-confirm", gid: profile.sub, email, name },
      process.env.JWT_SECRET,
      { expiresIn: "5m" }
    );

    return res.json({ ticket, profile: { name, email, picture } });
  } catch (error) {
    return serverError(res, error);
  }
});

// Step 2: the user pressed "Continue as ...", so sign them in
router.post("/google/confirm", googleLimiter, async (req, res) => {
  try {
    const { ticket } = req.body || {};

    if (typeof ticket !== "string" || !ticket) {
      return sendError(res, 400, "INVALID_INPUT", "Google sign-in failed. Try again.");
    }

    let data;
    try {
      data = jwt.verify(ticket, process.env.JWT_SECRET);
    } catch {
      return sendError(res, 401, "TICKET_EXPIRED", "This sign-in has expired. Go back and try again.");
    }

    if (data.scope !== "google-confirm" || !data.gid || !data.email) {
      return sendError(res, 401, "TICKET_INVALID", "Google sign-in failed. Try again.");
    }

    let user = await User.findOne({ email: data.email });
    let isNew = false;

    if (user) {
      if (user.isBlocked) {
        return sendError(res, 403, "ACCOUNT_BLOCKED", "This account is blocked.");
      }

      if (user.googleId && user.googleId !== data.gid) {
        return sendError(
          res,
          409,
          "GOOGLE_MISMATCH",
          "This email is linked to a different Google account."
        );
      }

      user.googleId = data.gid;

      if (!user.isVerified) {
        // Google has proven the email, so drop any password set before that
        user.isVerified = true;
        user.passwordHash = await unusablePasswordHash();
      }

      await user.save();
    } else {
      user = await User.create({
        name: data.name,
        email: data.email,
        googleId: data.gid,
        passwordHash: await unusablePasswordHash(),
        isVerified: true,
      });
      isNew = true;
    }

    setAuthCookie(res, user);

    if (isNew) {
      notify(user._id, {
        type: "welcome",
        title: "Welcome to MENZO",
        message: "Your account is ready. Use code MENZO20 for 20% off your first order.",
      });
    }

    return res.json({ message: "Login successful.", user: userPayload(user) });
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "EMAIL_EXISTS", "An account with this email already exists.");
    }
    return serverError(res, error);
  }
});

// ---------- current user ----------
router.post("/logout", (req, res) => {
  res.clearCookie("authToken", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
  });
  res.json({ message: "Logged out." });
});
router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
