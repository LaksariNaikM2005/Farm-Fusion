import CropCycle, { CROP_STAGES } from "../models/cropCycle.model.js";
import FarmActivity from "../models/farmActivity.model.js";
import Farm from "../models/farm.model.js";
import Plot from "../models/plot.model.js";
import User from "../models/user.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  generateDefaultStageReminders,
  getActiveSmsProvider,
  processDueLifecycleSmsReminders,
  sendFarmerSms,
} from "../services/sms.service.js";

/**
 * Start a new 8-Stage Crop Cycle on a Plot (auto-schedules SMS stage reminders)
 * POST /api/v1/crop-cycles
 */
export const createCropCycle = asyncHandler(async (req, res) => {
  let { farmId, plotId, cropName, variety, season, year, targetYieldTonnes, startDate, smsEnabled = true, smsPhone = "", allocatedArea = 2.5 } = req.body;

  if (!cropName || !String(cropName).trim()) {
    const err = new Error("cropName is required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  // Allow streamlined creation from FarmLifecycle UI without pre-creating Farm/Plot manually
  let farm;
  if (farmId) {
    farm = await Farm.findOne({ _id: farmId, farmerId: req.user._id });
    if (!farm) {
      const err = new Error("Farm not found or access unauthorized");
      err.statusCode = 403;
      err.code = "FORBIDDEN";
      throw err;
    }
  } else {
    farm = await Farm.findOne({ farmerId: req.user._id });
    if (!farm) {
      farm = await Farm.create({
        farmerId: req.user._id,
        name: "Main Farm",
        location: { type: "Point", coordinates: [76.6394, 12.2958] },
        acreage: Number(allocatedArea) || 2.5,
      });
    }
    farmId = farm._id;
  }

  let plot;
  if (plotId) {
    plot = await Plot.findOne({ _id: plotId, farmId });
    if (!plot) {
      const err = new Error("Plot does not belong to specified farm");
      err.statusCode = 404;
      err.code = "PLOT_NOT_FOUND";
      throw err;
    }
  } else {
    plot = await Plot.findOne({ farmId });
    if (!plot) {
      plot = await Plot.create({
        farmId,
        name: "Primary Plot",
        acreage: Number(allocatedArea) || 2.5,
        soilType: "RED",
        irrigationSource: "DRIP",
      });
    }
    plotId = plot._id;
  }

  const resolvedStart = startDate ? new Date(startDate) : new Date();
  const cleanCrop = String(cropName).trim();
  const farmerUser = await User.findById(req.user._id).select("phone").lean();
  const resolvedPhone = String(smsPhone || farmerUser?.phone || "").trim();
  const defaultReminders = generateDefaultStageReminders(cleanCrop, resolvedStart);

  const cropCycle = await CropCycle.create({
    farmerId: req.user._id,
    farmId,
    plotId,
    cropName: cleanCrop,
    variety: variety ? String(variety).trim() : "",
    season: season || "KHARIF",
    year: year || new Date().getFullYear(),
    currentStage: "PLAN",
    stageHistory: [
      {
        stage: "PLAN",
        enteredAt: new Date(),
        notes: "Crop cycle initiated in planning stage.",
      },
    ],
    startDate: resolvedStart,
    expectedHarvestDate: defaultReminders.find((r) => r.stage === "HARVEST")?.scheduledFor,
    targetYieldTonnes: targetYieldTonnes ? Number(targetYieldTonnes) : undefined,
    status: "ACTIVE",
    smsEnabled: smsEnabled !== false,
    smsPhone: resolvedPhone,
    smsReminders: defaultReminders,
  });

  res.status(201).json({
    success: true,
    smsProvider: getActiveSmsProvider(),
    cycle: cropCycle,
    data: cropCycle,
  });
});

/**
 * Enforce 8-Stage Farming Lifecycle Transitions + trigger stage SMS notification
 * PATCH /api/v1/crop-cycles/:id/transition
 */
export const transitionStage = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const nextStage = (req.body.nextStage || req.body.stage || "").toUpperCase();
  const { notes, actualHarvestDate, actualYieldTonnes } = req.body;

  const cycle = await CropCycle.findOne({ _id: id, farmerId: req.user._id });
  if (!cycle) {
    const err = new Error("Crop cycle not found or access unauthorized");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  if (cycle.status !== "ACTIVE") {
    const err = new Error(`Cannot transition a crop cycle in ${cycle.status} status`);
    err.statusCode = 400;
    err.code = "CYCLE_INACTIVE";
    throw err;
  }

  const currentIdx = CROP_STAGES.indexOf(cycle.currentStage);
  const nextIdx = CROP_STAGES.indexOf(nextStage);

  if (nextIdx === -1) {
    const err = new Error(`Invalid stage '${nextStage}'. Allowed stages: ${CROP_STAGES.join(", ")}`);
    err.statusCode = 400;
    err.code = "INVALID_STAGE";
    throw err;
  }

  if (nextIdx !== currentIdx + 1) {
    const expectedNext = CROP_STAGES[currentIdx + 1];
    const err = new Error(
      `Illegal stage jump from '${cycle.currentStage}' to '${nextStage}'. Sequential progression requires transitioning to '${expectedNext}'.`
    );
    err.statusCode = 400;
    err.code = "INVALID_STAGE_TRANSITION";
    throw err;
  }

  cycle.currentStage = nextStage;
  cycle.stageHistory.push({
    stage: nextStage,
    enteredAt: new Date(),
    notes: notes || `Transitioned to ${nextStage}`,
  });

  if (nextStage === "PLANT" && !cycle.sowingDate) cycle.sowingDate = new Date();
  if (nextStage === "HARVEST") {
    cycle.actualHarvestDate = actualHarvestDate ? new Date(actualHarvestDate) : new Date();
    if (actualYieldTonnes !== undefined) cycle.actualYieldTonnes = Number(actualYieldTonnes);
  }
  if (nextStage === "ANALYZE") cycle.status = "COMPLETED";

  // Trigger stage-transition SMS immediately if enabled
  let smsDispatch = null;
  if (cycle.smsEnabled !== false) {
    const farmer = await User.findById(req.user._id).select("phone").lean();
    const targetPhone = cycle.smsPhone || farmer?.phone || "";
    const msg = `Farm Fusion Update: Your ${cycle.cropName} cycle has moved to the ${nextStage} stage. Open Farm Lifecycle for your stage checklist.`;
    smsDispatch = await sendFarmerSms({
      to: targetPhone,
      message: msg,
      meta: { cropCycleId: String(cycle._id), cropName: cycle.cropName, stage: nextStage, trigger: "STAGE_TRANSITION" },
    });

    // Update matching scheduled reminder status if still pending
    const matching = cycle.smsReminders?.find((r) => r.stage === nextStage && r.status === "PENDING");
    if (matching) {
      matching.status = smsDispatch.status;
      matching.sentAt = new Date();
      matching.provider = smsDispatch.provider;
      matching.providerMessageId = smsDispatch.providerMessageId || "";
      matching.error = smsDispatch.error || "";
    }
  }

  await cycle.save();

  res.json({
    success: true,
    message: `Crop cycle transitioned to ${nextStage} stage.`,
    smsDispatch,
    data: cycle,
  });
});

/**
 * Update SMS preferences (phone & enable/disable)
 * PATCH /api/v1/crop-cycles/:id/sms-settings
 */
export const updateSmsSettings = asyncHandler(async (req, res) => {
  const { smsEnabled, smsPhone } = req.body;
  const cycle = await CropCycle.findOne({ _id: req.params.id, farmerId: req.user._id });
  if (!cycle) {
    const err = new Error("Crop cycle not found");
    err.statusCode = 404;
    throw err;
  }

  if (typeof smsEnabled === "boolean") cycle.smsEnabled = smsEnabled;
  if (smsPhone !== undefined) cycle.smsPhone = String(smsPhone).trim();
  if (!cycle.smsReminders || cycle.smsReminders.length === 0) {
    cycle.smsReminders = generateDefaultStageReminders(cycle.cropName, cycle.startDate);
  }
  await cycle.save();

  res.json({
    success: true,
    smsProvider: getActiveSmsProvider(),
    smsEnabled: cycle.smsEnabled,
    smsPhone: cycle.smsPhone,
    smsReminders: cycle.smsReminders,
  });
});

/**
 * Add a custom scheduled SMS reminder
 * POST /api/v1/crop-cycles/:id/reminders
 */
export const addSmsReminder = asyncHandler(async (req, res) => {
  const { stage, scheduledFor, message } = req.body;
  const cycle = await CropCycle.findOne({ _id: req.params.id, farmerId: req.user._id });
  if (!cycle) {
    const err = new Error("Crop cycle not found");
    err.statusCode = 404;
    throw err;
  }
  const safeStage = CROP_STAGES.includes(String(stage || "").toUpperCase())
    ? String(stage).toUpperCase()
    : cycle.currentStage;
  const dt = new Date(scheduledFor);
  if (!scheduledFor || Number.isNaN(dt.getTime()) || !message || !String(message).trim()) {
    const err = new Error("Valid scheduledFor date/time and message are required");
    err.statusCode = 400;
    throw err;
  }

  cycle.smsReminders.push({
    stage: safeStage,
    scheduledFor: dt,
    message: String(message).trim().slice(0, 320),
    status: "PENDING",
    provider: getActiveSmsProvider(),
  });
  await cycle.save();

  res.status(201).json({
    success: true,
    smsProvider: getActiveSmsProvider(),
    smsReminders: cycle.smsReminders,
  });
});

/**
 * Trigger a specific SMS reminder immediately
 * POST /api/v1/crop-cycles/:id/reminders/:reminderId/send-now
 */
export const sendReminderNow = asyncHandler(async (req, res) => {
  const cycle = await CropCycle.findOne({ _id: req.params.id, farmerId: req.user._id });
  if (!cycle) {
    const err = new Error("Crop cycle not found");
    err.statusCode = 404;
    throw err;
  }

  const reminder = cycle.smsReminders.id(req.params.reminderId);
  if (!reminder) {
    const err = new Error("SMS reminder not found");
    err.statusCode = 404;
    throw err;
  }

  const farmer = await User.findById(req.user._id).select("phone").lean();
  const targetPhone = req.body.phone || cycle.smsPhone || farmer?.phone || "";
  const dispatch = await sendFarmerSms({
    to: targetPhone,
    message: reminder.message,
    meta: { cropCycleId: String(cycle._id), cropName: cycle.cropName, stage: reminder.stage, reminderId: String(reminder._id), manual: true },
  });

  reminder.status = dispatch.status;
  reminder.sentAt = new Date();
  reminder.provider = dispatch.provider;
  reminder.providerMessageId = dispatch.providerMessageId || "";
  reminder.error = dispatch.error || "";
  await cycle.save();

  res.json({
    success: true,
    dispatch,
    smsReminders: cycle.smsReminders,
  });
});

/**
 * Process all due SMS reminders on demand
 * POST /api/v1/crop-cycles/reminders/dispatch-due
 */
export const dispatchDueReminders = asyncHandler(async (req, res) => {
  const summary = await processDueLifecycleSmsReminders();
  res.json({
    success: true,
    provider: getActiveSmsProvider(),
    ...summary,
  });
});

/**
 * Log a stage-specific farm activity
 * POST /api/v1/crop-cycles/:id/activities
 */
export const recordActivity = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { activityType, activityDate, description, inputsUsed, laborHoursSpent, costIncurredCents, photos } = req.body;

  const cycle = await CropCycle.findOne({ _id: id, farmerId: req.user._id });
  if (!cycle) {
    const err = new Error("Crop cycle not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  if (!activityType) {
    const err = new Error("activityType is required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const activity = await FarmActivity.create({
    cropCycleId: cycle._id,
    farmerId: req.user._id,
    plotId: cycle.plotId,
    stage: cycle.currentStage,
    activityType,
    activityDate: activityDate ? new Date(activityDate) : new Date(),
    description: description || "",
    inputsUsed: Array.isArray(inputsUsed) ? inputsUsed : [],
    laborHoursSpent: laborHoursSpent ? Number(laborHoursSpent) : 0,
    costIncurredCents: costIncurredCents ? Math.round(Number(costIncurredCents)) : 0,
    photos: Array.isArray(photos) ? photos : [],
  });

  res.status(201).json({
    success: true,
    data: activity,
  });
});

