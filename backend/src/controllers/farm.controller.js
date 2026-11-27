import Farm from "../models/farm.model.js";
import Plot from "../models/plot.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * Create a new farm
 * POST /api/v1/farms
 */
export const createFarm = asyncHandler(async (req, res) => {
  const { name, location, acreage } = req.body;

  if (!name || !acreage) {
    const err = new Error("Farm name and acreage are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const farm = await Farm.create({
    name: name.trim(),
    location: location || { type: "Point", coordinates: [0, 0] },
    acreage: Number(acreage),
    farmerId: req.user._id,
  });

  res.status(201).json({
    success: true,
    data: farm,
  });
});

/**
 * List all farms belonging to the authenticated farmer
 * GET /api/v1/farms
 */
export const getMyFarms = asyncHandler(async (req, res) => {
  const farms = await Farm.find({ farmerId: req.user._id }).sort({ createdAt: -1 });

  res.json({
    success: true,
    data: farms,
  });
});

/**
 * Get farm by ID with subplots
 * GET /api/v1/farms/:id
 */
export const getFarmById = asyncHandler(async (req, res) => {
  const farm = await Farm.findOne({ _id: req.params.id, farmerId: req.user._id });
  if (!farm) {
    const err = new Error("Farm not found or access unauthorized");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const plots = await Plot.find({ farmId: farm._id });

  res.json({
    success: true,
    data: {
      ...farm.toObject(),
      plots,
    },
  });
});

/**
 * Add a plot to a farm
 * POST /api/v1/farms/:id/plots
 */
export const createPlot = asyncHandler(async (req, res) => {
  const { name, acreage, gps, irrigationSource } = req.body;

  const farm = await Farm.findOne({ _id: req.params.id, farmerId: req.user._id });
  if (!farm) {
    const err = new Error("Parent farm not found or access unauthorized");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const plot = await Plot.create({
    farmId: farm._id,
    name: name.trim(),
    acreage: Number(acreage),
    gps: gps || { type: "Point", coordinates: [0, 0] },
    irrigationSource: irrigationSource || "RAIN_FED",
  });

  res.status(201).json({
    success: true,
    data: plot,
  });
});
