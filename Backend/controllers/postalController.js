const { lookupPostalCode } = require("../services/postalService");

async function lookup(req, res, next) {
  const { pincode } = req.params;
  if (!/^\d{6}$/.test(pincode)) return res.status(400).json({ error: { message: "Enter a valid 6-digit PIN code." } });
  try {
    const result = await lookupPostalCode(pincode);
    if (!result) return res.status(404).json({ error: { message: "PIN code not found." } });
    return res.json(result);
  } catch (error) {
    console.error("Postal PIN lookup failed:", error.message);
    error.status = 502;
    error.publicMessage = "Could not look up this PIN code right now.";
    return next(error);
  }
}

module.exports = { lookup };
