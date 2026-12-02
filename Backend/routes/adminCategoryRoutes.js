const express = require("express");
const mongoose = require("mongoose");
const Category = require("../models/categoryModel");
const requireAdmin = require("../middleware/adminMiddleware");
const { schemas, validateBody } = require("../validators/requestValidation");

const router = express.Router();
router.use(requireAdmin);

// Letters, numbers, spaces, & ' - (must start with a letter or number)
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}\s&'-]*$/u;
// Compare names ignoring upper/lower case
const IGNORE_CASE = { locale: "en", strength: 2 };

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const serverError = (res, error) => {
  console.error(error);
  return sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const categoryPayload = (category) => ({
  id: category._id,
  name: category.name,
  description: category.description || "",
  isDeleted: Boolean(category.isDeleted),
  deletedAt: category.deletedAt || null,
  createdAt: category.createdAt,
  updatedAt: category.updatedAt,
});

// Checks the request body. Returns { data } or { error }.
const readCategory = (body = {}) => {
  const validation = validateBody(schemas.category, body);
  if (!validation.success) return { error: validation.message };
  const { name, description } = validation.data;

  const cleanName = name.trim().replace(/\s+/g, " ");
  if (cleanName.length < 2 || cleanName.length > 40 || !NAME_RE.test(cleanName)) {
    return {
      error: "Category name must be 2 to 40 characters (letters, numbers, spaces, & ' -).",
    };
  }

  if (typeof description !== "string" || description.trim().length > 200) {
    return { error: "Description can be up to 200 characters." };
  }

  return { data: { name: cleanName, description: description.trim() } };
};

const nameTaken = (name, exceptId) =>
  Category.exists({
    name,
    isDeleted: false,
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  }).collation(IGNORE_CASE);

const DUPLICATE_MESSAGE = "A category with this name already exists.";

// GET /api/admin/categories/options  (all active categories, for dropdowns)
router.get("/options", async (req, res) => {
  try {
    const categories = await Category.find({ isDeleted: false })
      .sort({ name: 1 })
      .collation(IGNORE_CASE)
      .select("name");

    return res.json({
      categories: categories.map((c) => ({ id: c._id, name: c.name })),
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// GET /api/admin/categories?search=&page=&limit=
router.get("/", async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);

    const showDeleted = req.query.includeDeleted === "1";
    const filter = { isDeleted: showDeleted };

    const search =
      typeof req.query.search === "string" ? req.query.search.trim().slice(0, 60) : "";
    if (search) {
      filter.name = new RegExp(escapeRegex(search), "i");
    }

    const [items, total, all, deleted] = await Promise.all([
      Category.find(filter)
        .sort({ createdAt: -1, _id: -1 }) // latest first
        .skip((page - 1) * limit)
        .limit(limit),
      Category.countDocuments(filter),
      Category.countDocuments({ isDeleted: false }),
      Category.countDocuments({ isDeleted: true }),
    ]);

    return res.json({
      items: items.map(categoryPayload),
      total,
      page,
      limit,
      pages: Math.max(Math.ceil(total / limit), 1),
      counts: { all, deleted },
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// POST /api/admin/categories
router.post("/", async (req, res) => {
  try {
    const { data, error } = readCategory(req.body);
    if (error) return sendError(res, 400, "INVALID_CATEGORY", error);

    if (await nameTaken(data.name)) {
      return sendError(res, 409, "CATEGORY_EXISTS", DUPLICATE_MESSAGE);
    }

    const category = await Category.create(data);
    return res.status(201).json({ category: categoryPayload(category) });
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "CATEGORY_EXISTS", DUPLICATE_MESSAGE);
    }
    return serverError(res, error);
  }
});

// PATCH /api/admin/categories/:id
router.patch("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Category not found.");
    }

    const category = await Category.findOne({ _id: req.params.id, isDeleted: false });
    if (!category) return sendError(res, 404, "NOT_FOUND", "Category not found.");

    const { data, error } = readCategory(req.body);
    if (error) return sendError(res, 400, "INVALID_CATEGORY", error);

    if (await nameTaken(data.name, category._id)) {
      return sendError(res, 409, "CATEGORY_EXISTS", DUPLICATE_MESSAGE);
    }

    category.name = data.name;
    category.description = data.description;
    await category.save();

    return res.json({ category: categoryPayload(category) });
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "CATEGORY_EXISTS", DUPLICATE_MESSAGE);
    }
    return serverError(res, error);
  }
});

// DELETE /api/admin/categories/:id  (soft delete: the record is kept, just hidden)
router.delete("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Category not found.");
    }

    const category = await Category.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { isDeleted: true, deletedAt: new Date() },
      { new: true }
    );

    if (!category) return sendError(res, 404, "NOT_FOUND", "Category not found.");

    return res.json({ message: "Category deleted." });
  } catch (error) {
    return serverError(res, error);
  }
});

// PATCH /api/admin/categories/:id/restore
router.patch("/:id/restore", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Category not found.");
    }

    const category = await Category.findOne({ _id: req.params.id, isDeleted: true });
    if (!category) return sendError(res, 404, "NOT_FOUND", "Deleted category not found.");
    if (await nameTaken(category.name, category._id)) {
      return sendError(res, 409, "CATEGORY_EXISTS", "A category with this name already exists. Rename it before restoring.");
    }

    category.isDeleted = false;
    category.deletedAt = null;
    await category.save();
    return res.json({ category: categoryPayload(category), message: "Category restored." });
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "CATEGORY_EXISTS", "A category with this name already exists. Rename it before restoring.");
    }
    return serverError(res, error);
  }
});

module.exports = router;
