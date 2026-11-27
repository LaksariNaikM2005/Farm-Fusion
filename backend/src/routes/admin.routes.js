import { Router } from "express";
import { requireAuthentication, requireRole } from "../middleware/rbac.middleware.js";
import { ROLES } from "../models/user.model.js";
import {
  getAnalytics,
  getUsers,
  updateUser,
  reviewSpecialistVerification,
  listInvitations,
  revokeInvitation,
  createOrganization,
  listOrganizations,
  updateOrganization,
  getAllOrders,
  getAllAppointments,
  getForumPosts,
} from "../controllers/admin.controller.js";

const router = Router();

router.use(requireAuthentication, requireRole("ADMIN", ROLES.BUILDER_ADMIN, ROLES.CLIENT_ADMIN));

router.get("/analytics", getAnalytics);
router.get("/users", getUsers);
router.put("/users/:id", updateUser);
router.patch("/users/:userId/verify", reviewSpecialistVerification);

router.get("/invitations", listInvitations);
router.patch("/invitations/:invitationId/revoke", revokeInvitation);

router.get("/organizations", listOrganizations);
router.post("/organizations", requireRole(ROLES.BUILDER_ADMIN), createOrganization);
router.patch("/organizations/:orgId", requireRole(ROLES.BUILDER_ADMIN), updateOrganization);

router.get("/orders", getAllOrders);
router.get("/appointments", getAllAppointments);
router.get("/forum", getForumPosts);

export default router;
