const express = require("express");
const requireAdmin = require("../middleware/adminMiddleware");
const controller = require("../controllers/adminNotificationController");

const router = express.Router();
router.use(requireAdmin);
router.get("/", controller.list);
router.patch("/read-all", controller.markAllRead);
router.patch("/:id/read", controller.markRead);

module.exports = router;
