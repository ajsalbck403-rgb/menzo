const service = require("../services/adminNotificationService");

function handleError(res, error) {
  console.error("Admin notification request failed:", error);
  return res.status(500).json({ error: { code: "SERVER_ERROR", message: "Could not load admin notifications." } });
}

async function list(req, res) {
  try { return res.json(await service.listForAdmin(req.admin._id)); }
  catch (error) { return handleError(res, error); }
}

async function markAllRead(req, res) {
  try {
    await service.markAllRead(req.admin._id);
    return res.json({ unreadCount: 0 });
  } catch (error) { return handleError(res, error); }
}

async function markRead(req, res) {
  try {
    const notification = await service.markRead(req.admin._id, req.params.id);
    return notification
      ? res.json({ message: "Marked as read." })
      : res.status(404).json({ error: { code: "NOT_FOUND", message: "Notification not found." } });
  } catch (error) { return handleError(res, error); }
}

module.exports = { list, markAllRead, markRead };
