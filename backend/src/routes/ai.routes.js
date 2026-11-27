import { Router } from "express";
import { requireAuthentication } from "../middleware/rbac.middleware.js";
import { askCopilot } from "../controllers/aiCopilot.controller.js";

const router = Router();

router.post("/copilot", requireAuthentication, askCopilot);

export default router;
