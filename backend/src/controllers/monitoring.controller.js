import AutomationRule from "../models/automationRule.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  getLiveTelemetrySnapshot,
  ensureDefaultAutomationRules,
  evaluateAutomationRulesForFarmer,
} from "../services/monitoringEngine.service.js";
import { getSocketIO } from "../socket.js";

/**
 * GET /api/v1/monitoring/live
 * Returns unified real-time telemetry across Weather, Disease Surveillance, APMC Market, Soil, Livestock
 */
export const getLiveMonitoring = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;
  const { city } = req.query;

  await ensureDefaultAutomationRules(farmerId);
  const snapshot = await getLiveTelemetrySnapshot(farmerId, city);
  const activeRulesCount = await AutomationRule.countDocuments({ farmerId, isEnabled: true });

  res.json({
    success: true,
    activeAutomationRules: activeRulesCount,
    data: snapshot,
  });
});

/**
 * GET /api/v1/automation/rules
 */
export const listAutomationRules = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;
  await ensureDefaultAutomationRules(farmerId);

  const rules = await AutomationRule.find({ farmerId }).sort({ createdAt: -1 }).lean();
  res.json({
    success: true,
    count: rules.length,
    rules,
    data: rules,
  });
});

/**
 * POST /api/v1/automation/rules
 */
export const createAutomationRule = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;
  const { name, description, category, trigger, action, cooldownMinutes, isEnabled } = req.body;

  if (!name || !category || !trigger?.metric || trigger?.threshold === undefined) {
    const err = new Error("Rule name, category, trigger.metric, and trigger.threshold are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const rule = await AutomationRule.create({
    farmerId,
    name: name.trim(),
    description: description || "",
    category,
    isEnabled: isEnabled !== undefined ? Boolean(isEnabled) : true,
    trigger: {
      metric: trigger.metric,
      operator: trigger.operator || "GT",
      threshold: Number(trigger.threshold),
      targetEntity: trigger.targetEntity || "Tomato",
      unit: trigger.unit || "",
    },
    action: {
      type: action?.type || "SEND_ALERT",
      messageTemplate:
        action?.messageTemplate || `${name} triggered at {value}${trigger.unit || ""}`,
    },
    cooldownMinutes: Number(cooldownMinutes) || 30,
  });

  res.status(201).json({
    success: true,
    rule,
    data: rule,
  });
});

/**
 * PATCH /api/v1/automation/rules/:id/toggle
 */
export const toggleAutomationRule = asyncHandler(async (req, res) => {
  const rule = await AutomationRule.findOne({ _id: req.params.id, farmerId: req.user._id });
  if (!rule) {
    const err = new Error("Automation rule not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  rule.isEnabled = typeof req.body.isEnabled === "boolean" ? req.body.isEnabled : !rule.isEnabled;
  await rule.save();

  res.json({
    success: true,
    message: `Automation rule '${rule.name}' is now ${rule.isEnabled ? "ENABLED" : "PAUSED"}.`,
    rule,
    data: rule,
  });
});

/**
 * DELETE /api/v1/automation/rules/:id
 */
export const deleteAutomationRule = asyncHandler(async (req, res) => {
  const deleted = await AutomationRule.findOneAndDelete({
    _id: req.params.id,
    farmerId: req.user._id,
  });

  if (!deleted) {
    const err = new Error("Automation rule not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  res.json({
    success: true,
    message: "Automation rule deleted.",
  });
});

/**
 * POST /api/v1/automation/run
 * Immediately evaluates all active automation rules against live weather, disease, market, and soil data.
 */
export const runAutomationNow = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;
  const force = req.body?.force !== false;
  const city = req.body?.city;

  const result = await evaluateAutomationRulesForFarmer(farmerId, { force, city });
  const rules = await AutomationRule.find({ farmerId }).sort({ createdAt: -1 }).lean();

  const io = getSocketIO();
  if (io && result?.snapshot) {
    io.to(farmerId.toString()).emit("monitoring:update", result.snapshot);
  }

  res.json({
    success: true,
    evaluated: result.evaluated,
    triggeredCount: result.triggered.length,
    triggered: result.triggered,
    rules,
    snapshot: result.snapshot,
  });
});
