import express from "express";
import {
  createFarm,
  getMyFarms,
  getFarmById,
  createPlot,
} from "../controllers/farm.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

router.post("/", createFarm);
router.get("/", getMyFarms);
router.get("/:id", getFarmById);
router.post("/:id/plots", createPlot);

export default router;
