const mongoose = require("mongoose");

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    // Soft delete: the category stays in the database but is hidden everywhere
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Names are unique (ignoring upper/lower case) among categories that are not deleted,
// so a deleted category's name can be used again.
categorySchema.index(
  { name: 1 },
  {
    unique: true,
    collation: { locale: "en", strength: 2 },
    partialFilterExpression: { isDeleted: false },
  }
);
categorySchema.index({ createdAt: -1 });

module.exports = mongoose.model("Category", categorySchema);
