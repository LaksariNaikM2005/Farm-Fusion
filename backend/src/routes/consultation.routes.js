import express from "express";
import {
  bookAppointment,
  getMyAppointments,
  getAppointmentById,
  updateAppointmentStatus,
  shareAppointmentWhatsApp,
  submitReview,
  getMessages,
  sendMessage,
} from "../controllers/consultation.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

// Appointments (mounted at both /api/v1/appointments and /api/v1/consultations)
router.post("/appointments", bookAppointment);
router.get("/appointments", getMyAppointments);
router.get("/appointments/:id", getAppointmentById);
router.patch("/appointments/:id/status", updateAppointmentStatus);
router.put("/appointments/:id/status", updateAppointmentStatus);
router.post("/appointments/:id/share-whatsapp", shareAppointmentWhatsApp);
router.post("/appointments/:id/review", submitReview);

router.post("/", bookAppointment);
router.get("/", getMyAppointments);
router.get("/:id", getAppointmentById);
router.patch("/:id/status", updateAppointmentStatus);
router.put("/:id/status", updateAppointmentStatus);
router.post("/:id/share-whatsapp", shareAppointmentWhatsApp);
router.post("/:id/review", submitReview);

// Chat & Messages
router.get("/conversations/:id/messages", getMessages);
router.post("/conversations/:id/messages", sendMessage);

export default router;
