import express from "express";
import {
  createCropCycle,
  transitionStage,
  recordActivity,
  getCycleActivities,
  getMyCropCycles,
} from "../controllers/cropCycle.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

router.post("/", createCropCycle);
router.get("/", getMyCropCycles);
router.patch("/:id/transition", transitionStage);
router.put("/:id/stage", transitionStage);
router.patch("/:id/stage", transitionStage);
router.post("/:id/activities", recordActivity);
router.get("/:id/activities", getCycleActivities);

export default router;
