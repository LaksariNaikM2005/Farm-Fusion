/**
 * Wraps async route handlers to automatically forward exceptions to next(err)
 */
export const asyncHandler = (fn) => (req, res, next) => {
  return Promise.resolve(fn(req, res, next)).catch(next);
};
