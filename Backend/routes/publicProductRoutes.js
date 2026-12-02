const express = require("express");
const mongoose = require("mongoose");
const Product = require("../models/productModel");
const Category = require("../models/categoryModel");
const Wishlist = require("../models/wishlistModel");
const { MAX_PER_ORDER, getProductSizes, getVariants, visibleProductFilter } = require("../utils/productRules");

const router = express.Router();

const IGNORE_CASE = { locale: "en", strength: 2 };
const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { finalPrice: 1, _id: 1 },
  price_desc: { finalPrice: -1, _id: 1 },
  name_asc: { name: 1, _id: 1 },
  name_desc: { name: -1, _id: 1 },
};

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const serverError = (res, error) => {
  console.error(error);
  return sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const finalPriceOf = (p) => p.discountPrice ?? p.price;

const cardPayload = (p) => ({
  id: p._id,
  name: p.name,
  price: p.price,
  discountPrice: p.discountPrice,
  finalPrice: finalPriceOf(p),
  image: p.images[0] || "",
  category: p.category?.name ? { id: p.category._id, name: p.category.name } : null,
  sizes: getProductSizes(p),
  variants: getVariants(p),
  stock: p.stock,
});

// GET /api/products/filters  (categories that have products, and the price range)
router.get("/filters", async (req, res) => {
  try {
    const match = await visibleProductFilter();
    const colorMatch = { ...match };
    delete colorMatch.stock;
    const categoryIds = await Product.distinct("category", match);

    const [categories, range, variantColors, productColors] = await Promise.all([
      Category.find({ _id: { $in: categoryIds }, isDeleted: false })
        .sort({ name: 1 })
        .collation(IGNORE_CASE)
        .select("name"),
      Product.aggregate([
        { $match: match },
        { $addFields: { finalPrice: { $ifNull: ["$discountPrice", "$price"] } } },
        { $group: { _id: null, min: { $min: "$finalPrice" }, max: { $max: "$finalPrice" } } },
      ]),
      Product.distinct("variants.color", colorMatch),
      Product.distinct("colors", colorMatch),
    ]);

    return res.json({
      categories: categories.map((c) => ({ id: c._id, name: c.name })),
      sizes: ["S", "M", "L"],
      colors: [...new Set([...variantColors, ...productColors].map((value) => String(value || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
      priceMin: range[0]?.min ?? 0,
      priceMax: range[0]?.max ?? 0,
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// GET /api/products?search=&category=&minPrice=&maxPrice=&sort=&page=&limit=
router.get("/", async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 12, 1), 48);

    // Always start from "what customers may see"
    const match = await visibleProductFilter();
    const size = String(req.query.size || "").trim().toUpperCase();
    const color = String(req.query.color || "").trim().slice(0, 60).toLowerCase();
    const availability = String(req.query.availability || "in_stock");
    if (size && !["S", "M", "L"].includes(size)) return sendError(res, 400, "INVALID_FILTER", "Choose a valid product size.");
    if (!["all", "in_stock", "out_of_stock"].includes(availability)) return sendError(res, 400, "INVALID_FILTER", "Choose a valid stock availability filter.");
    if (availability !== "in_stock") delete match.stock;
    if (req.query.offers === "1") {
      match.discountPrice = { $type: "number" };
      match.$expr = { $lt: ["$discountPrice", "$price"] };
    }

    const search =
      typeof req.query.search === "string" ? req.query.search.trim().slice(0, 60) : "";
    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i");
      match.$or = [{ name: pattern }, { description: pattern }];
    }

    if (typeof req.query.category === "string" && req.query.category) {
      if (!mongoose.isValidObjectId(req.query.category)) {
        return sendError(res, 400, "INVALID_FILTER", "That category is not valid.");
      }
      const wanted = new mongoose.Types.ObjectId(req.query.category);
      // Keep the category only if it is one of the active ones
      match.category = match.category.$in.some((id) => id.equals(wanted))
        ? wanted
        : { $in: [] };
    }

    // Price range works on the price the customer actually pays (discount price if any)
    const priceRange = {};
    for (const [key, op] of [["minPrice", "$gte"], ["maxPrice", "$lte"]]) {
      const raw = req.query[key];
      if (raw === undefined || raw === "") continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) {
        return sendError(res, 400, "INVALID_FILTER", "Enter a valid price range.");
      }
      priceRange[op] = value;
    }
    if (priceRange.$gte !== undefined && priceRange.$lte !== undefined && priceRange.$gte > priceRange.$lte) {
      return sendError(res, 400, "INVALID_FILTER", "Minimum price cannot be more than maximum price.");
    }

    const sortKey = typeof req.query.sort === "string" && SORTS[req.query.sort] ? req.query.sort : "newest";

    const pipeline = [
      { $match: match },
      { $addFields: { finalPrice: { $ifNull: ["$discountPrice", "$price"] } } },
      ...(Object.keys(priceRange).length ? [{ $match: { finalPrice: priceRange } }] : []),
      { $sort: SORTS[sortKey] },
    ];

    const variantFilterActive = Boolean(size || color || availability !== "all");
    let items;
    let total;
    if (variantFilterActive) {
      const candidates = await Product.aggregate(pipeline).collation(IGNORE_CASE);
      const populated = await Product.populate(candidates, { path: "category", select: "name" });
      const matching = populated.filter((product) => getVariants(product).some((variant) => {
        if (size && variant.size !== size) return false;
        if (color && String(variant.color || "").trim().toLowerCase() !== color) return false;
        if (availability === "in_stock" && variant.stock <= 0) return false;
        if (availability === "out_of_stock" && variant.stock > 0) return false;
        return true;
      }));
      total = matching.length;
      items = matching.slice((page - 1) * limit, page * limit);
    } else {
      const [result] = await Product.aggregate([...pipeline, {
        $facet: {
          items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          total: [{ $count: "n" }],
        },
      }]).collation(IGNORE_CASE);
      total = result.total[0]?.n || 0;
      items = await Product.populate(result.items, { path: "category", select: "name" });
    }

    return res.json({
      items: items.map(cardPayload),
      total,
      page,
      limit,
      pages: Math.max(Math.ceil(total / limit), 1),
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// GET /api/products/home  (the two rows on the home page)
// A product is shown in only one row, so the rows never repeat each other.
router.get("/home", async (req, res) => {
  try {
    const visible = await visibleProductFilter();

    const newArrivals = await Product.find(visible)
      .sort({ createdAt: -1, _id: -1 })
      .limit(4)
      .populate("category", "name");
    const shownIds = newArrivals.map((p) => p._id);

    // There are no orders yet, so "best sellers" are the products saved to the most
    // wishlists. When orders exist, rank by units sold here instead.
    const counts = await Wishlist.aggregate([
      { $unwind: "$products" },
      { $group: { _id: "$products", n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 50 },
    ]);
    const ranked = counts
      .map((c) => c._id)
      .filter((id) => !shownIds.some((shown) => shown.equals(id)));

    let bestSellers = ranked.length
      ? await Product.find({ ...visible, _id: { $in: ranked } }).populate("category", "name")
      : [];
    bestSellers.sort(
      (a, b) =>
        ranked.findIndex((id) => id.equals(a._id)) - ranked.findIndex((id) => id.equals(b._id))
    );
    bestSellers = bestSellers.slice(0, 4);

    // Fill the row with the next newest products (never one already shown above)
    if (bestSellers.length < 4) {
      const more = await Product.find({
        ...visible,
        _id: { $nin: [...shownIds, ...bestSellers.map((p) => p._id)] },
      })
        .sort({ createdAt: -1, _id: -1 })
        .limit(4 - bestSellers.length)
        .populate("category", "name");
      bestSellers = bestSellers.concat(more);
    }

    return res.json({
      newArrivals: newArrivals.map(cardPayload),
      bestSellers: bestSellers.map(cardPayload),
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// GET /api/products/:id/related
router.get("/:id/related", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.json({ items: [] });

    const current = await Product.findOne({ _id: req.params.id, isDeleted: false, isPublished: true });
    if (!current) return res.json({ items: [] });

    const visible = await visibleProductFilter();
    const base = { ...visible, _id: { $ne: current._id } };

    let items = await Product.find({ ...base, category: current.category })
      .sort({ createdAt: -1 })
      .limit(4)
      .populate("category", "name");

    // Not enough in the same category: fill with the newest other products
    if (items.length < 4) {
      const more = await Product.find({
        ...visible,
        _id: { $nin: [current._id, ...items.map((i) => i._id)] },
      })
        .sort({ createdAt: -1 })
        .limit(4 - items.length)
        .populate("category", "name");
      items = items.concat(more);
    }

    return res.json({ items: items.map(cardPayload) });
  } catch (error) {
    return serverError(res, error);
  }
});

// GET /api/products/:id
// Published, not deleted, active category: shown (even when out of stock).
// Anything else: 404, and the page sends the customer back to the list.
router.get("/:id", async (req, res) => {
  try {
    const notAvailable = () =>
      sendError(res, 404, "NOT_AVAILABLE", "This product is no longer available.");

    if (!mongoose.isValidObjectId(req.params.id)) return notAvailable();

    const product = await Product.findOne({
      _id: req.params.id,
      isDeleted: false,
      isPublished: true,
    }).populate("category", "name isDeleted");

    if (!product || !product.category || product.category.isDeleted) return notAvailable();

    return res.json({
      product: {
        id: product._id,
        name: product.name,
        description: product.description,
        highlights: product.highlights,
        sizes: getProductSizes(product),
        variants: getVariants(product),
        price: product.price,
        discountPrice: product.discountPrice,
        finalPrice: finalPriceOf(product),
        images: product.images,
        stock: product.stock,
        inStock: product.stock > 0,
        maxPerOrder: MAX_PER_ORDER,
        category: { id: product.category._id, name: product.category.name },
      },
    });
  } catch (error) {
    return serverError(res, error);
  }
});

module.exports = router;
