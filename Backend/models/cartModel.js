const mongoose = require("mongoose");

// The cart only remembers WHICH products and HOW MANY.
// Prices and stock are never stored here: they are read from the product
// every time, so the cart can never be used to change a price.
const cartSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    items: [
      {
        _id: false,
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        size: { type: String, enum: ["", "S", "M", "L"], default: "" },
        color: { type: String, default: "" },
        variantId: { type: String, default: "" },
        quantity: { type: Number, required: true, min: 1 },
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Cart", cartSchema);
