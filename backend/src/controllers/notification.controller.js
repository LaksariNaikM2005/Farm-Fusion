import Notification from "../models/notification.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const listUserNotifications = asyncHandler(async (req, res) => {
  const { unreadOnly } = req.query;
  const filter = { userId: req.user._id };

  if (unreadOnly === "true") {
    filter.isRead = false;
  }

  const notifications = await Notification.find(filter)
    .sort({ createdAt: -1 })
    .limit(50);

  const unreadCount = await Notification.countDocuments({
    userId: req.user._id,
    isRead: false,
  });

  res.status(200).json({
    success: true,
    data: {
      unreadCount,
      notifications,
    },
  });
});

export const markNotificationAsRead = asyncHandler(async (req, res) => {
  const { notificationId } = req.params;

  const notification = await Notification.findOne({
    _id: notificationId,
    userId: req.user._id,
  });

  if (!notification) {
    const err = new Error("Notification not found");
    err.statusCode = 404;
    err.code = "NOTIFICATION_NOT_FOUND";
    throw err;
  }

  notification.isRead = true;
  await notification.save();

  res.status(200).json({
    success: true,
    data: notification,
  });
});

export const markAllAsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { userId: req.user._id, isRead: false },
    { $set: { isRead: true } }
  );

  res.status(200).json({
    success: true,
    message: "All notifications marked as read",
  });
});

export const getUnreadCount = asyncHandler(async (req, res) => {
  const count = await Notification.countDocuments({
    userId: req.user._id,
    isRead: false,
  });

  res.status(200).json({
    success: true,
    data: { unreadCount: count },
  });
});
