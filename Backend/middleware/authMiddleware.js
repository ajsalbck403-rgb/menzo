const jwt = require("jsonwebtoken");
const User = require("../models/userModel");

async function requireAuth(req, res, next) {
  const token = req.cookies?.authToken;

  if (!token) {
    return res.status(401).json({
      error: { code: "UNAUTHENTICATED", message: "Please log in." },
    });
  }

  let payload;

  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({
      error: { code: "INVALID_TOKEN", message: "Please log in again." },
    });
  }

  try {
    const user = await User.findById(payload.sub).select(
      "name email role isBlocked"
    );

    if (!user) {
      return res.status(401).json({
        error: { code: "USER_NOT_FOUND", message: "Please log in again." },
      });
    }

    if (user.isBlocked) {
      return res.status(403).json({
        error: { code: "ACCOUNT_BLOCKED", message: "This account is blocked." },
      });
    }

    req.user = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    };

    next();
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: { code: "SERVER_ERROR", message: "Something went wrong." },
    });
  }
}

module.exports = requireAuth;