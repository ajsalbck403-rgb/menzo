const express = require("express");
const multer = require("multer");
const requireAdmin = require("../middleware/adminMiddleware");
const { cloudinary, uploadBuffer, isCloudinaryConfigured } = require("../config/cloudinary");

const router = express.Router();

const MAX_FILES = 8;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB per image

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: MAX_FILES },
});

const sendError = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

// Check file signatures so renamed non-image files are rejected.
function isSupportedImage(buffer) {
  const jpeg = buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return jpeg || (buffer.length > 8 && buffer.subarray(0, 8).equals(pngSignature));
}

// POST /api/admin/uploads (multipart form, field name "images")
router.post(
  "/",
  requireAdmin,
  (req, res, next) => {
    upload.array("images", MAX_FILES)(req, res, (err) => {
      if (!err) return next();
      if (err.code === "LIMIT_FILE_SIZE") {
        return sendError(res, 400, "FILE_TOO_LARGE", "Each image must be 5 MB or smaller.");
      }
      if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
        return sendError(res, 400, "TOO_MANY_FILES", `You can upload up to ${MAX_FILES} images at a time.`);
      }
      return sendError(res, 400, "UPLOAD_FAILED", "Could not read the uploaded files.");
    });
  },
  async (req, res) => {
    const uploaded = [];
    try {
      const files = req.files || [];
      if (files.length === 0) return sendError(res, 400, "NO_FILES", "Choose at least one image.");
      if (!files.every((file) => isSupportedImage(file.buffer))) {
        return sendError(res, 400, "INVALID_FILE", "Only JPG or PNG images are allowed.");
      }
      if (!isCloudinaryConfigured()) {
        return sendError(res, 503, "CLOUDINARY_NOT_CONFIGURED", "Cloudinary upload settings are missing in the server environment.");
      }

      for (const file of files) uploaded.push(await uploadBuffer(file.buffer));
      const urls = uploaded.map((result) => result.secure_url);
      if (urls.some((url) => typeof url !== "string" || !url.startsWith("https://"))) {
        throw new Error("Cloudinary did not return a secure image URL.");
      }
      return res.status(201).json({ urls });
    } catch (error) {
      // Remove uploads from a partially failed request to avoid orphaned assets.
      if (uploaded.length) {
        await Promise.allSettled(
          uploaded.filter((result) => result.public_id).map((result) => cloudinary.uploader.destroy(result.public_id))
        );
      }
      console.error("Cloudinary image upload failed:", error.message);
      return sendError(res, 502, "UPLOAD_FAILED", "Image upload failed. Check the Cloudinary settings and try again.");
    }
  }
);

module.exports = router;
