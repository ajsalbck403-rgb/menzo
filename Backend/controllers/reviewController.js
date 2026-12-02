const { schemas, validateBody } = require("../validators/requestValidation");
const service = require("../services/reviewService");

const userId = (req) => req.user._id || req.user.id;
const fail = (res, status, message) => res.status(status).json({ error: { message } });

function reportError(res, error, fallback) {
  if (error.code === 11000) return fail(res, 409, "You have already reviewed this product.");
  if (error.status) return fail(res, error.status, error.message);
  console.error(fallback, error);
  return fail(res, 500, fallback);
}

async function productReviews(req, res) {
  try { return res.json(await service.listProductReviews(req.params.productId)); }
  catch (error) { return reportError(res, error, "Could not load reviews."); }
}

async function create(req, res) {
  const validation = validateBody(schemas.review, req.body);
  if (!validation.success) return fail(res, 400, validation.message);
  try {
    const review = await service.submitReview(userId(req), validation.data);
    return res.status(201).json({ review, message: "Your review was sent for approval." });
  } catch (error) { return reportError(res, error, "Could not submit your review."); }
}

async function list(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  try { return res.json(await service.listReviews({ page, limit, status: req.query.status, search: req.query.search })); }
  catch (error) { return reportError(res, error, "Could not load reviews."); }
}

async function moderate(req, res) {
  const validation = validateBody(schemas.reviewDecision, req.body);
  if (!validation.success) return fail(res, 400, validation.message);
  try {
    const review = await service.moderateReview(req.params.id, validation.data.status);
    return review ? res.json({ review }) : fail(res, 404, "Review not found.");
  } catch (error) { return reportError(res, error, "Could not update review."); }
}

async function remove(req, res) {
  try {
    const review = await service.deleteReview(req.params.id);
    return review ? res.json({ message: "Review deleted." }) : fail(res, 404, "Review not found.");
  } catch (error) { return reportError(res, error, "Could not delete review."); }
}

module.exports = { productReviews, create, list, moderate, remove };
