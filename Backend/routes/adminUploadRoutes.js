const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const requireAdmin = require("../middleware/adminMiddleware");

const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, "..", "uploads", "products");
const MAX_FILES = 8;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB per image

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: MAX_FILES },
});

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

// Looks at the first bytes of the file, so a renamed .exe cannot pass as an image
function detectType(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpg";
  }
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(pngSignature)) {
    return "png";
  }
  return null;
}

// POST /api/admin/uploads   (multipart form, field name "images")
router.post(
  "/",
  requireAdmin, // check the admin first, then accept files
  (req, res, next) => {
    upload.array("images", MAX_FILES)(req, res, (err) => {
      if (!err) return next();

      if (err.code === "LIMIT_FILE_SIZE") {
        return sendError(res, 400, "FILE_TOO_LARGE", "Each image must be 5 MB or smaller.");
      }
      if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
        return sendError(res, 400, "TOO_MANY_FILES", `You can upload up to ${MAX_FILES} images at a time.`);
      }
      console.error(err);
      return sendError(res, 400, "UPLOAD_FAILED", "Could not read the uploaded files.");
    });
  },
  async (req, res) => {
    try {
      const files = req.files || [];
      if (files.length === 0) {
        return sendError(res, 400, "NO_FILES", "Choose at least one image.");
      }

      // Check every file before saving any of them
      const types = files.map((file) => detectType(file.buffer));
      if (types.some((type) => !type)) {
        return sendError(res, 400, "INVALID_FILE", "Only JPG or PNG images are allowed.");
      }

      await fs.promises.mkdir(UPLOAD_DIR, { recursive: true });

      const urls = [];
      for (let i = 0; i < files.length; i += 1) {
        const name = `${crypto.randomBytes(16).toString("hex")}.${types[i]}`;
        await fs.promises.writeFile(path.join(UPLOAD_DIR, name), files[i].buffer);
        urls.push(`/uploads/products/${name}`);
      }

      return res.status(201).json({ urls });
    } catch (error) {
      console.error(error);
      return sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
    }
  }
);

module.exports = router;
