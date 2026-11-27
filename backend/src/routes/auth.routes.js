import express from "express";
import { login } from "../controllers/login.controller.js";
import {
  register,
  applySpecialist,
  acceptInvitation,
  generateInvitation,
  generateAdminPasswordResetCode,
  confirmAdminPasswordReset,
  updateProfile,
} from "../controllers/auth.controller.js";
import { requireAuthentication, requireRole } from "../middleware/rbac.middleware.js";
import { ROLES } from "../models/user.model.js";

const router = express.Router();

// Public auth endpoints
router.post("/login", login);
router.post("/register", register);
router.post("/specialist-apply", applySpecialist);
router.post("/apply-specialist", applySpecialist);
router.post("/invitations/accept", acceptInvitation);
router.post("/admin/password-reset/confirm", confirmAdminPasswordReset);
router.put("/update-profile", requireAuthentication, updateProfile);

// Admin invitation generation (admin roles enforced to Super Admin BUILDER_ADMIN in controller)
router.post(
  "/invitations/generate",
  requireAuthentication,
  requireRole("BUILDER_ADMIN", "CLIENT_ADMIN"),
  generateInvitation
);

// Super Admin ONLY: Generate time-limited admin password reset code
router.post(
  "/admin/password-reset/generate",
  requireAuthentication,
  requireRole(ROLES.BUILDER_ADMIN),
  generateAdminPasswordResetCode
);

export default router;
