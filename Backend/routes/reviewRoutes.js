const express = require("express");
const requireAuth = require("../middleware/authMiddleware");
const requireAdmin = require("../middleware/adminMiddleware");
const controller = require("../controllers/reviewController");

const router = express.Router();
router.get("/product/:productId", controller.productReviews);
router.post("/", requireAuth, controller.create);
router.get("/list", requireAdmin, controller.list);
router.patch("/:id", requireAdmin, controller.moderate);
router.delete("/:id", requireAdmin, controller.remove);

module.exports = router;
