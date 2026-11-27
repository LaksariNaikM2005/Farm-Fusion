import { Router } from "express";
import { requireAuthentication } from "../middleware/rbac.middleware.js";
import { getFarmAnalytics } from "../controllers/analytics.controller.js";

const router = Router();

router.get("/overview", requireAuthentication, getFarmAnalytics);

export default router;
