import AutomationRule from "../models/automationRule.model.js";
import Notification from "../models/notification.model.js";
import DiseaseDiagnosis from "../models/diseaseDiagnosis.model.js";
import CropCycle from "../models/cropCycle.model.js";
import SoilTest from "../models/soilTest.model.js";
import FarmActivity from "../models/farmActivity.model.js";
import FarmerProfile from "../models/farmerProfile.model.js";
import AnimalHealthRecord from "../models/animalHealthRecord.model.js";
import { fetchWeatherForLocation, getCachedMarketRecords } from "../controllers/external.controller.js";
import { getSocketIO } from "../socket.js";

let monitoringInterval = null;

function compareValue(actual, operator, threshold) {
  switch (operator) {
    case "GT":
      return actual > threshold;
    case "GTE":
      return actual >= threshold;
    case "LT":
      return actual < threshold;
    case "LTE":
      return actual <= threshold;
    case "EQ":
      return Math.abs(actual - threshold) < 0.001;
    default:
      return actual > threshold;
  }
}

export function computeAgronomyWeatherRisks(weatherPayload) {
  const current = weatherPayload?.weather?.current || {};
  const forecast = weatherPayload?.weather?.forecast || {};
  const temp = Number(current.temperatureCelsius ?? weatherPayload?.current?.main?.temp ?? 28);
  const humidity = Number(current.relativeHumidityPercent ?? weatherPayload?.current?.main?.humidity ?? 62);
  const windKmh = Number(current.windSpeedKmh ?? 12);
  const rainMm = Number(current.precipitationMm ?? 0);

  const nextRainTotal = Array.isArray(forecast.precipitationSum)
    ? forecast.precipitationSum.slice(0, 3).reduce((s, v) => s + Number(v || 0), 0)
    : rainMm;

  // Fungal / Blight Risk Score (0 - 100): warm & humid conditions favor Alternaria / Phytophthora
  let blightRisk = 20;
  if (humidity >= 80) blightRisk += 40;
  else if (humidity >= 70) blightRisk += 25;
  else if (humidity >= 60) blightRisk += 10;

  if (temp >= 18 && temp <= 29) blightRisk += 20;
  if (rainMm > 1 || nextRainTotal > 10) blightRisk += 20;
  blightRisk = Math.min(98, Math.max(5, Math.round(blightRisk)));

  // Pest / Insect activity risk (warm & dry)
  let pestRisk = 25;
  if (temp >= 27 && humidity < 65) pestRisk += 35;
  else if (temp >= 24) pestRisk += 15;
  pestRisk = Math.min(95, Math.max(10, Math.round(pestRisk)));

  // Estimated surface soil moisture proxy (from recent rain + humidity + temp evapotranspiration)
  const estSoilMoisture = Math.min(
    90,
    Math.max(18, Math.round(35 + humidity * 0.35 + Math.min(rainMm, 20) * 1.2 - Math.max(0, temp - 25) * 1.3))
  );

  // Spray window status
  const sprayWindowGood = windKmh < 18 && rainMm < 1.0 && temp < 35;
  const irrigationNeeded = estSoilMoisture < 45 && nextRainTotal < 5;

  const advisories = [];
  if (blightRisk >= 65) {
    advisories.push("High fungal blight risk due to elevated humidity. Schedule preventive bio-fungicide (Trichoderma / Neem Oil) spray.");
  }
  if (irrigationNeeded) {
    advisories.push("Low soil moisture & dry 72h forecast. Drip irrigation cycle recommended early morning or late evening.");
  } else if (nextRainTotal >= 15) {
    advisories.push(`Significant rainfall (${nextRainTotal.toFixed(1)} mm) expected over 72h. Pause irrigation and verify field drainage.`);
  }
  if (!sprayWindowGood) {
    advisories.push("Sub-optimal spraying window (high wind/rain). Hold foliar sprays to prevent chemical drift or wash-off.");
  }
  if (advisories.length === 0) {
    advisories.push("Microclimate is favorable for routine fertigation and foliar nutrition during morning hours.");
  }

  return {
    temperatureC: temp,
    humidityPct: humidity,
    windSpeedKmh: windKmh,
    precipitationMm: rainMm,
    next72hRainMm: Number(nextRainTotal.toFixed(1)),
    blightRiskScore: blightRisk,
    pestRiskScore: pestRisk,
    estimatedSoilMoisturePct: estSoilMoisture,
    sprayWindowStatus: sprayWindowGood ? "OPTIMAL" : "HOLD",
    irrigationStatus: irrigationNeeded ? "RECOMMENDED" : "SUFFICIENT",
    advisories,
  };
}

