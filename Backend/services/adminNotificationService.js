const mongoose = require("mongoose");
const AdminNotification = require("../models/adminNotificationModel");

async function createAdminNotification(notification) {
  return AdminNotification.findOneAndUpdate(
    { eventKey: notification.eventKey },
    { $setOnInsert: notification },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}

async function listForAdmin(adminId) {
  const [items, unreadCount] = await Promise.all([
    AdminNotification.find().sort({ createdAt: -1 }).limit(50).lean(),
    AdminNotification.countDocuments({ readBy: { $ne: adminId } }),
  ]);
  return { notifications: items.map((item) => ({ ...item, isRead: item.readBy.some((id) => String(id) === String(adminId)) })), unreadCount };
}

async function markAllRead(adminId) {
  await AdminNotification.updateMany({ readBy: { $ne: adminId } }, { $addToSet: { readBy: adminId } });
}

async function markRead(adminId, notificationId) {
  if (!mongoose.isValidObjectId(notificationId)) return null;
  return AdminNotification.findOneAndUpdate({ _id: notificationId }, { $addToSet: { readBy: adminId } }, { new: true });
}

module.exports = { createAdminNotification, listForAdmin, markAllRead, markRead };
