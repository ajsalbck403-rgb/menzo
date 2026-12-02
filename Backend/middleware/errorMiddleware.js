function notFound(req, res) {
  return res.status(404).json({ error: { code: "NOT_FOUND", message: "The requested API endpoint was not found." } });
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  console.error("Unhandled API error:", error);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  const message = error.publicMessage || (status < 500 ? error.message : "Something went wrong. Please try again.");
  return res.status(status).json({ error: { code: error.code || (status === 500 ? "SERVER_ERROR" : "REQUEST_ERROR"), message } });
}

module.exports = { notFound, errorHandler };
