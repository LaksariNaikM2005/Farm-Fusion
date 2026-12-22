import express from "express";
import {
  createCropCycle,
  transitionStage,
  recordActivity,
  getCycleActivities,
  getMyCropCycles,
  updateSmsSettings,
  addSmsReminder,
  sendReminderNow,
  dispatchDueReminders,
} from "../controllers/cropCycle.controller.js";
import { requireAuthentication } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

router.post("/", createCropCycle);
router.get("/", getMyCropCycles);
router.post("/reminders/dispatch-due", dispatchDueReminders);
router.patch("/:id/transition", transitionStage);
router.put("/:id/stage", transitionStage);
router.patch("/:id/stage", transitionStage);
router.patch("/:id/sms-settings", updateSmsSettings);
router.post("/:id/reminders", addSmsReminder);
router.post("/:id/reminders/:reminderId/send-now", sendReminderNow);
router.post("/:id/activities", recordActivity);
router.get("/:id/activities", getCycleActivities);

export default router;
