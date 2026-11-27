import express from "express";
import {
  createAnimal,
  listAnimals,
  getAnimalById,
  updateAnimal,
  addHealthRecord,
  getHealthSchedule,
  getLivestockSummary,
  listAllHealthRecords,
  aiSymptomCheck,
} from "../controllers/livestock.controller.js";
import { requireAuthentication, requireRole } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

router.get("/animals", listAnimals);
router.get("/records", listAllHealthRecords);
router.post("/ai-symptom-check", aiSymptomCheck);

router.post("/", requireRole("FARMER", "BUILDER_ADMIN"), createAnimal);
router.get("/", listAnimals);
router.get("/summary", getLivestockSummary);
router.get("/alerts", getHealthSchedule);
router.get("/:animalId", getAnimalById);
router.patch("/:animalId", requireRole("FARMER", "BUILDER_ADMIN"), updateAnimal);
router.post(
  "/:animalId/health-records",
  requireRole("FARMER", "EXPERT", "BUILDER_ADMIN"),
  addHealthRecord
);

export default router;
