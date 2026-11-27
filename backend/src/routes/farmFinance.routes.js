import express from "express";
import {
  recordExpense,
  recordHarvest,
  getCycleRoiAnalytics,
  getFarmFinanceSummary,
  getExpenses,
  createSimpleExpense,
  deleteExpense,
} from "../controllers/farmFinance.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

// Simple endpoints mounted at /api/v1/expenses
router.get("/", getExpenses);
router.post("/", createSimpleExpense);
router.delete("/:id", deleteExpense);

// Legacy/detailed endpoints
router.post("/expenses", recordExpense);
router.post("/harvests", recordHarvest);
router.get("/cycles/:cropCycleId/roi", getCycleRoiAnalytics);
router.get("/summary", getFarmFinanceSummary);

export default router;
