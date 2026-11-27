import express from "express";
import {
  createPost,
  listPosts,
  getPostById,
  addAnswer,
  toggleUpvotePost,
  reportPost,
  moderatePost,
  deletePost,
} from "../controllers/forum.controller.js";
import { requireAuthentication, requireRole } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

router.post("/", createPost);
router.get("/", listPosts);
router.get("/:postId", getPostById);
router.delete("/:postId", deletePost);
router.post("/:postId/answers", addAnswer);
router.post("/:postId/comment", addAnswer);
router.post("/:postId/comments", addAnswer);
router.post("/:postId/upvote", toggleUpvotePost);
router.put("/:postId/like", toggleUpvotePost);
router.post("/:postId/like", toggleUpvotePost);
router.post("/:postId/report", reportPost);
router.patch("/:postId/moderate", requireRole("BUILDER_ADMIN", "EXPERT", "SCIENTIST"), moderatePost);

export default router;
