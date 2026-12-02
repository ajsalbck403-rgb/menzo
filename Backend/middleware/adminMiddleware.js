const jwt = require("jsonwebtoken");
const User = require("../models/userModel");

const requireAdmin = async (req, res, next) => {
  try {
    const token = req.cookies?.adminToken;
    if (!token) {
      return res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Please sign in." },
      });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload.scope !== "admin") {
      return res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Please sign in." },
      });
    }

    const user = await User.findById(payload.sub);
    if (!user || user.role !== "admin" || user.isBlocked) {
      return res.status(403).json({
        error: { code: "FORBIDDEN", message: "Admin access required." },
      });
    }

    req.admin = user;
    next();
  } catch {
    return res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "Session expired. Sign in again." },
    });
  }
};

module.exports = requireAdmin;