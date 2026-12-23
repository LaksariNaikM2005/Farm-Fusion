import express from "express";
import {
  createEquipment,
  listEquipment,
  getEquipmentById,
  bookEquipment,
  getMyBookings,
  getBookingById,
  confirmBookingPayment,
  cancelBooking,
} from "../controllers/equipment.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const router = express.Router();

// Publicly browse equipment
router.get("/", listEquipment);

// Authenticated booking views
router.get("/bookings/my", requireAuthentication, getMyBookings);
router.get("/bookings/:id", requireAuthentication, getBookingById);
router.post("/bookings/:id/pay", requireAuthentication, confirmBookingPayment);
router.patch("/bookings/:id/cancel", requireAuthentication, cancelBooking);

// Individual equipment item
router.get("/:id", getEquipmentById);

// Authenticated actions
router.post("/", requireAuthentication, createEquipment);
router.post("/bookings", requireAuthentication, bookEquipment);
router.post("/:id/book", requireAuthentication, bookEquipment);

export default router;
