export const errorHandler = (err, req, res, next) => {
  const status = err.statusCode || 500;
  const code = err.code || "INTERNAL_ERROR";
  const message = err.message || "An unexpected error occurred.";
  res.status(status).json({
    success: false,
    message,
    error: { code, message },
  });
};