export async function ensureDefaultAutomationRules(farmerId) {
  const existingCount = await AutomationRule.countDocuments({ farmerId });
  if (existingCount > 0) return;

  const defaults = [
    {
      farmerId,
      name: "Smart Drip Irrigation Trigger",
      description: "Automatically triggers drip irrigation advisory & activity log when estimated soil moisture drops below 45%.",
      category: "IRRIGATION",
      isEnabled: true,
      trigger: {
        metric: "SOIL_MOISTURE_PCT",
        operator: "LT",
        threshold: 45,
        targetEntity: "Active Plot",
        unit: "%",
      },
      action: {
        type: "SCHEDULE_IRRIGATION",
        messageTemplate: "Soil moisture dropped to {value}%. Drip irrigation cycle initiated automatically.",
      },
      cooldownMinutes: 60,
    },
    {
      farmerId,
      name: "Fungal Blight Early Warning",
      description: "Monitors humidity & temperature for Early/Late Blight windows (Risk >= 65%) and alerts farmer to spray bio-fungicide.",
      category: "DISEASE_ALERT",
      isEnabled: true,
      trigger: {
        metric: "BLIGHT_RISK_SCORE",
        operator: "GTE",
        threshold: 65,
        targetEntity: "Tomato / Solanaceous",
        unit: "%",
      },
      action: {
        type: "SCHEDULE_SPRAY",
        messageTemplate: "Fungal blight risk index reached {value}%. Preventive Trichoderma/Neem spray scheduled.",
      },
      cooldownMinutes: 120,
    },
    {
      farmerId,
      name: "APMC Tomato Price Spike Alert",
      description: "Watches daily APMC mandi prices and notifies you when modal price exceeds ₹2,200/Quintal.",
      category: "MARKET_PRICE",
      isEnabled: true,
      trigger: {
        metric: "MARKET_PRICE_INR",
        operator: "GTE",
        threshold: 2200,
        targetEntity: "Tomato",
        unit: "₹/Qtl",
      },
      action: {
        type: "SEND_ALERT",
        messageTemplate: "APMC Tomato modal price reached ₹{value}/Qtl. Favorable sell window open.",
      },
      cooldownMinutes: 180,
    },
    {
      farmerId,
      name: "Heavy Rain & Storm Protection",
      description: "Alerts immediately when rainfall exceeds 10mm or wind gusts pose lodging/washoff risks.",
      category: "WEATHER_ALERT",
      isEnabled: true,
      trigger: {
        metric: "PRECIPITATION_MM",
        operator: "GTE",
        threshold: 10,
        targetEntity: "Field Microclimate",
        unit: "mm",
      },
      action: {
        type: "SEND_ALERT",
        messageTemplate: "Rainfall detected ({value} mm). Check field drainage channels and pause foliar sprays.",
      },
      cooldownMinutes: 120,
    },
    {
      farmerId,
      name: "AI Disease Escalation Guard",
      description: "Automatically notifies & queues an expert review when AI vision confidence indicates an active crop pathogen.",
      category: "DISEASE_ALERT",
      isEnabled: true,
      trigger: {
        metric: "DISEASE_DETECTED",
        operator: "GTE",
        threshold: 1,
        targetEntity: "All Crops",
        unit: "cases",
      },
      action: {
        type: "ESCALATE_EXPERT",
        messageTemplate: "{value} active/pending disease scan(s) detected. Expert monitoring active.",
      },
      cooldownMinutes: 180,
    },
  ];

  await AutomationRule.insertMany(defaults);
}

