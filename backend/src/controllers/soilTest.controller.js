import SoilTest from "../models/soilTest.model.js";
import Farm from "../models/farm.model.js";
import Plot from "../models/plot.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  evaluateDynamicCropRecommendations,
  calculateAdvancedProfitability,
} from "../services/cropIntelligence.service.js";

/**
 * Helper to compute ICAR-standard soil nutrient ratings and health score
 */
function calculateIcarSoilRatings(n, p, k, ph, oc) {
  // Nitrogen (kg/ha)
  let nitrogenRating = "MEDIUM";
  if (n < 280) nitrogenRating = "LOW";
  else if (n > 560) nitrogenRating = "HIGH";

  // Phosphorus (kg/ha)
  let phosphorusRating = "MEDIUM";
  if (p < 10) phosphorusRating = "LOW";
  else if (p > 25) phosphorusRating = "HIGH";

  // Potassium (kg/ha)
  let potassiumRating = "MEDIUM";
  if (k < 108) potassiumRating = "LOW";
  else if (k > 280) potassiumRating = "HIGH";

  // pH Category
  let phCategory = "NEUTRAL";
  if (ph < 6.0) phCategory = "ACIDIC";
  else if (ph >= 6.0 && ph <= 7.5) phCategory = "NEUTRAL";
  else if (ph > 7.5 && ph <= 8.5) phCategory = "ALKALINE";
  else if (ph > 8.5) phCategory = "STRONGLY_ALKALINE";

  // Calculate Health Index (0 to 100)
  let score = 70;
  if (nitrogenRating === "MEDIUM") score += 10;
  if (phosphorusRating === "MEDIUM") score += 10;
  if (potassiumRating === "MEDIUM") score += 10;
  if (phCategory === "NEUTRAL") score += 10;
  else if (phCategory === "STRONGLY_ALKALINE" || ph < 5.5) score -= 20;

  const healthIndexScore = Math.min(100, Math.max(10, score));

  // Generate actionable agronomic remediation guidance
  const recommendations = [];
  if (nitrogenRating === "LOW") {
    recommendations.push("Apply well-decomposed FYM (Farm Yard Manure) @ 5 tonnes/acre and treat with Azotobacter bio-fertilizer.");
  }
  if (phosphorusRating === "LOW") {
    recommendations.push("Supplement with Single Super Phosphate (SSP) or Rock Phosphate mixed with Phosphate Solubilizing Bacteria (PSB).");
  }
  if (potassiumRating === "LOW") {
    recommendations.push("Apply Muriate of Potash (MOP) or potash-rich organic biomass/wood ash before vegetative growth.");
  }
  if (phCategory === "ACIDIC") {
    recommendations.push("Apply agricultural lime (calcium carbonate) @ 2 quintals/acre 3 weeks before sowing to neutralize acidity.");
  } else if (phCategory === "ALKALINE" || phCategory === "STRONGLY_ALKALINE") {
    recommendations.push("Incorporate agricultural gypsum @ 1-2 tonnes/acre with green manuring (Dhaincha) to counter sodicity.");
  }

  return {
    ratings: {
      nitrogenRating,
      phosphorusRating,
      potassiumRating,
      phCategory,
      healthIndexScore,
    },
    recommendations,
  };
}

export const getMySoilTests = asyncHandler(async (req, res) => {
  const tests = await SoilTest.find({ farmerId: req.user._id })
    .populate("plotId", "name cropHistory areaAcres")
    .sort({ testDate: -1 });
  res.json({ success: true, data: tests, tests });
});

/**
 * Record a new Soil Test Report (Digital Soil Passport)
 * POST /api/v1/soil-tests
 */
