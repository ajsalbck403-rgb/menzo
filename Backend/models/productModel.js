const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    highlights: { type: [String], default: [] },
    sizes: { type: [{ type: String, enum: ["S", "M", "L"] }], default: [] },
    colors: { type: [String], default: [] },
    variants: [{
      _id: { type: String, required: true },
      size: { type: String, enum: ["", "S", "M", "L"], default: "" },
      color: { type: String, default: "" },
      attributes: { type: Map, of: String, default: {} },
      stock: { type: Number, required: true, min: 0, default: 0 },
    }],
    price: { type: Number, required: true, min: 0 },
    discountPrice: { type: Number, min: 0, default: null },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
    stock: { type: Number, required: true, min: 0, default: 0 },
    images: { type: [String], default: [] }, // first image is the cover
    isPublished: { type: Boolean, default: true },
    // Soft delete: the record is kept but hidden everywhere
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

productSchema.index({ isDeleted: 1, createdAt: -1 });
productSchema.index({ category: 1, isDeleted: 1, isPublished: 1 });

module.exports = mongoose.model("Product", productSchema);
