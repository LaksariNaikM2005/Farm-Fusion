import { Router } from "express";
import { requireAuthentication, requireRole } from "../middleware/rbac.middleware.js";
import { ROLES } from "../models/user.model.js";
import {
  listInstitutions,
  getNearbyInstitutions,
  getInstitutionFilters,
  getInstitutionById,
  submitInstitutionVerificationRequest,
  getMyInstitutionVerificationRequests,
  listInstitutionVerificationRequests,
  reviewInstitutionVerificationRequest,
  createInstitution,
} from "../controllers/institution.controller.js";

const router = Router();

// Public institutional directory & filter endpoints
router.get("/", listInstitutions);
router.get("/filters", getInstitutionFilters);
router.get("/nearby", getNearbyInstitutions);

// Authenticated user verification requests (must precede /:id)
router.get("/verification-requests/me", requireAuthentication, getMyInstitutionVerificationRequests);
router.post("/verification-requests", requireAuthentication, submitInstitutionVerificationRequest);

// Admin institution management & verification review (must precede /:id)
router.get(
  "/admin/verification-requests",
  requireAuthentication,
  requireRole("ADMIN", ROLES.BUILDER_ADMIN, ROLES.CLIENT_ADMIN),
  listInstitutionVerificationRequests
);
router.patch(
  "/admin/verification-requests/:requestId/review",
  requireAuthentication,
  requireRole("ADMIN", ROLES.BUILDER_ADMIN, ROLES.CLIENT_ADMIN),
  reviewInstitutionVerificationRequest
);
router.post("/", requireAuthentication, requireRole(ROLES.BUILDER_ADMIN), createInstitution);

// Individual institution profile
router.get("/:id", getInstitutionById);

export default router;
