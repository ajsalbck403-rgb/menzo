const express = require("express");
const mongoose = require("mongoose");
const Cart = require("../models/cartModel");
const Product = require("../models/productModel");
const Wishlist = require("../models/wishlistModel");
const requireAuth = require("../middleware/authMiddleware");
const { MAX_PER_ORDER, getProductSizes, getVariants, getVariantById, normalizeSize } = require("../utils/productRules");
const { schemas, validateBody } = require("../validators/requestValidation");

const router = express.Router();
router.use(requireAuth);

const MAX_DIFFERENT_PRODUCTS = 20;

const getUserId = (req) => req.user._id || req.user.id;

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const serverError = (res, error) => {
  console.error(error);
  return sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
};

const roundMoney = (n) => Math.round(n * 100) / 100;

const isValidQuantity = (q) => Number.isInteger(q) && q >= 1 && q <= MAX_PER_ORDER;

// Can a customer buy this product right now?
const isAvailable = (p) =>
  p && !p.isDeleted && p.isPublished && p.stock > 0 && p.category && !p.category.isDeleted;

const findProduct = (productId) =>
  Product.findOne({ _id: productId, isDeleted: false, isPublished: true }).populate(
    "category",
    "isDeleted"
  );

// Builds the cart from the CURRENT product data (price, stock, availability).
// Used by the cart page and again at checkout, so nothing old is ever trusted.
async function buildCart(userId) {
  const cart = await Cart.findOne({ user: userId }).populate({
    path: "items.product",
    populate: { path: "category", select: "name isDeleted" },
  });

  const items = (cart?.items || [])
    .filter((item) => item.product)
    .map((item) => {
      const p = item.product;
      const available = isAvailable(p);

      let issue = "";
      if (!available) issue = "This product is no longer available.";
      else if (!getVariantById(p, item.variantId, item.size, item.color)?.stock || item.quantity > getVariantById(p, item.variantId, item.size, item.color)?.stock) issue = "This variant is out of stock or no longer available.";
      else if (item.quantity > MAX_PER_ORDER) issue = `You can buy up to ${MAX_PER_ORDER} of this product.`;

      const unitPrice = p.discountPrice ?? p.price;

      return {
        id: p._id,
        size: normalizeSize(item.size),
        color: item.color || "",
        variantId: item.variantId || item.size || "",
        name: p.name,
        image: p.images[0] || "",
        price: p.price,
        discountPrice: p.discountPrice,
        unitPrice,
        quantity: item.quantity,
        lineTotal: roundMoney(unitPrice * item.quantity),
        stock: getVariantById(p, item.variantId, item.size, item.color)?.stock || 0,
        available,
        issue,
        valid: !issue,
      };
    });

  const validItems = items.filter((i) => i.valid);

  return {
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    total: roundMoney(validItems.reduce((sum, i) => sum + i.lineTotal, 0)),
    maxPerOrder: MAX_PER_ORDER,
    hasIssues: items.some((i) => !i.valid),
    canCheckout: items.length > 0 && items.every((i) => i.valid),
  };
}

// GET /api/cart/count  (the number on the bag icon)
router.get("/count", async (req, res) => {
  try {
    const cart = await Cart.findOne({ user: getUserId(req) });
    const count = (cart?.items || []).reduce((sum, i) => sum + i.quantity, 0);
    return res.json({ count });
  } catch (error) {
    return serverError(res, error);
  }
});

// GET /api/cart
router.get("/", async (req, res) => {
  try {
    return res.json(await buildCart(getUserId(req)));
  } catch (error) {
    return serverError(res, error);
  }
});

