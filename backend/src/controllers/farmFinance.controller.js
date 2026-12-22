import FarmExpense from "../models/farmExpense.model.js";
import FarmHarvest from "../models/farmHarvest.model.js";
import CropCycle from "../models/cropCycle.model.js";
import Farm from "../models/farm.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * Record a categorized farm expense
 * POST /api/v1/finance/expenses
 */
export const recordExpense = asyncHandler(async (req, res) => {
  const { farmId, plotId, cropCycleId, category, title, amountCents, expenseDate, vendorName, receiptUrl, notes } = req.body;

  if (!farmId || !category || !title || amountCents === undefined || Number(amountCents) <= 0) {
    const err = new Error("farmId, category, title, and positive amountCents are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const farm = await Farm.findOne({ _id: farmId, farmerId: req.user._id });
  if (!farm) {
    const err = new Error("Farm not found or access denied");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const expense = await FarmExpense.create({
    farmerId: req.user._id,
    farmId,
    plotId,
    cropCycleId,
    category: category.toUpperCase(),
    title: title.trim(),
    amountCents: Math.round(Number(amountCents)),
    expenseDate: expenseDate ? new Date(expenseDate) : new Date(),
    vendorName: vendorName ? vendorName.trim() : "",
    receiptUrl,
    notes: notes ? notes.trim() : "",
  });

  res.status(201).json({
    success: true,
    data: expense,
  });
});

/**
 * Record a crop harvest and revenue
 * POST /api/v1/finance/harvests
 */
export const recordHarvest = asyncHandler(async (req, res) => {
  const { cropCycleId, harvestDate, totalYieldTonnes, soldYieldTonnes, storedYieldTonnes, totalRevenueCents, buyerName, saleChannel, notes } = req.body;

  if (!cropCycleId || totalYieldTonnes === undefined || totalRevenueCents === undefined) {
    const err = new Error("cropCycleId, totalYieldTonnes, and totalRevenueCents are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const cycle = await CropCycle.findOne({ _id: cropCycleId, farmerId: req.user._id });
  if (!cycle) {
    const err = new Error("Crop cycle not found or access denied");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const harvest = await FarmHarvest.create({
    farmerId: req.user._id,
    farmId: cycle.farmId,
    plotId: cycle.plotId,
    cropCycleId,
    cropName: cycle.cropName,
    harvestDate: harvestDate ? new Date(harvestDate) : new Date(),
    totalYieldTonnes: Number(totalYieldTonnes),
    soldYieldTonnes: soldYieldTonnes ? Number(soldYieldTonnes) : Number(totalYieldTonnes),
    storedYieldTonnes: storedYieldTonnes ? Number(storedYieldTonnes) : 0,
    totalRevenueCents: Math.round(Number(totalRevenueCents)),
    buyerName: buyerName ? buyerName.trim() : "",
    saleChannel: saleChannel || "APMC_MANDI",
    notes: notes ? notes.trim() : "",
  });

  // Update actual yield in the parent crop cycle
  cycle.actualYieldTonnes = Number(totalYieldTonnes);
  await cycle.save();

  res.status(201).json({
    success: true,
    data: harvest,
  });
});

/**
 * Compute Net Profit and Return on Investment (ROI) for a Crop Cycle
 * GET /api/v1/finance/cycles/:cropCycleId/roi
 *
 * Formulas:
 * Net Profit (P) = Total Revenue (R) - Total Expenses (E)
 * ROI (%) = (Net Profit / Total Expenses) * 100
 */
export const getCycleRoiAnalytics = asyncHandler(async (req, res) => {
  const { cropCycleId } = req.params;

  const cycle = await CropCycle.findOne({ _id: cropCycleId, farmerId: req.user._id })
    .populate("farmId", "name")
    .populate("plotId", "name acreage");

  if (!cycle) {
    const err = new Error("Crop cycle not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const [expenses, harvests] = await Promise.all([
    FarmExpense.find({ cropCycleId }).lean(),
    FarmHarvest.find({ cropCycleId }).lean(),
  ]);

  const totalExpenseCents = expenses.reduce((acc, curr) => acc + (curr.amountCents || 0), 0);
  const totalRevenueCents = harvests.reduce((acc, curr) => acc + (curr.totalRevenueCents || 0), 0);

  const netProfitCents = totalRevenueCents - totalExpenseCents;

  const roiPercent =
    totalExpenseCents > 0
      ? Number(((netProfitCents / totalExpenseCents) * 100).toFixed(2))
      : 0;

  // Breakdown expenses by category
  const categoryBreakdown = {};
  for (const exp of expenses) {
    categoryBreakdown[exp.category] = (categoryBreakdown[exp.category] || 0) + exp.amountCents;
  }

  res.json({
    success: true,
    data: {
      cropCycle: {
        id: cycle._id,
        cropName: cycle.cropName,
        variety: cycle.variety,
        season: cycle.season,
        currentStage: cycle.currentStage,
        plotName: cycle.plotId?.name,
        acreage: cycle.plotId?.acreage || 1,
      },
      financialMetrics: {
        totalExpenseCents,
        totalRevenueCents,
        netProfitCents,
        roiPercent,
        isProfitable: netProfitCents > 0,
        currency: "INR", // 100 cents = ₹1.00
      },
      categoryBreakdown,
      expenseCount: expenses.length,
      harvestCount: harvests.length,
    },
  });
});

/**
 * Get Overall Farm Financial Summary across all crops and farms
 * GET /api/v1/finance/summary
 */
export const getFarmFinanceSummary = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;

  const [expenses, harvests] = await Promise.all([
    FarmExpense.find({ farmerId }).lean(),
    FarmHarvest.find({ farmerId }).lean(),
  ]);

  const totalExpenseCents = expenses.reduce((acc, curr) => acc + (curr.amountCents || 0), 0);
  const totalRevenueCents = harvests.reduce((acc, curr) => acc + (curr.totalRevenueCents || 0), 0);
  const netProfitCents = totalRevenueCents - totalExpenseCents;

  const roiPercent =
    totalExpenseCents > 0
      ? Number(((netProfitCents / totalExpenseCents) * 100).toFixed(2))
      : 0;

  res.json({
    success: true,
    data: {
      totalExpenseCents,
      totalRevenueCents,
      netProfitCents,
      roiPercent,
      totalExpensesLogged: expenses.length,
      totalHarvestsLogged: harvests.length,
    },
  });
});

/**
 * Get all expenses formatted for the farmer ExpenseTracker UI
 * GET /api/v1/expenses
 */
export const getExpenses = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;
  const rawExpenses = await FarmExpense.find({ farmerId }).sort({ expenseDate: -1 }).lean();

  const categorySummary = {};
  let totalExpenses = 0;

  const expenses = rawExpenses.map((e) => {
    const amt = (e.amountCents || 0) / 100;
    totalExpenses += amt;
    categorySummary[e.category] = (categorySummary[e.category] || 0) + amt;
    // Extract cropName/season metadata if encoded in notes or stored directly
    const cropMatch = typeof e.notes === "string" ? e.notes.match(/\[Crop:\s*([^\]]+)\]/i) : null;
    const seasonMatch = typeof e.notes === "string" ? e.notes.match(/\[Season:\s*([^\]]+)\]/i) : null;
    return {
      _id: e._id,
      id: e._id,
      title: e.title,
      amount: amt,
      category: e.category,
      cropName: e.cropName || (cropMatch ? cropMatch[1].trim() : "General"),
      season: e.season || (seasonMatch ? seasonMatch[1].trim() : "Kharif 2026"),
      date: e.expenseDate,
      notes: e.notes || "",
    };
  });

  res.json({
    success: true,
    expenses,
    totalExpenses,
    categorySummary,
  });
});