export async function getLiveTelemetrySnapshot(farmerId, requestedCity) {
  const [profile, recentDiagnoses, activeCycles, latestSoil, upcomingVaccines] = await Promise.all([
    FarmerProfile.findOne({ user: farmerId }).lean(),
    DiseaseDiagnosis.find({ farmerId }).sort({ createdAt: -1 }).limit(8).lean(),
    CropCycle.find({ farmerId, status: "ACTIVE" }).populate("plotId", "name acreage").sort({ createdAt: -1 }).lean(),
    SoilTest.findOne({ farmerId }).sort({ testDate: -1 }).lean(),
    AnimalHealthRecord.find({
      farmerId,
      nextDueDate: { $lte: new Date(Date.now() + 14 * 86400000) },
    })
      .sort({ nextDueDate: 1 })
      .limit(5)
      .lean(),
  ]);

  const city = requestedCity || profile?.location?.district || "Mysuru";
  const weatherPayload = await fetchWeatherForLocation({
    lat: profile?.location?.latitude,
    lon: profile?.location?.longitude,
    city,
  });
  const agronomyRisks = computeAgronomyWeatherRisks(weatherPayload);

  // Market Watchlist summary from live APMC CSV cache
  const { records: marketRecords, timestamp: marketUpdatedAt } = getCachedMarketRecords();
  const activeCropName = activeCycles?.[0]?.cropName || profile?.currentCrops?.[0] || "Tomato";
  const watchlistCommodities = [...new Set([activeCropName, "Tomato", "Potato", "Green Chilli", "Onion", "Apple", "Brinjal"])].slice(0, 6);

  const marketWatchlist = watchlistCommodities.map((commodity) => {
    const matches = marketRecords.filter((r) =>
      r.commodity.toLowerCase().includes(commodity.toLowerCase())
    );
    if (matches.length === 0) {
      return {
        commodity,
        modalPrice: 0,
        minPrice: 0,
        maxPrice: 0,
        marketCount: 0,
        topMarket: "No active quote",
      };
    }
    const avgModal = Math.round(matches.reduce((s, r) => s + r.modalPrice, 0) / matches.length);
    const minP = Math.min(...matches.map((r) => r.minPrice || r.modalPrice));
    const maxP = Math.max(...matches.map((r) => r.maxPrice || r.modalPrice));
    const best = matches.reduce((a, b) => (b.modalPrice > a.modalPrice ? b : a), matches[0]);

    return {
      commodity,
      modalPrice: avgModal,
      minPrice: minP,
      maxPrice: maxP,
      marketCount: matches.length,
      topMarket: `${best.market}, ${best.state}`,
      arrivalDate: best.arrivalDate,
    };
  });

  // Format 7-day forecast array
  const fc = weatherPayload?.weather?.forecast || {};
  const forecastDays = (fc.dates || []).map((date, idx) => ({
    date,
    tempMax: fc.tempMax?.[idx] ?? null,
    tempMin: fc.tempMin?.[idx] ?? null,
    precipitationMm: fc.precipitationSum?.[idx] ?? 0,
  }));

  const pendingReviews = recentDiagnoses.filter((d) => d.status === "PENDING_EXPERT_REVIEW").length;
  const detectedDiseasesCount = recentDiagnoses.filter(
    (d) => d.diagnosedDisease && !d.diagnosedDisease.toLowerCase().includes("healthy") && d.diagnosedDisease !== "MODEL_OFFLINE_QUEUED_FOR_EXPERT"
  ).length;

  return {
    timestamp: new Date().toISOString(),
    city,
    weather: {
      dataFreshness: weatherPayload.dataFreshness,
      lastUpdated: weatherPayload.lastUpdated,
      condition: weatherPayload.weather?.current?.condition || "Clear sky",
      ...agronomyRisks,
      forecastDays,
    },
    diseaseSurveillance: {
      totalRecentScans: recentDiagnoses.length,
      detectedPathologyCount: detectedDiseasesCount,
      pendingExpertReview: pendingReviews,
      blightRiskScore: agronomyRisks.blightRiskScore,
      pestRiskScore: agronomyRisks.pestRiskScore,
      recentScans: recentDiagnoses.slice(0, 5).map((d) => ({
        _id: d._id,
        cropName: d.cropName,
        diagnosedDisease: d.diagnosedDisease,
        confidence: d.confidence,
        status: d.status,
        createdAt: d.createdAt,
      })),
    },
    market: {
      totalRecordsIndexed: marketRecords.length,
      lastUpdated: marketUpdatedAt ? new Date(marketUpdatedAt).toISOString() : new Date().toISOString(),
      watchlist: marketWatchlist,
    },
    soilAndCrop: {
      activeCrop: activeCropName,
      activeCycles: activeCycles.map((c) => ({
        _id: c._id,
        cropName: c.cropName,
        stage: c.currentStage,
        plotName: c.plotId?.name || "Main Plot",
        areaAcres: c.plotId?.acreage || 2.5,
      })),
      soilHealthScore: latestSoil?.ratings?.healthIndexScore ?? 78,
      soilPh: latestSoil?.ph ?? profile?.farmDetails?.soilPh ?? 6.5,
      nitrogen: latestSoil?.nitrogen ?? profile?.farmDetails?.nitrogen ?? 140,
      phosphorus: latestSoil?.phosphorus ?? profile?.farmDetails?.phosphorus ?? 40,
      potassium: latestSoil?.potassium ?? profile?.farmDetails?.potassium ?? 180,
      estimatedSoilMoisturePct: agronomyRisks.estimatedSoilMoisturePct,
    },
    livestockAlerts: upcomingVaccines.map((v) => ({
      _id: v._id,
      title: v.title,
      recordType: v.recordType,
      nextDueDate: v.nextDueDate,
      status: v.status,
    })),
  };
}