// POST /api/cart/items   body: { productId, quantity }
router.post("/items", async (req, res) => {
  try {
    const validation = validateBody(schemas.cartAdd, req.body);
    if (!validation.success) return sendError(res, 400, "INVALID_INPUT", validation.message);
    const { productId, quantity, variantId } = validation.data;

    if (!isValidQuantity(quantity)) {
      return sendError(res, 400, "INVALID_QUANTITY", `Quantity must be a whole number from 1 to ${MAX_PER_ORDER}.`);
    }

    const product = await findProduct(productId);
    if (!isAvailable(product)) {
      return sendError(res, 409, "NOT_AVAILABLE", "This product is not available right now.");
    }
    const variant = getVariantById(product, variantId);
    if (!variant) return sendError(res, 400, "INVALID_VARIANT", "Choose an available product variant.");

    const userId = getUserId(req);
    const cart = await Cart.findOne({ user: userId });
    const existing = cart?.items.find((i) => i.product.equals(product._id) && (i.variantId || i.size || "") === variantId);

    if (!existing && (cart?.items.length || 0) >= MAX_DIFFERENT_PRODUCTS) {
      return sendError(res, 400, "CART_FULL", `Your cart can hold up to ${MAX_DIFFERENT_PRODUCTS} different products.`);
    }

    const newQuantity = (existing?.quantity || 0) + quantity;

    if (newQuantity > MAX_PER_ORDER) {
      const message = existing
        ? `You already have ${existing.quantity} in your cart. The limit is ${MAX_PER_ORDER} per product.`
        : `You can buy up to ${MAX_PER_ORDER} of this product.`;
      return sendError(res, 400, "MAX_QUANTITY", message);
    }
    if (newQuantity > variant.stock) {
      return sendError(res, 400, "OUT_OF_STOCK", `Only ${variant.stock} left for this variant.`);
    }

    if (existing) {
      const existingIndex = cart.items.findIndex((i) => i.product.equals(product._id) && (i.variantId || i.size || "") === variantId);
      cart.items[existingIndex].quantity = newQuantity;
      await cart.save();
    } else {
      await Cart.updateOne(
        { user: userId },
        { $push: { items: { product: product._id, size: variant.size, color: variant.color, variantId, quantity: newQuantity } } },
        { upsert: true }
      );
    }

    // Once a product is in the cart it no longer belongs on the wishlist
    await Wishlist.updateOne({ user: userId }, {
      $pull: { products: product._id, selections: { product: product._id } },
    });

    return res.status(201).json({ message: "Added to cart." });
  } catch (error) {
    return serverError(res, error);
  }
});

// PATCH /api/cart/items/:productId   body: { quantity }
router.patch("/items/:productId", async (req, res) => {
  try {
    const { productId } = req.params;
    const validation = validateBody(schemas.cartQuantity, req.body);
    if (!validation.success) return sendError(res, 400, "INVALID_QUANTITY", validation.message);
    const { quantity } = validation.data;
    const variantId = String(req.query.variantId || "");

    if (!mongoose.isValidObjectId(productId)) {
      return sendError(res, 404, "NOT_FOUND", "Product not found in your cart.");
    }
    if (!isValidQuantity(quantity)) {
      return sendError(res, 400, "INVALID_QUANTITY", `Quantity must be a whole number from 1 to ${MAX_PER_ORDER}.`);
    }

    const userId = getUserId(req);
    const cart = await Cart.findOne({ user: userId });
    const itemIndex = cart?.items.findIndex((i) => i.product.equals(productId) && (i.variantId || i.size || "") === variantId) ?? -1;
    if (itemIndex < 0) {
      return sendError(res, 404, "NOT_FOUND", "Product not found in your cart.");
    }

    const product = await findProduct(productId);
    if (!isAvailable(product)) {
      return sendError(res, 409, "NOT_AVAILABLE", "This product is no longer available. Remove it from your cart.");
    }
    const variant = getVariantById(product, variantId);
    if (!variant || quantity > variant.stock) return sendError(res, 400, "OUT_OF_STOCK", "That variant is no longer available in the requested quantity.");

    cart.items[itemIndex].quantity = quantity;
    await cart.save();

    return res.json({ message: "Quantity updated." });
  } catch (error) {
    return serverError(res, error);
  }
});

// DELETE /api/cart/items/:productId
router.delete("/items/:productId", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.productId)) {
      return sendError(res, 404, "NOT_FOUND", "Product not found in your cart.");
    }

    const variantId = typeof req.query.variantId === "string" ? req.query.variantId : "";
    const cart = await Cart.findOne({ user: getUserId(req) });
    if (cart) {
      cart.items = cart.items.filter((item) => !(item.product.equals(req.params.productId) && (item.variantId || item.size || "") === variantId));
      await cart.save();
    }

    return res.json({ message: "Removed from cart." });
  } catch (error) {
    return serverError(res, error);
  }
});

// POST /api/cart/checkout-check
// Checkout never trusts what the page showed. It rebuilds the cart from the
// database, so price and stock are checked again at this moment.
router.post("/checkout-check", async (req, res) => {
  try {
    const cart = await buildCart(getUserId(req));

    if (cart.items.length === 0) {
      return sendError(res, 400, "CART_EMPTY", "Your cart is empty.");
    }
    if (!cart.canCheckout) {
      return sendError(res, 409, "CART_INVALID", "Some items need your attention before you can check out.");
    }

    return res.json({ ok: true, total: cart.total, itemCount: cart.itemCount, items: cart.items });
  } catch (error) {
    return serverError(res, error);
  }
});

module.exports = router;
