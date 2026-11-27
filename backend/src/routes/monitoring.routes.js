import express from "express";
import {
  getLiveMonitoring,
  listAutomationRules,
  createAutomationRule,
  toggleAutomationRule,
  deleteAutomationRule,
  runAutomationNow,
} from "../controllers/monitoring.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

// Real-time monitoring snapshot
router.get("/live", getLiveMonitoring);

// Automation CRUD & Execution
router.get("/rules", listAutomationRules);
router.post("/rules", createAutomationRule);
router.patch("/rules/:id/toggle", toggleAutomationRule);
router.delete("/rules/:id", deleteAutomationRule);
router.post("/run", runAutomationNow);

export default router;
