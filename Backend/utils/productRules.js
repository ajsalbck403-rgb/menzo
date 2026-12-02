const Category = require("../models/categoryModel");

// One place that decides what customers are allowed to see and buy.
// The product list, product page, wishlist and (next) cart all use these rules.

const MAX_PER_ORDER = 5; // most units of one product in a single order
const AVAILABLE_SIZES = ["S", "M", "L"];

// This store offers the same three sizes for every clothing product. The
// fallback also keeps older product records usable after the catalog update.
const getProductSizes = (product) => {
  return AVAILABLE_SIZES;
};
const normalizeSize = (size) => String(size || "").trim().toUpperCase();
const getVariants = (product) => {
  if (Array.isArray(product?.variants) && product.variants.length) return product.variants.map((variant) => {
    const plain = typeof variant?.toObject === "function" ? variant.toObject({ flattenMaps: true }) : variant;
    return { ...plain, _id: String(variant._id), size: normalizeSize(variant.size), color: String(variant.color || ""), stock: Number(variant.stock || 0), attributes: plain.attributes || {} };
  });
  const sizes = getProductSizes(product);
  const total = Number(product?.stock || 0);
  const each = sizes.length ? Math.floor(total / sizes.length) : 0;
  let remainder = sizes.length ? total % sizes.length : 0;
  return sizes.map((size) => ({ _id: size, size, color: "", attributes: {}, stock: each + (remainder-- > 0 ? 1 : 0) }));
};
const getVariantById = (product, variantId, size = "", color = "") => getVariants(product).find((variant) => variant._id === String(variantId || "")) || getVariants(product).find((variant) => variant.size === normalizeSize(size) && variant.color === String(color || ""));

const getActiveCategoryIds = () => Category.find({ isDeleted: false }).distinct("_id");

// A product is visible to customers only when it is published, not deleted,
// in stock, and its category has not been deleted.
const visibleProductFilter = async () => ({
  isDeleted: false,
  isPublished: true,
  stock: { $gt: 0 },
  category: { $in: await getActiveCategoryIds() },
});

module.exports = { MAX_PER_ORDER, AVAILABLE_SIZES, getProductSizes, getVariants, getVariantById, normalizeSize, getActiveCategoryIds, visibleProductFilter };
