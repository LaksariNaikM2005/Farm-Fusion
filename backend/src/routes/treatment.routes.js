import express from "express";
import {
  listDiseases,
  getDiseaseById,
  getDiseasesByCrop,
  buildTreatmentRecommendation,
  recordTreatmentFeedback,
  getAuditLogs,
  getCoverageSummary,
} from "../services/treatment.service.js";
import {
  validateRecommendRequest,
  validateFeedbackRequest,
} from "../services/treatmentValidator.service.js";

/**
 * Factory creating the Express Router for the Plant Disease Treatment Module.
 * Accepts existing Farm Fusion auth/RBAC middlewares so it stays decoupled and
 * cleanly testable standalone.
 */
export function createTreatmentRouter({
  requireAuthentication,
  optionalAuthentication,
  requireRole,
} = {}) {
  const router = express.Router();
  const passthrough = (req, res, next) => next();

  const optAuth = optionalAuthentication || passthrough;
  const reqAuth = requireAuthentication || ((req, res) =>
    res.status(401).json({ success: false, error: { code: "UNAUTHENTICATED", message: "Authentication required" } })
  );
  const reqAdminOrExpert = requireRole
    ? requireRole("ADMIN", "EXPERT")
    : (req, res, next) => {
        const role = String(req.user?.role || "").toUpperCase();
        if (["ADMIN", "BUILDER_ADMIN", "CLIENT_ADMIN", "EXPERT", "PROFESSOR", "SCIENTIST"].includes(role)) {
          return next();
        }
        return res.status(403).json({
          success: false,
          error: { code: "FORBIDDEN", message: "Access restricted to Admin or Agricultural Expert roles." },
        });
      };

  // GET /api/treatments/summary
  router.get("/summary", optAuth, (req, res) => {
    res.json({
      success: true,
      data: getCoverageSummary(),
    });
  });

  // GET /api/treatments/diseases
  router.get("/diseases", optAuth, (req, res) => {
    const { crop, category, status, search, includeUnknown } = req.query;
    const diseases = listDiseases({
      crop,
      category,
      status,
      search,
      includeUnknown: includeUnknown !== "false",
    });
    res.json({
      success: true,
      count: diseases.length,
      diseases,
      data: diseases,
    });
  });

  // GET /api/treatments/disease/:disease_id
  router.get("/disease/:disease_id", optAuth, (req, res) => {
    const record = getDiseaseById(decodeURIComponent(req.params.disease_id));
    if (!record) {
      return res.status(404).json({
        success: false,
        error: {
          code: "DISEASE_NOT_FOUND",
          message: `No treatment record found for '${req.params.disease_id}'.`,
        },
      });
    }
    res.json({
      success: true,
      disease: record,
      data: record,
    });
  });

  // GET /api/treatments/crop/:crop_name
  router.get("/crop/:crop_name", optAuth, (req, res) => {
    const cropName = decodeURIComponent(req.params.crop_name);
    const items = getDiseasesByCrop(cropName);
    res.json({
      success: true,
      crop: cropName,
      count: items.length,
      diseases: items,
      data: items,
    });
  });

  // POST /api/treatments/recommend
  router.post("/recommend", optAuth, (req, res) => {
    const check = validateRecommendRequest(req.body);
    if (!check.valid) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: check.errors.join("; "),
          details: check.errors,
        },
      });
    }

    const recommendation = buildTreatmentRecommendation(req.body, {
      userId: req.user?._id || req.user?.id || null,
    });

    res.json({
      success: true,
      recommendation,
      data: recommendation,
    });
  });

  // POST /api/treatments/feedback
  router.post("/feedback", reqAuth, (req, res) => {
    const check = validateFeedbackRequest(req.body);
    if (!check.valid) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: check.errors.join("; "),
          details: check.errors,
        },
      });
    }

    const entry = recordTreatmentFeedback(req.body, req.user?._id || req.user?.id || null);
    res.status(201).json({
      success: true,
      message: "Thank you for your feedback on this treatment advisory.",
      feedback: entry,
      data: entry,
    });
  });

  // GET /api/treatments/audit
  router.get("/audit", reqAuth, reqAdminOrExpert, (req, res) => {
    const logs = getAuditLogs(req.query.limit);
    res.json({
      success: true,
      count: logs.length,
      logs,
      data: logs,
    });
  });

  return router;
}

export default createTreatmentRouter;
