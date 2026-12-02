const mongoose = require("mongoose");
const Notification = require("../models/notificationModel");

async function listForUser(userId) {
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ user: userId }).sort({ createdAt: -1 }).limit(20),
    Notification.countDocuments({ user: userId, isRead: false }),
  ]);
  return { notifications, unreadCount };
}

async function markAllRead(userId) {
  await Notification.updateMany({ user: userId, isRead: false }, { isRead: true });
}

async function markRead(userId, notificationId) {
  if (!mongoose.isValidObjectId(notificationId)) return null;
  return Notification.findOneAndUpdate({ _id: notificationId, user: userId }, { isRead: true });
}

module.exports = { listForUser, markAllRead, markRead };
