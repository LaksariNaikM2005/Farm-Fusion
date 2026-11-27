import { Router } from "express";
import { requireAuthentication } from "../middleware/rbac.middleware.js";
import { createReview, getReviews } from "../controllers/review.controller.js";

const router = Router();

router.get("/", getReviews);
router.post("/", requireAuthentication, createReview);

export default router;
