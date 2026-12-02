const express = require("express");
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const StockMovement = require("../models/stockMovementModel");
const requireAdmin = require("../middleware/adminMiddleware");
const { getProductSizes, getVariants } = require("../utils/productRules");
const { schemas, validateBody } = require("../validators/requestValidation");
const { isCloudinaryConfigured } = require("../config/cloudinary");

const router = express.Router();
router.use(requireAdmin);

const IMAGE_RE = /^\/uploads\/products\/[a-f0-9]{32}\.(jpg|png)$/;
const MAX_IMAGES = 8;
const MAX_HIGHLIGHTS = 8;

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const serverError = (res, error) => {
  console.error(error);
  return sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const productPayload = (p) => ({
  id: p._id,
  name: p.name,
  description: p.description,
  highlights: p.highlights,
  sizes: getProductSizes(p),
  variants: getVariants(p),
  price: p.price,
  discountPrice: p.discountPrice,
  stock: p.stock,
  images: p.images,
  isPublished: p.isPublished,
  category: p.category?.name
    ? { id: p.category._id, name: p.category.name, isDeleted: p.category.isDeleted }
    : null,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
});

const withCategory = (query) => query.populate("category", "name isDeleted");

const imageExists = async (url) => {
  if (isCloudinaryImage(url)) return true;
  if (!IMAGE_RE.test(url)) return false;
  try {
    await fs.promises.access(path.join(__dirname, "..", url));
    return true;
  } catch {
    return false;
  }
};

function isCloudinaryImage(value) {
  if (!isCloudinaryConfigured() || typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" &&
      parsed.hostname === "res.cloudinary.com" &&
      parsed.pathname.startsWith(`/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/`);
  } catch {
    return false;
  }
}

const isValidImageUrl = (value) => IMAGE_RE.test(value) || isCloudinaryImage(value);

const roundMoney = (n) => Math.round(n * 100) / 100;

// Checks the whole request body on the server. Returns { data } or { error }.
async function readProduct(body = {}) {
  const validation = validateBody(schemas.product, body);
  if (!validation.success) return { error: validation.message };
  body = validation.data;
  const { name, description, highlights = [], sizes = [], variants = [], price, discountPrice, category, stock, images, isPublished } = body;

  const cleanName = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (cleanName.length < 2 || cleanName.length > 120) {
    return { error: "Product name must be 2 to 120 characters." };
  }

  const cleanDescription = typeof description === "string" ? description.trim() : "";
  if (cleanDescription.length < 10 || cleanDescription.length > 2000) {
    return { error: "Description must be 10 to 2000 characters." };
  }

  if (!Array.isArray(highlights) || highlights.length > MAX_HIGHLIGHTS) {
    return { error: `Add up to ${MAX_HIGHLIGHTS} highlights.` };
  }
  const cleanHighlights = [];
  for (const h of highlights) {
    const text = typeof h === "string" ? h.trim() : "";
    if (!text) continue;
    if (text.length > 120) return { error: "Each highlight can be up to 120 characters." };
    cleanHighlights.push(text);
  }

  if (!Array.isArray(sizes) || sizes.length > 3 || sizes.some((size) => !["S", "M", "L"].includes(size))) {
    return { error: "Choose valid product sizes: S, M, or L." };
  }

  const priceNum = Number(price);
  if (!Number.isFinite(priceNum) || priceNum <= 0 || priceNum > 1000000) {
    return { error: "Enter a valid price." };
  }

  let discountNum = null;
  if (discountPrice !== undefined && discountPrice !== null && discountPrice !== "") {
    discountNum = Number(discountPrice);
    if (!Number.isFinite(discountNum) || discountNum <= 0 || discountNum >= priceNum) {
      return { error: "Discount price must be more than 0 and lower than the price." };
    }
  }

  if (typeof category !== "string" || !mongoose.isValidObjectId(category)) {
    return { error: "Choose a category." };
  }
  const categoryDoc = await Category.exists({ _id: category, isDeleted: false });
  if (!categoryDoc) return { error: "That category does not exist." };

  const stockNum = Number(stock);
  if (!Number.isInteger(stockNum) || stockNum < 0 || stockNum > 100000) {
    return { error: "Stock must be a whole number from 0 to 100000." };
  }

  if (!Array.isArray(variants)) return { error: "Enter stock for each product variant." };
  const cleanVariants = variants.map((variant) => ({
    _id: String(variant?._id || variant?.variantId || `${variant?.size || "one"}-${variant?.color || "default"}`).trim(),
    size: String(variant?.size || "").trim().toUpperCase(),
    color: String(variant?.color || "").trim().slice(0, 60),
    attributes: variant?.attributes && typeof variant.attributes === "object" ? variant.attributes : {},
    stock: Number(variant?.stock),
  }));
  if (!cleanVariants.length) cleanVariants.push({ _id: "one-size", size: "", color: "", attributes: {}, stock: stockNum });
  if (cleanVariants.some((variant) => !variant._id || !["", "S", "M", "L"].includes(variant.size) || !Number.isInteger(variant.stock) || variant.stock < 0 || variant.stock > 100000)) return { error: "Each variant needs a valid size and whole stock quantity." };
  if (new Set(cleanVariants.map((variant) => variant._id)).size !== cleanVariants.length) return { error: "Variant IDs must be unique." };
  if (new Set(cleanVariants.map((variant) => `${variant.size.toUpperCase()}|${variant.color.toLowerCase()}`)).size !== cleanVariants.length) return { error: "Each size and color combination can only be added once." };
  if (cleanVariants.reduce((sum, variant) => sum + variant.stock, 0) !== stockNum) return { error: "Total stock must equal the sum of variant stock." };
  if (sizes.some((size) => !cleanVariants.some((variant) => variant.size === size))) return { error: "Add a stock quantity for every selected size." };

  if (!Array.isArray(images) || images.length < 1 || images.length > MAX_IMAGES) {
    return { error: `Add 1 to ${MAX_IMAGES} images.` };
  }
  if (new Set(images).size !== images.length || !images.every((i) => typeof i === "string" && isValidImageUrl(i))) {
    return { error: "One of the images is not valid. Upload it again." };
  }
  for (const url of images) {
    if (!(await imageExists(url))) return { error: "One of the images is missing. Upload it again." };
  }

  if (isPublished !== undefined && typeof isPublished !== "boolean") {
    return { error: "Published must be true or false." };
  }

  return {
    data: {
      name: cleanName,
      description: cleanDescription,
      highlights: cleanHighlights,
      sizes: [...new Set(sizes)],
      variants: cleanVariants,
      price: roundMoney(priceNum),
      discountPrice: discountNum === null ? null : roundMoney(discountNum),
      category,
      stock: stockNum,
      images,
      isPublished: isPublished ?? true,
    },
  };
}

// GET /api/admin/products?search=&category=&status=&page=&limit=
router.get("/", async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 8, 1), 50);

    const base = { isDeleted: false };
    const filter = { ...base };

    const search =
      typeof req.query.search === "string" ? req.query.search.trim().slice(0, 60) : "";
    if (search) filter.name = new RegExp(escapeRegex(search), "i");

    if (typeof req.query.category === "string" && mongoose.isValidObjectId(req.query.category)) {
      filter.category = req.query.category;
    }

    if (req.query.status === "published") filter.isPublished = true;
    else if (req.query.status === "unpublished") filter.isPublished = false;

    const [items, total, all, published] = await Promise.all([
      withCategory(
        Product.find(filter)
          .sort({ createdAt: -1, _id: -1 }) // latest first
          .skip((page - 1) * limit)
          .limit(limit)
      ),
      Product.countDocuments(filter),
      Product.countDocuments(base),
      Product.countDocuments({ ...base, isPublished: true }),
    ]);

    return res.json({
      items: items.map(productPayload),
      total,
      page,
      limit,
      pages: Math.max(Math.ceil(total / limit), 1),
      counts: { all, published, unpublished: all - published },
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// GET /api/admin/products/:id
router.get("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Product not found.");
    }

    const product = await withCategory(Product.findOne({ _id: req.params.id, isDeleted: false }));
    if (!product) return sendError(res, 404, "NOT_FOUND", "Product not found.");

    return res.json({ product: productPayload(product) });
  } catch (error) {
    return serverError(res, error);
  }
});

