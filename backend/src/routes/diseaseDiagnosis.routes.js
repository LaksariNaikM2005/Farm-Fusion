import express from "express";
import multer from "multer";
import {
  diagnoseCrop,
  getFarmerDiagnoses,
  getDiagnosisById,
  escalateDiagnosis,
  reviewDiagnosis,
} from "../controllers/diseaseDiagnosis.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const router = express.Router();

router.use(requireAuthentication);

router.post("/upload", upload.single("file"), diagnoseCrop);
router.post("/detect", upload.single("file"), diagnoseCrop);
router.get("/", getFarmerDiagnoses);
router.get("/:id", getDiagnosisById);
router.patch("/:id/escalate", escalateDiagnosis);
router.patch("/:id/review", reviewDiagnosis);

export default router;
