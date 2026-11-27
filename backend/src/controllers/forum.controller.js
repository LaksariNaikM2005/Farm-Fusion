import ForumPost from "../models/forumPost.model.js";
import AuditLog from "../models/auditLog.model.js";
import Notification from "../models/notification.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const FORUM_CATEGORY_MAP = {
  general: "GENERAL_FARMING",
  general_farming: "GENERAL_FARMING",
  crop_disease: "PEST_CONTROL",
  pest_control: "PEST_CONTROL",
  soil_fertility: "SOIL_FERTILITY",
  irrigation: "IRRIGATION",
  equipment: "EQUIPMENT",
  technology: "EQUIPMENT",
  market_prices: "MARKET_PRICES",
  weather: "GENERAL_FARMING",
  government_schemes: "GENERAL_FARMING",
  success_story: "GENERAL_FARMING",
};

function mapForumCategory(cat) {
  if (!cat) return "GENERAL_FARMING";
  const key = cat.toString().trim().toLowerCase();
  return FORUM_CATEGORY_MAP[key] || "GENERAL_FARMING";
}

export const createPost = asyncHandler(async (req, res) => {
  const { title, content, cropTag, category, tags, imageUrls } = req.body;

  if (!title || !content) {
    const err = new Error("title and content are required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const resolvedCropTag = cropTag || (Array.isArray(tags) && tags[0]) || "General";
  const post = await ForumPost.create({
    authorId: req.user._id,
    title,
    content,
    cropTag: resolvedCropTag,
    category: mapForumCategory(category),
    imageUrls: imageUrls || [],
  });

  const formattedPost = {
    ...post.toObject(),
    author: {
      _id: req.user._id,
      name: req.user.fullName || req.user.name || "Community Farmer",
      role: req.user.role || "FARMER",
      profileImage: req.user.profileImage || "",
    },
    likes: [],
    comments: [],
    tags: Array.isArray(tags) ? tags : [resolvedCropTag],
  };

  res.status(201).json({
    success: true,
    post: formattedPost,
    data: formattedPost,
  });
});

export const listPosts = asyncHandler(async (req, res) => {
  const { cropTag, category, search, includeFlagged } = req.query;
  const filter = {};

  if (req.user?.role !== "BUILDER_ADMIN" || includeFlagged !== "true") {
    filter.moderationStatus = { $ne: "REMOVED" };
  }

  if (cropTag) filter.cropTag = { $regex: cropTag, $options: "i" };
  if (category) filter.category = mapForumCategory(category);
  if (search) {
    filter.$or = [
      { title: { $regex: search, $options: "i" } },
      { content: { $regex: search, $options: "i" } },
      { cropTag: { $regex: search, $options: "i" } },
    ];
  }

  const posts = await ForumPost.find(filter)
    .populate("authorId", "fullName role")
    .populate("answers.authorId", "fullName role")
    .sort({ createdAt: -1 });

  const formattedPosts = posts.map((p) => {
    const obj = p.toObject ? p.toObject() : { ...p };
    obj.author = obj.authorId ? {
      _id: obj.authorId._id || obj.authorId,
      name: obj.authorId.fullName || obj.authorId.name || "Community Farmer",
      role: obj.authorId.role || "FARMER",
      profileImage: obj.authorId.profileImage || "",
    } : { name: "Community Farmer", role: "FARMER" };
    obj.likes = obj.upvotes || [];
    obj.comments = (obj.answers || []).map((a) => ({
      _id: a._id,
      author: a.authorId ? {
        _id: a.authorId._id || a.authorId,
        name: a.authorId.fullName || a.authorId.name || "Member",
        role: a.authorRole || a.authorId.role || "farmer",
        profileImage: a.authorId.profileImage || "",
      } : { name: "Member", role: "farmer" },
      content: a.content,
      createdAt: a.createdAt,
    }));
    return obj;
  });

  res.status(200).json({
    success: true,
    posts: formattedPosts,
    data: {
      count: formattedPosts.length,
      posts: formattedPosts,
    },
  });
});

export const getPostById = asyncHandler(async (req, res) => {
  const { postId } = req.params;
  const post = await ForumPost.findById(postId)
    .populate("authorId", "fullName role")
    .populate("answers.authorId", "fullName role")
    .populate("answers.verifiedBy", "fullName role");

  if (!post || (post.moderationStatus === "REMOVED" && req.user?.role !== "BUILDER_ADMIN")) {
    const err = new Error("Forum post not found or removed");
    err.statusCode = 404;
    err.code = "POST_NOT_FOUND";
    throw err;
  }

  const obj = post.toObject ? post.toObject() : { ...post };
  obj.author = obj.authorId ? {
    _id: obj.authorId._id || obj.authorId,
    name: obj.authorId.fullName || obj.authorId.name || "Community Farmer",
    role: obj.authorId.role || "FARMER",
    profileImage: obj.authorId.profileImage || "",
  } : { name: "Community Farmer", role: "FARMER" };
  obj.likes = obj.upvotes || [];
  obj.comments = (obj.answers || []).map((a) => ({
    _id: a._id,
    author: a.authorId ? {
      _id: a.authorId._id || a.authorId,
      name: a.authorId.fullName || a.authorId.name || "Member",
      role: a.authorRole || a.authorId.role || "farmer",
      profileImage: a.authorId.profileImage || "",
    } : { name: "Member", role: "farmer" },
    content: a.content,
    createdAt: a.createdAt,
  }));

  res.status(200).json({
    success: true,
    post: obj,
    data: obj,
  });
});

export const addAnswer = asyncHandler(async (req, res) => {
  const { postId } = req.params;
  const { content } = req.body;

  if (!content) {
    const err = new Error("content is required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const post = await ForumPost.findById(postId);
  if (!post || post.moderationStatus === "REMOVED") {
    const err = new Error("Forum post not found or removed");
    err.statusCode = 404;
    err.code = "POST_NOT_FOUND";
    throw err;
  }

  const isSpecialist = ["EXPERT", "SCIENTIST", "PROFESSOR"].includes(req.user.role);

  const newAnswer = {
    authorId: req.user._id,
    authorRole: req.user.role,
    content,
    isExpertVerified: isSpecialist,
    verifiedBy: isSpecialist ? req.user._id : undefined,
    upvotes: [],
    createdAt: new Date(),
  };

  post.answers.push(newAnswer);
  await post.save();

  // Notify post author if different user
  if (post.authorId.toString() !== req.user._id.toString()) {
    await Notification.create({
      userId: post.authorId,
      type: "FORUM_REPLY",
      title: "New reply on your forum question",
      message: `${req.user.fullName} (${req.user.role}) answered your post: "${post.title.substring(0, 40)}..."`,
      linkUrl: `/forum/${post._id}`,
    });
  }

  const comments = (post.answers || []).map((a) => ({
    _id: a._id,
    author: {
      _id: a.authorId,
      name: req.user.fullName || "Member",
      profileImage: req.user.profileImage || "",
      role: a.authorRole,
    },
    content: a.content,
    createdAt: a.createdAt,
  }));

  res.status(201).json({
    success: true,
    comments,
    answers: post.answers,
    post,
    data: post,
  });
});

export const toggleUpvotePost = asyncHandler(async (req, res) => {
  const { postId } = req.params;
  const post = await ForumPost.findById(postId);

  if (!post) {
    const err = new Error("Post not found");
    err.statusCode = 404;
    err.code = "POST_NOT_FOUND";
    throw err;
  }

  const userIdStr = req.user._id.toString();
  const index = post.upvotes.findIndex((id) => id.toString() === userIdStr);

  if (index > -1) {
    post.upvotes.splice(index, 1);
  } else {
    post.upvotes.push(req.user._id);
  }

  await post.save();

  res.status(200).json({
    success: true,
    likes: post.upvotes,
    upvotes: post.upvotes,
    data: {
      upvotesCount: post.upvotes.length,
      hasUpvoted: index === -1,
      likes: post.upvotes,
    },
  });
});

export const reportPost = asyncHandler(async (req, res) => {
  const { postId } = req.params;
  const { reason } = req.body;

  if (!reason) {
    const err = new Error("reason is required to report a post");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const post = await ForumPost.findById(postId);
  if (!post) {
    const err = new Error("Post not found");
    err.statusCode = 404;
    err.code = "POST_NOT_FOUND";
    throw err;
  }

  post.flags.push({
    flaggedBy: req.user._id,
    reason,
    flaggedAt: new Date(),
  });

  if (post.flags.length >= 3 && post.moderationStatus === "ACTIVE") {
    post.moderationStatus = "FLAGGED";
  }

  await post.save();

  res.status(200).json({
    success: true,
    message: "Post reported for moderation review",
    moderationStatus: post.moderationStatus,
  });
});

export const moderatePost = asyncHandler(async (req, res) => {
  const { postId } = req.params;
  const { decision, moderationNote } = req.body; // 'ACTIVE' | 'REMOVED'

  if (!decision || !["ACTIVE", "REMOVED"].includes(decision)) {
    const err = new Error("A valid decision ('ACTIVE' or 'REMOVED') is required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const post = await ForumPost.findById(postId);
  if (!post) {
    const err = new Error("Post not found");
    err.statusCode = 404;
    err.code = "POST_NOT_FOUND";
    throw err;
  }

  const previousStatus = post.moderationStatus;
  post.moderationStatus = decision;
  post.moderatedBy = req.user._id;
  post.moderationNote = moderationNote;
  await post.save();

  // Audit log entry for moderation
  await AuditLog.create({
    action: "MODERATE_FORUM_POST",
    userId: req.user._id,
    userEmail: req.user.email,
    userRole: req.user.role,
    details: {
      postId: post._id,
      postTitle: post.title,
      previousStatus,
      newStatus: decision,
      moderationNote,
    },
    status: "SUCCESS",
  });

  res.status(200).json({
    success: true,
    message: `Post marked as ${decision}`,
    data: post,
  });
});

export const deletePost = asyncHandler(async (req, res) => {
  const { postId } = req.params;
  const post = await ForumPost.findById(postId);
  if (!post) {
    const err = new Error("Post not found");
    err.statusCode = 404;
    err.code = "POST_NOT_FOUND";
    throw err;
  }

  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN", "EXPERT", "SCIENTIST"].includes(
    (req.user.role || "").toUpperCase()
  );
  const isAuthor = post.authorId?.toString() === req.user._id.toString();

  if (!isAdmin && !isAuthor) {
    const err = new Error("Not authorized to remove this post");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  post.moderationStatus = "REMOVED";
  post.moderatedBy = req.user._id;
  await post.save();

  res.status(200).json({
    success: true,
    message: "Post removed",
  });
});
