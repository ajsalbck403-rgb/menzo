const service = require("../services/notificationService");

const userId = (req) => req.user._id || req.user.id;

function handleError(res, error) {
  console.error("Notification request failed:", error);
  return res.status(500).json({ error: { code: "SERVER_ERROR", message: "Could not process notifications right now." } });
}

async function list(req, res) {
  try { return res.json(await service.listForUser(userId(req))); }
  catch (error) { return handleError(res, error); }
}

async function markAllRead(req, res) {
  try {
    await service.markAllRead(userId(req));
    return res.json({ unreadCount: 0 });
  } catch (error) { return handleError(res, error); }
}

async function markRead(req, res) {
  try {
    const notification = await service.markRead(userId(req), req.params.id);
    return notification
      ? res.json({ message: "Marked as read." })
      : res.status(404).json({ error: { code: "NOT_FOUND", message: "Notification not found." } });
  } catch (error) { return handleError(res, error); }
}

module.exports = { list, markAllRead, markRead };
