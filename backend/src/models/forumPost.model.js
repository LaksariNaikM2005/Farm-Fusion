import mongoose from "mongoose";

const forumAnswerSchema = new mongoose.Schema({
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  authorRole: { type: String, required: true },
  content: { type: String, required: true },
  isExpertVerified: { type: Boolean, default: false },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  upvotes: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  createdAt: { type: Date, default: Date.now },
});

const forumFlagSchema = new mongoose.Schema({
  flaggedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  reason: { type: String, required: true },
  flaggedAt: { type: Date, default: Date.now },
});

const forumPostSchema = new mongoose.Schema(
  {
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true },
    content: { type: String, required: true },
    cropTag: { type: String, trim: true, default: "General" },
    category: {
      type: String,
      enum: [
        "PEST_CONTROL",
        "SOIL_FERTILITY",
        "IRRIGATION",
        "EQUIPMENT",
        "MARKET_PRICES",
        "GENERAL_FARMING",
      ],
      default: "GENERAL_FARMING",
    },
    imageUrls: [{ type: String }],
    upvotes: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    answers: [forumAnswerSchema],
    moderationStatus: {
      type: String,
      enum: ["ACTIVE", "FLAGGED", "REMOVED"],
      default: "ACTIVE",
    },
    flags: [forumFlagSchema],
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    moderationNote: { type: String },
  },
  { timestamps: true }
);

forumPostSchema.index({ moderationStatus: 1, createdAt: -1 });
forumPostSchema.index({ cropTag: 1, category: 1 });
forumPostSchema.index({ authorId: 1 });

export default mongoose.model("ForumPost", forumPostSchema);
