import Review from "../models/review.model.js";
import Product from "../models/product.model.js";
import User from "../models/user.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// POST /api/v1/reviews
export const createReview = asyncHandler(async (req, res) => {
  const { targetType, targetId, rating, comment, images } = req.body;
  const authorId = req.user._id || req.user.id;

  const review = await Review.create({
    author: authorId,
    targetType,
    targetId,
    rating: Number(rating),
    comment,
    images: images || [],
  });

  // Update target rating metrics
  if (targetType === "product") {
    const all = await Review.find({ targetType: "product", targetId });
    const avg = all.reduce((s, r) => s + r.rating, 0) / all.length;
    await Product.findByIdAndUpdate(targetId, { rating: Number(avg.toFixed(1)), numReviews: all.length });
  } else if (targetType === "expert") {
    const all = await Review.find({ targetType: "expert", targetId });
    const avg = all.reduce((s, r) => s + r.rating, 0) / all.length;
    await User.findByIdAndUpdate(targetId, { rating: Number(avg.toFixed(1)), totalReviews: all.length });
  }

  res.status(201).json({ success: true, review });
});

// GET /api/v1/reviews
export const getReviews = asyncHandler(async (req, res) => {
  const { targetType, targetId } = req.query;
  const filter = {};
  if (targetType) filter.targetType = targetType;
  if (targetId) filter.targetId = targetId;

  const reviews = await Review.find(filter)
    .sort({ createdAt: -1 })
    .populate("author", "fullName name email profileImage");

  res.json({ success: true, count: reviews.length, reviews });
});
