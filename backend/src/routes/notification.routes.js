import express from "express";
import {
  listUserNotifications,
  markNotificationAsRead,
  markAllAsRead,
  getUnreadCount,
} from "../controllers/notification.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

router.get("/", listUserNotifications);
router.get("/unread-count", getUnreadCount);
router.patch("/read-all", markAllAsRead);
router.patch("/:notificationId/read", markNotificationAsRead);

export default router;
