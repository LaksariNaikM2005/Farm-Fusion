import express from "express";
import { protect } from "../middleware/rbac.middleware.js";
import {
  getMyFarmerProfile,
  updateFarmerProfile,
  getEcoIndex,
  matchGovernmentSchemes,
} from "../controllers/farmerProfile.controller.js";

const router = express.Router();

// Protected profile routes
router.get("/me", protect, getMyFarmerProfile);
router.put("/me", protect, updateFarmerProfile);
router.get("/eco-index", protect, getEcoIndex);

// Scheme matching can be called authenticated or with body parameters
router.post("/match", protect, matchGovernmentSchemes);
router.get("/match", protect, matchGovernmentSchemes);

export default router;
