import { Router } from "express";
import express from "express";
import { requireAuthentication } from "../middleware/rbac.middleware.js";
import {
  createCheckoutSession,
  confirmOrderPayment,
  stripeWebhook,
  getMyOrders,
  getOrderById,
} from "../controllers/order.controller.js";

const router = Router();

// Stripe Webhook (needs raw body if called directly)
router.post("/webhook", express.raw({ type: "application/json" }), stripeWebhook);

router.post("/checkout-session", requireAuthentication, createCheckoutSession);
router.post("/", requireAuthentication, createCheckoutSession);
router.get("/my-orders", requireAuthentication, getMyOrders);
router.get("/", requireAuthentication, getMyOrders);
router.post("/:id/pay", requireAuthentication, confirmOrderPayment);
router.get("/:id", requireAuthentication, getOrderById);

export default router;