/**
 * Record a simple expense from the UI
 * POST /api/v1/expenses
 */
export const createSimpleExpense = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;
  const { title, amount, category, cropName, season, notes } = req.body;

  const numericAmount = Number(amount);
  if (!title || !String(title).trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    const err = new Error("Please provide a valid expense title and positive amount.");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  let farm = await Farm.findOne({ farmerId }).lean();
  let farmId = farm?._id;
  if (!farmId) {
    const newFarm = await Farm.create({
      farmerId,
      name: "Main Farm",
      location: { type: "Point", coordinates: [76.6394, 12.2958] }, // Mysuru default [lng, lat]
      acreage: 2.5,
    });
    farmId = newFarm._id;
  }

  const catMap = {
    "Seeds & Seedlings": "SEEDS",
    "Seeds & Saplings": "SEEDS",
    "Fertilizers & Nutrients": "FERTILIZER",
    "Pesticides & Crop Protection": "PESTICIDES",
    "Labor & Wages": "LABOUR",
    "Labour & Wages": "LABOUR",
    "Irrigation & Water Charges": "IRRIGATION",
    "Irrigation & Water": "IRRIGATION",
    "Machinery & Equipment Rental": "MACHINERY",
    "Machinery & Fuel": "MACHINERY",
    "Fuel & Electricity": "MACHINERY",
    "Transportation & Logistics": "TRANSPORT",
    "Storage & Packaging": "STORAGE",
    "Veterinary & Animal Care": "VETERINARY",
    "Feed & Fodder": "FEED",
    "Other Inputs": "OTHER",
  };
  const validCategories = ["SEEDS", "FERTILIZER", "PESTICIDES", "LABOUR", "MACHINERY", "IRRIGATION", "TRANSPORT", "STORAGE", "VETERINARY", "FEED", "OTHER"];
  const rawMapped = catMap[category] || (category ? String(category).trim().toUpperCase() : "OTHER");
  const safeCategory = validCategories.includes(rawMapped) ? rawMapped : "OTHER";

  const metaParts = [];
  if (cropName && String(cropName).trim()) metaParts.push(`[Crop: ${String(cropName).trim()}]`);
  if (season && String(season).trim()) metaParts.push(`[Season: ${String(season).trim()}]`);
  if (notes && String(notes).trim()) metaParts.push(String(notes).trim());

  const expense = await FarmExpense.create({
    farmerId,
    farmId,
    category: safeCategory,
    title: String(title).trim(),
    amountCents: Math.round(numericAmount * 100),
    expenseDate: new Date(),
    notes: metaParts.join(" "),
  });

  res.status(201).json({
    success: true,
    expense: {
      _id: expense._id,
      id: expense._id,
      title: expense.title,
      amount: expense.amountCents / 100,
      category: expense.category,
      cropName: cropName ? String(cropName).trim() : "General",
      season: season ? String(season).trim() : "Kharif 2026",
      date: expense.expenseDate,
      notes: expense.notes,
    },
  });
});

/**
 * Delete expense
 * DELETE /api/v1/expenses/:id
 */
export const deleteExpense = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await FarmExpense.findOneAndDelete({ _id: id, farmerId: req.user._id });
  res.json({ success: true, message: "Expense deleted" });
});
