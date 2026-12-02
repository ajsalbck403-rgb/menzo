const mongoose = require("mongoose");

const wishlistSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    products: [{ type: mongoose.Schema.Types.ObjectId, ref: "Product" }],
    selections: [{
      _id: false,
      product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
      size: { type: String, enum: ["", "S", "M", "L"], default: "" },
    }],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Wishlist", wishlistSchema);
