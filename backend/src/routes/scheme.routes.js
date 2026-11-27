import { Router } from "express";
import { requireAuthentication, requireRole, optionalAuthentication } from "../middleware/rbac.middleware.js";
import {
  getSchemes,
  getSchemeById,
  createScheme,
  updateScheme,
  deleteScheme,
  matchSchemes,
} from "../controllers/scheme.controller.js";

const router = Router();

router.get("/", getSchemes);
router.get("/match", optionalAuthentication, matchSchemes);
router.get("/:id", getSchemeById);
router.post("/match", optionalAuthentication, matchSchemes);
router.post("/", requireAuthentication, requireRole("ADMIN", "BUILDER_ADMIN", "CLIENT_ADMIN"), createScheme);
router.put("/:id", requireAuthentication, requireRole("ADMIN", "BUILDER_ADMIN", "CLIENT_ADMIN"), updateScheme);
router.delete("/:id", requireAuthentication, requireRole("ADMIN", "BUILDER_ADMIN", "CLIENT_ADMIN"), deleteScheme);

export default router;