// POST /api/admin/products
router.post("/", async (req, res) => {
  try {
    const { data, error } = await readProduct(req.body);
    if (error) return sendError(res, 400, "INVALID_PRODUCT", error);

    const product = await Product.create(data);
    await product.populate("category", "name isDeleted");

    return res.status(201).json({ product: productPayload(product) });
  } catch (error) {
    return serverError(res, error);
  }
});

// PATCH /api/admin/products/:id
router.patch("/:id", async (req, res) => {
  const session = await mongoose.startSession();
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Product not found.");
    }

    const { data, error } = await readProduct(req.body);
    if (error) return sendError(res, 400, "INVALID_PRODUCT", error);

    let product;
    await session.withTransaction(async () => {
      product = await Product.findOne({ _id: req.params.id, isDeleted: false }).session(session);
      if (!product) throw Object.assign(new Error("Product not found."), { status: 404 });

      const previousVariants = getVariants(product);
      // __v advances on every saved edit, avoiding same-millisecond history key collisions.
      const version = product.__v || 0;
      Object.assign(product, data);
      await product.save({ session });
      const oldById = new Map(previousVariants.map((variant) => [variant._id, variant]));
      const newById = new Map(data.variants.map((variant) => [variant._id, variant]));
      const movements = [];
      for (const variantId of new Set([...oldById.keys(), ...newById.keys()])) {
        const oldQuantity = oldById.get(variantId)?.stock || 0;
        const newQuantity = newById.get(variantId)?.stock || 0;
        if (oldQuantity === newQuantity) continue;
        const delta = newQuantity - oldQuantity;
        movements.push({ product: product._id, variantId, quantity: delta, previousQuantity: oldQuantity, updatedQuantity: newQuantity, type: delta > 0 ? "restock" : "admin", idempotencyKey: `product-edit:${product._id}:${version}:${variantId}:${newQuantity}`, note: "Variant stock updated from product editor.", actor: { user: req.admin._id, name: req.admin.name || req.admin.email, email: req.admin.email, role: "admin" } });
      }
      if (movements.length) await StockMovement.create(movements, { session, ordered: true });
    });
    await product.populate("category", "name isDeleted");

    return res.json({ product: productPayload(product) });
  } catch (error) {
    if (error.status) return sendError(res, error.status, error.status === 404 ? "NOT_FOUND" : "SERVER_ERROR", error.message);
    if (error.code === 11000) return sendError(res, 409, "DUPLICATE_STOCK_MOVEMENT", "This stock update was already recorded. Refresh the product and try again.");
    if (error.name === "ValidationError" || error.name === "CastError") return sendError(res, 400, "INVALID_PRODUCT", error.message);
    const errorText = String(error?.message || "");
    if (/transaction numbers are only allowed|transactions are not supported|replica set/i.test(errorText)) {
      console.error("Product update requires MongoDB transaction support:", error);
      return sendError(res, 503, "TRANSACTIONS_UNAVAILABLE", "Product stock history needs MongoDB transaction support. Start MongoDB as a replica set, then restart the backend.");
    }
    console.error("Admin product update failed:", error);
    return sendError(res, 500, "PRODUCT_UPDATE_FAILED", `Product save failed: ${errorText.slice(0, 240) || "check the backend terminal for details"}`);
  } finally {
    await session.endSession();
  }
});

// PATCH /api/admin/products/:id/publish   body: { isPublished: true | false }
router.patch("/:id/publish", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Product not found.");
    }

    const { isPublished } = req.body || {};
    if (typeof isPublished !== "boolean") {
      return sendError(res, 400, "INVALID_INPUT", "isPublished must be true or false.");
    }

    const product = await withCategory(
      Product.findOneAndUpdate(
        { _id: req.params.id, isDeleted: false },
        { isPublished },
        { new: true }
      )
    );
    if (!product) return sendError(res, 404, "NOT_FOUND", "Product not found.");

    return res.json({ product: productPayload(product) });
  } catch (error) {
    return serverError(res, error);
  }
});

// DELETE /api/admin/products/:id   (soft delete: kept in the database, hidden everywhere)
router.delete("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Product not found.");
    }

    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { isDeleted: true, deletedAt: new Date() },
      { new: true }
    );
    if (!product) return sendError(res, 404, "NOT_FOUND", "Product not found.");

    return res.json({ message: "Product deleted." });
  } catch (error) {
    return serverError(res, error);
  }
});

module.exports = router;
