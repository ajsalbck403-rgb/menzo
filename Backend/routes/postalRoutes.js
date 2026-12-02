const express = require("express");
const controller = require("../controllers/postalController");

const router = express.Router();
router.get("/pincode/:pincode", controller.lookup);

module.exports = router;
