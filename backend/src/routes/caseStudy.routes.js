import { Router } from "express";
import { requireAuthentication } from "../middleware/rbac.middleware.js";
import {
  getCases,
  createCase,
  submitStudentAnalysis,
  validateCaseByExpert,
} from "../controllers/caseStudy.controller.js";

const router = Router();

router.get("/", getCases);
router.post("/", requireAuthentication, createCase);
router.post("/:id/analyze", requireAuthentication, submitStudentAnalysis);
router.post("/:id/validate", requireAuthentication, validateCaseByExpert);

export default router;
