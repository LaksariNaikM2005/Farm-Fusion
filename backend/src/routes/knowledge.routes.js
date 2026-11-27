import { Router } from "express";
import { requireAuthentication, requireRole } from "../middleware/rbac.middleware.js";
import { getKnowledgeDocs, createKnowledgeDoc } from "../controllers/knowledge.controller.js";

const router = Router();

router.get("/", getKnowledgeDocs);
router.post("/", requireAuthentication, requireRole("ADMIN", "BUILDER_ADMIN", "CLIENT_ADMIN"), createKnowledgeDoc);

export default router;
