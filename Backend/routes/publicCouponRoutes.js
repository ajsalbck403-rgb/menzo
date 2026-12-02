const express = require("express");
const controller = require("../controllers/publicCouponController");
const router = express.Router();
router.get("/featured", controller.featured);

module.exports = router;
