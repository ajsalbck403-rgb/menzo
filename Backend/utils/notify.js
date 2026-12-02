const Notification = require("../models/notificationModel");

// Never throws: a failed notification must not break login, password change, etc.
async function notify(userId, { type = "general", title, message }) {
  try {
    await Notification.create({ user: userId, type, title, message });
  } catch (error) {
    console.error("Notification failed:", error.message);
  }
}

module.exports = notify;