function resolveMetricValue(metric, targetEntity, snapshot) {
  switch (metric) {
    case "TEMPERATURE_C":
      return snapshot.weather.temperatureC;
    case "HUMIDITY_PCT":
      return snapshot.weather.humidityPct;
    case "PRECIPITATION_MM":
      return snapshot.weather.precipitationMm;
    case "WIND_SPEED_KMH":
      return snapshot.weather.windSpeedKmh;
    case "BLIGHT_RISK_SCORE":
      return snapshot.weather.blightRiskScore;
    case "SOIL_MOISTURE_PCT":
      return snapshot.soilAndCrop.estimatedSoilMoisturePct;
    case "SOIL_PH_DEVIATION":
      return Math.abs((snapshot.soilAndCrop.soilPh || 6.5) - 6.8);
    case "DISEASE_DETECTED":
      return snapshot.diseaseSurveillance.detectedPathologyCount;
    case "MARKET_PRICE_INR": {
      const target = (targetEntity || "Tomato").toLowerCase();
      const match = snapshot.market.watchlist.find((w) => w.commodity.toLowerCase().includes(target));
      if (match && match.modalPrice > 0) return match.modalPrice;
      const { records } = getCachedMarketRecords();
      const allMatches = records.filter((r) => r.commodity.toLowerCase().includes(target));
      if (!allMatches.length) return 0;
      return Math.round(allMatches.reduce((s, r) => s + r.modalPrice, 0) / allMatches.length);
    }
    default:
      return 0;
  }
}

