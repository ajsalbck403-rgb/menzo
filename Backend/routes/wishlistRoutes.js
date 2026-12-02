const express = require("express");
const mongoose = require("mongoose");
const Wishlist = require("../models/wishlistModel");
const Product = require("../models/productModel");
const requireAuth = require("../middleware/authMiddleware");
const { getProductSizes, getVariants, normalizeSize } = require("../utils/productRules");

const router = express.Router();
router.use(requireAuth);

const MAX_ITEMS = 100;

const getUserId = (req) => req.user._id || req.user.id;

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const serverError = (res, error) => {
  console.error(error);
  return sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
};

// Can the customer buy this right now?
const isAvailable = (p) =>
  !p.isDeleted && p.isPublished && p.stock > 0 && p.category && !p.category.isDeleted;

// GET /api/wishlist/ids   (just the ids, used to fill the hearts)
router.get("/ids", async (req, res) => {
  try {
    const list = await Wishlist.findOne({ user: getUserId(req) });
    return res.json({ ids: (list?.products || []).map(String) });
  } catch (error) {
    return serverError(res, error);
  }
});

// GET /api/wishlist
router.get("/", async (req, res) => {
  try {
    const list = await Wishlist.findOne({ user: getUserId(req) }).populate({
      path: "products",
      populate: { path: "category", select: "name isDeleted" },
    });

    // Deleted products disappear. Others stay, marked available or not.
    const items = (list?.products || [])
      .filter((p) => p && !p.isDeleted)
      .map((p) => ({
        id: p._id,
        name: p.name,
        price: p.price,
        discountPrice: p.discountPrice,
        finalPrice: p.discountPrice ?? p.price,
        image: p.images[0] || "",
        category: p.category?.name ? { id: p.category._id, name: p.category.name } : null,
        stock: p.stock,
        available: isAvailable(p),
        size: (list?.selections || []).find((selection) => selection.product.equals(p._id))?.size || "",
        sizes: getProductSizes(p),
        variants: getVariants(p),
      }));

    return res.json({ items });
  } catch (error) {
    return serverError(res, error);
  }
});

// POST /api/wishlist   body: { productId }
router.post("/", async (req, res) => {
  try {
    const { productId } = req.body || {};
    const size = normalizeSize(req.body?.size);
    if (typeof productId !== "string" || !mongoose.isValidObjectId(productId)) {
      return sendError(res, 400, "INVALID_INPUT", "Choose a product.");
    }

    const product = await Product.findOne({
      _id: productId,
      isDeleted: false,
      isPublished: true,
    }).populate("category", "isDeleted");

    if (!product || !product.category || product.category.isDeleted) {
      return sendError(res, 404, "NOT_AVAILABLE", "This product is not available.");
    }
    if (!getProductSizes(product).includes(size)) {
      return sendError(res, 400, "INVALID_SIZE", "Choose an available size: S, M, or L.");
    }

    const userId = getUserId(req);
    let wishlist = await Wishlist.findOne({ user: userId });
    if (wishlist && wishlist.products.length >= MAX_ITEMS && !wishlist.products.some((id) => id.equals(product._id))) {
      return sendError(res, 400, "WISHLIST_FULL", `Your wishlist can hold up to ${MAX_ITEMS} items.`);
    }
    if (!wishlist) wishlist = new Wishlist({ user: userId, products: [], selections: [] });
    if (!wishlist.products.some((id) => id.equals(product._id))) wishlist.products.push(product._id);
    const selection = wishlist.selections.find((item) => item.product.equals(product._id));
    if (selection) selection.size = size;
    else wishlist.selections.push({ product: product._id, size });
    await wishlist.save();

    return res.status(201).json({ message: "Added to wishlist." });
  } catch (error) {
    return serverError(res, error);
  }
});

// DELETE /api/wishlist/:productId
router.delete("/:productId", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.productId)) {
      return sendError(res, 404, "NOT_FOUND", "Product not found.");
    }

    await Wishlist.updateOne(
      { user: getUserId(req) },
      { $pull: { products: req.params.productId, selections: { product: req.params.productId } } }
    );

    return res.json({ message: "Removed from wishlist." });
  } catch (error) {
    return serverError(res, error);
  }
});

module.exports = router;
