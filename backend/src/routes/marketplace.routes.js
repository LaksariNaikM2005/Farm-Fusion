import express from "express";
import multer from "multer";
import {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  checkoutOrder,
  stripeWebhook,
  getMyOrders,
} from "../controllers/marketplace.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const router = express.Router();

// Products (supports both /products and root when mounted at /api/v1/products)
router.get("/products", listProducts);
router.get("/products/:id", getProductById);
router.post("/products", requireAuthentication, upload.array("images", 5), createProduct);
router.put("/products/:id", requireAuthentication, updateProduct);
router.delete("/products/:id", requireAuthentication, deleteProduct);

router.get("/", listProducts);
router.get("/:id", getProductById);
router.post("/", requireAuthentication, upload.array("images", 5), createProduct);
router.put("/:id", requireAuthentication, updateProduct);
router.delete("/:id", requireAuthentication, deleteProduct);

// Orders
router.post("/orders/checkout", requireAuthentication, checkoutOrder);
router.get("/orders/my", requireAuthentication, getMyOrders);

// Webhook (unauthenticated because it is called by Stripe servers)
router.post("/webhooks/stripe", stripeWebhook);

export default router;