export async function evaluateAutomationRulesForFarmer(farmerId, { force = false, city } = {}) {
  await ensureDefaultAutomationRules(farmerId);
  const rules = await AutomationRule.find({ farmerId, isEnabled: true });
  if (!rules.length) return { evaluated: 0, triggered: [] };

  const snapshot = await getLiveTelemetrySnapshot(farmerId, city);
  const activeCycle = await CropCycle.findOne({ farmerId, status: "ACTIVE" }).sort({ createdAt: -1 });
  const io = getSocketIO();
  const now = new Date();
  const triggeredResults = [];

  for (const rule of rules) {
    const cooldownMs = (rule.cooldownMinutes || 30) * 60 * 1000;
    if (!force && rule.lastTriggeredAt && now.getTime() - new Date(rule.lastTriggeredAt).getTime() < cooldownMs) {
      continue;
    }

    const observed = resolveMetricValue(rule.trigger.metric, rule.trigger.targetEntity, snapshot);
    const shouldTrigger = compareValue(observed, rule.trigger.operator, rule.trigger.threshold);

    if (!shouldTrigger) continue;

    const unit = rule.trigger.unit || "";
    const msg = (rule.action.messageTemplate || `${rule.name} triggered: {value}${unit}`)
      .replace("{value}", String(observed))
      .replace("{threshold}", String(rule.trigger.threshold));

    // Persist Notification
    const notification = await Notification.create({
      userId: farmerId,
      type: "SYSTEM_ALERT",
      title: `🤖 Auto: ${rule.name}`,
      message: msg,
      linkUrl: "/farmer/monitoring",
      metadata: {
        ruleId: rule._id,
        category: rule.category,
        observed,
        threshold: rule.trigger.threshold,
      },
    });

    // Log FarmActivity if action is IRRIGATION or SPRAY and farmer has an active crop cycle
    let activityLogged = false;
    if (
      activeCycle &&
      activeCycle.plotId &&
      ["SCHEDULE_IRRIGATION", "SCHEDULE_SPRAY", "LOG_ACTIVITY"].includes(rule.action.type)
    ) {
      const activityType =
        rule.action.type === "SCHEDULE_IRRIGATION"
          ? "IRRIGATION"
          : rule.action.type === "SCHEDULE_SPRAY"
          ? "PEST_DISEASE_SPRAY"
          : "FIELD_INSPECTION";

      await FarmActivity.create({
        cropCycleId: activeCycle._id,
        farmerId,
        plotId: activeCycle.plotId,
        stage: activeCycle.currentStage || "GROW",
        activityType,
        activityDate: now,
        description: `[AUTOMATION] ${msg}`,
      });
      activityLogged = true;
    }

    // Record execution log on the rule (keep last 20 logs)
    rule.lastTriggeredAt = now;
    rule.triggerCount = (rule.triggerCount || 0) + 1;
    rule.executionLogs.unshift({
      triggeredAt: now,
      observedValue: `${observed}${unit}`,
      thresholdValue: `${rule.trigger.operator} ${rule.trigger.threshold}${unit}`,
      actionTaken: `${rule.action.type}${activityLogged ? " + FarmActivity Logged" : ""}`,
      status: "EXECUTED",
      details: msg,
    });
    if (rule.executionLogs.length > 20) {
      rule.executionLogs = rule.executionLogs.slice(0, 20);
    }
    await rule.save();

    // Push real-time event over Socket.IO
    if (io) {
      io.to(farmerId.toString()).emit("notification", {
        _id: notification._id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        linkUrl: notification.linkUrl,
        read: false,
        createdAt: notification.createdAt,
      });
      io.to(farmerId.toString()).emit("automation:triggered", {
        ruleId: rule._id,
        ruleName: rule.name,
        category: rule.category,
        observed,
        message: msg,
        triggeredAt: now.toISOString(),
      });
    }

    triggeredResults.push({
      ruleId: rule._id,
      name: rule.name,
      observed,
      message: msg,
      activityLogged,
    });
  }

  return {
    evaluated: rules.length,
    triggered: triggeredResults,
    snapshot,
  };
}

export function startRealTimeMonitoringLoop(intervalMs = 45000) {
  if (monitoringInterval) return monitoringInterval;

  monitoringInterval = setInterval(async () => {
    try {
      const io = getSocketIO();
      if (!io) return;

      // Find currently connected user rooms
      const connectedUserIds = new Set();
      for (const [, socket] of io.sockets.sockets) {
        if (socket.user?._id) {
          connectedUserIds.add(socket.user._id.toString());
        }
      }

      for (const userId of connectedUserIds) {
        try {
          const result = await evaluateAutomationRulesForFarmer(userId, { force: false });
          if (result?.snapshot) {
            io.to(userId).emit("monitoring:update", result.snapshot);
          }
        } catch (err) {
          console.warn(`[MONITORING_LOOP_USER_ERR] ${userId}: ${err.message}`);
        }
      }
    } catch (err) {
      console.warn(`[MONITORING_LOOP_ERR] ${err.message}`);
    }
  }, intervalMs);

  console.info(`📡 Real-Time Monitoring & Automation Engine started (${intervalMs / 1000}s tick)`);
  return monitoringInterval;
}

export function stopRealTimeMonitoringLoop() {
  if (monitoringInterval) {
    clearInterval(monitoringInterval);
    monitoringInterval = null;
  }
}