/**
 * Get all activities for a crop cycle
 * GET /api/v1/crop-cycles/:id/activities
 */
export const getCycleActivities = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const activities = await FarmActivity.find({ cropCycleId: id })
    .sort({ activityDate: -1 })
    .lean();

  res.json({
    success: true,
    data: activities,
  });
});

/**
 * List crop cycles for authenticated farmer (auto-hydrates default reminders if missing)
 * GET /api/v1/crop-cycles
 */
export const getMyCropCycles = asyncHandler(async (req, res) => {
  const { plotId, status } = req.query;
  const filter = { farmerId: req.user._id };

  if (plotId) filter.plotId = plotId;
  if (status) filter.status = status.toUpperCase();

  const farmer = await User.findById(req.user._id).select("phone").lean();
  const cycles = await CropCycle.find(filter)
    .populate("farmId", "name location")
    .populate("plotId", "name acreage")
    .sort({ createdAt: -1 });

  const formattedCycles = [];
  for (const c of cycles) {
    if (!c.smsReminders || c.smsReminders.length === 0) {
      c.smsReminders = generateDefaultStageReminders(c.cropName, c.startDate);
      if (!c.smsPhone && farmer?.phone) c.smsPhone = farmer.phone;
      await c.save();
    }
    formattedCycles.push({
      _id: c._id,
      id: c._id,
      cropName: c.cropName,
      variety: c.variety,
      season: c.season,
      stage: c.currentStage,
      currentStage: c.currentStage,
      plotName: c.plotId?.name || "Main Plot",
      allocatedArea: c.plotId?.acreage || 2.5,
      targetYieldTonnes: c.targetYieldTonnes || 4.2,
      targetYieldKg: Math.round((c.targetYieldTonnes || 4.2) * 1000),
      status: c.status,
      startDate: c.startDate,
      expectedHarvestDate: c.expectedHarvestDate,
      smsEnabled: c.smsEnabled !== false,
      smsPhone: c.smsPhone || farmer?.phone || "",
      smsReminders: [...(c.smsReminders || [])].sort((a, b) => new Date(a.scheduledFor) - new Date(b.scheduledFor)),
    });
  }

  res.json({
    success: true,
    smsProvider: getActiveSmsProvider(),
    farmerPhone: farmer?.phone || "",
    cycles: formattedCycles,
    data: formattedCycles,
  });
});
