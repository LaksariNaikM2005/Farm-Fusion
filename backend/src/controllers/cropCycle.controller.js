import CropCycle, { CROP_STAGES } from "../models/cropCycle.model.js";
import FarmActivity from "../models/farmActivity.model.js";
import Farm from "../models/farm.model.js";
import Plot from "../models/plot.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * Start a new 8-Stage Crop Cycle on a Plot
 * POST /api/v1/crop-cycles
 */
export const createCropCycle = asyncHandler(async (req, res) => {
  const { farmId, plotId, cropName, variety, season, year, targetYieldTonnes } = req.body;

  if (!farmId || !plotId || !cropName) {
    const err = new Error("farmId, plotId, and cropName are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  // Verify plot ownership
  const farm = await Farm.findOne({ _id: farmId, farmerId: req.user._id });
  if (!farm) {
    const err = new Error("Farm not found or access unauthorized");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const plot = await Plot.findOne({ _id: plotId, farmId });
  if (!plot) {
    const err = new Error("Plot does not belong to specified farm");
    err.statusCode = 404;
    err.code = "PLOT_NOT_FOUND";
    throw err;
  }

  const cropCycle = await CropCycle.create({
    farmerId: req.user._id,
    farmId,
    plotId,
    cropName: cropName.trim(),
    variety: variety ? variety.trim() : "",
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
    targetYieldTonnes: targetYieldTonnes ? Number(targetYieldTonnes) : undefined,
    status: "ACTIVE",
  });

  res.status(201).json({
    success: true,
    data: cropCycle,
  });
});

/**
 * Enforce 8-Stage Farming Lifecycle Transitions
 * PATCH /api/v1/crop-cycles/:id/transition
 *
 * Sequence: PLAN → PREPARE → PLANT → GROW → MONITOR → HARVEST → SELL → ANALYZE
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

  // Enforce sequential transition without illegal skipping
  if (nextIdx !== currentIdx + 1) {
    const expectedNext = CROP_STAGES[currentIdx + 1];
    const err = new Error(
      `Illegal stage jump from '${cycle.currentStage}' to '${nextStage}'. Sequential progression requires transitioning to '${expectedNext}'.`
    );
    err.statusCode = 400;
    err.code = "INVALID_STAGE_TRANSITION";
    throw err;
  }

  // Update stage and append to history
  cycle.currentStage = nextStage;
  cycle.stageHistory.push({
    stage: nextStage,
    enteredAt: new Date(),
    notes: notes || `Transitioned to ${nextStage}`,
  });

  if (nextStage === "PLANT" && !cycle.sowingDate) {
    cycle.sowingDate = new Date();
  }

  if (nextStage === "HARVEST") {
    cycle.actualHarvestDate = actualHarvestDate ? new Date(actualHarvestDate) : new Date();
    if (actualYieldTonnes !== undefined) {
      cycle.actualYieldTonnes = Number(actualYieldTonnes);
    }
  }

  if (nextStage === "ANALYZE") {
    cycle.status = "COMPLETED";
  }

  await cycle.save();

  res.json({
    success: true,
    message: `Crop cycle transitioned to ${nextStage} stage.`,
    data: cycle,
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
    stage: cycle.currentStage, // Automatically tied to active lifecycle stage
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
 * List crop cycles for authenticated farmer
 * GET /api/v1/crop-cycles
 */
export const getMyCropCycles = asyncHandler(async (req, res) => {
  const { plotId, status } = req.query;
  const filter = { farmerId: req.user._id };

  if (plotId) filter.plotId = plotId;
  if (status) filter.status = status.toUpperCase();

  const cycles = await CropCycle.find(filter)
    .populate("farmId", "name location")
    .populate("plotId", "name acreage")
    .sort({ createdAt: -1 })
    .lean();

  const formattedCycles = cycles.map((c) => ({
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
    expectedHarvestDate: c.expectedHarvestDate || c.targetHarvestDate,
  }));

  res.json({
    success: true,
    cycles: formattedCycles,
    data: formattedCycles,
  });
});
