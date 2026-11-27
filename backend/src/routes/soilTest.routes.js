import express from "express";
import {
  createSoilTest,
  getMySoilTests,
  getPlotSoilHistory,
  getLatestSoilTest,
  recommendCrops,
  estimateCropProfit,
} from "../controllers/soilTest.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

router.get("/", getMySoilTests);
router.post("/recommend", recommendCrops);
router.post("/profit-estimate", estimateCropProfit);
router.post("/", createSoilTest);
router.get("/plots/:plotId/history", getPlotSoilHistory);
router.get("/plots/:plotId/latest", getLatestSoilTest);

export default router;