export const createSoilTest = asyncHandler(async (req, res) => {
  const {
    farmId,
    plotId,
    testDate,
    labSource,
    certificateNumber,
    reportAttachmentUrl,
    nitrogen,
    phosphorus,
    potassium,
    ph,
    electricalConductivity,
    organicCarbonPercent,
    soilTexture,
  } = req.body;

  if (!farmId || !plotId || nitrogen === undefined || phosphorus === undefined || potassium === undefined || ph === undefined) {
    const err = new Error("farmId, plotId, N, P, K, and pH are required fields");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  // Verify plot ownership
  const farm = await Farm.findOne({ _id: farmId, farmerId: req.user._id });
  if (!farm) {
    const err = new Error("Farm not found or access denied");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const plot = await Plot.findOne({ _id: plotId, farmId });
  if (!plot) {
    const err = new Error("Plot does not belong to the specified farm");
    err.statusCode = 404;
    err.code = "PLOT_NOT_FOUND";
    throw err;
  }

  const { ratings, recommendations } = calculateIcarSoilRatings(
    Number(nitrogen),
    Number(phosphorus),
    Number(potassium),
    Number(ph),
    organicCarbonPercent ? Number(organicCarbonPercent) : undefined
  );

  const soilTest = await SoilTest.create({
    farmerId: req.user._id,
    farmId,
    plotId,
    testDate: testDate ? new Date(testDate) : new Date(),
    labSource: labSource || "Government Soil Testing Laboratory",
    certificateNumber,
    reportAttachmentUrl,
    nitrogen: Number(nitrogen),
    phosphorus: Number(phosphorus),
    potassium: Number(potassium),
    ph: Number(ph),
    electricalConductivity: electricalConductivity ? Number(electricalConductivity) : undefined,
    organicCarbonPercent: organicCarbonPercent ? Number(organicCarbonPercent) : undefined,
    soilTexture: soilTexture || "LOAMY",
    ratings,
    recommendations,
  });

  res.status(201).json({
    success: true,
    data: soilTest,
  });
});

/**
 * Get historical soil trend data for a specific plot (Formatted for Recharts charts)
 * GET /api/v1/soil-tests/plots/:plotId/history
 */
export const getPlotSoilHistory = asyncHandler(async (req, res) => {
  const { plotId } = req.params;

  const plot = await Plot.findById(plotId).populate("farmId");
  if (!plot) {
    const err = new Error("Plot not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  if (plot.farmId.farmerId.toString() !== req.user._id.toString() && !["BUILDER_ADMIN", "CLIENT_ADMIN"].includes(req.user.role)) {
    const err = new Error("Access denied to plot soil history");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const history = await SoilTest.find({ plotId })
    .sort({ testDate: 1 }) // Chronological order for Recharts time-series
    .lean();

  const chartSeries = history.map((t) => ({
    date: new Date(t.testDate).toLocaleDateString(),
    timestamp: t.testDate,
    nitrogen: t.nitrogen,
    phosphorus: t.phosphorus,
    potassium: t.potassium,
    ph: t.ph,
    healthScore: t.ratings?.healthIndexScore || 0,
  }));

  res.json({
    success: true,
    data: {
      plot: {
        id: plot._id,
        name: plot.name,
        acreage: plot.acreage,
      },
      chartSeries,
      records: history,
    },
  });
});

/**
 * Get latest soil test report for a plot
 * GET /api/v1/soil-tests/plots/:plotId/latest
 */
export const getLatestSoilTest = asyncHandler(async (req, res) => {
  const { plotId } = req.params;

  const latest = await SoilTest.findOne({ plotId })
    .sort({ testDate: -1 })
    .populate("plotId", "name acreage")
    .lean();

  if (!latest) {
    return res.json({
      success: true,
      data: null,
      message: "No soil tests recorded yet for this plot.",
    });
  }

  res.json({
    success: true,
    data: latest,
  });
});

/**
 * Advanced Dynamic Crop Recommendation Engine (18 crops, ICAR/UAS benchmarks, NPK gap & live APMC prices)
 * POST /api/v1/crops/recommend
 */
export const recommendCrops = asyncHandler(async (req, res) => {
  const result = evaluateDynamicCropRecommendations(req.body || {});
  res.json({
    success: true,
    soilParametersEvaluated: result.evaluated,
    totalEvaluated: result.totalEvaluated,
    phStatus: result.phStatus,
    topRecommendations: result.topRecommendations,
    comparisonMatrix: result.comparisonMatrix,
  });
});

/**
 * Advanced Crop Profitability, Break-Even & 5x5 Sensitivity Engine
 * POST /api/v1/crops/profit-estimate
 */
export const estimateCropProfit = asyncHandler(async (req, res) => {
  const result = calculateAdvancedProfitability(req.body || {});
  res.json({
    success: true,
    ...result,
  });
});
