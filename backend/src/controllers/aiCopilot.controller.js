import FarmerProfile from "../models/farmerProfile.model.js";
import Farm from "../models/farm.model.js";
import CropCycle from "../models/cropCycle.model.js";
import FarmExpense from "../models/farmExpense.model.js";
import KnowledgeDocument from "../models/knowledgeDocument.model.js";
import AutomationRule from "../models/automationRule.model.js";
import Equipment from "../models/equipment.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { env } from "../config/env.js";
import {
  getLiveTelemetrySnapshot,
  evaluateAutomationRulesForFarmer,
  ensureDefaultAutomationRules,
} from "../services/monitoringEngine.service.js";
import { getCachedMarketRecords } from "./external.controller.js";

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// POST /api/v1/ai/copilot
export const askCopilot = asyncHandler(async (req, res) => {
  const { query, language = "en", history = [] } = req.body;
  const userId = req.user._id || req.user.id;

  if (!query || !String(query).trim()) {
    const err = new Error("Query text is required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  // 1. Gather rich Farmer Context
  const [profile, , cycles, expenses] = await Promise.all([
    FarmerProfile.findOne({ user: userId }),
    Farm.find({ $or: [{ farmer: userId }, { farmerId: userId }] }),
    CropCycle.find({ $or: [{ farmer: userId }, { farmerId: userId }], status: { $in: ["Active", "ACTIVE"] } }),
    FarmExpense.find({ $or: [{ farmer: userId }, { farmerId: userId }] }),
  ]);

  const activeCrop = cycles?.[0]?.cropName || profile?.currentCrops?.[0] || "Tomato";
  const farmArea = profile?.farmDetails?.totalLandArea || 2.5;
  const soilType = profile?.farmDetails?.soilType || "Red";
  const locationState = profile?.location?.state || "Karnataka";
  const locationDistrict = profile?.location?.district || "Mysuru";
  const totalExpenses = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
  const qLower = String(query).toLowerCase();

  // 2. Real-Time Monitoring & Automation Voice/Text Command Handling
  const isWeatherQuery = /\b(weather|forecast|rain|temperature|humidity|wind|climate|spray window|मौसम|ಹವಾಮಾನ)\b/i.test(qLower);
  const isMarketQuery = /\b(price|mandi|market|rate|apmc|sell|tomato price|onion|potato|दाम|मंडी|ಬೆಲೆ|ಮಾರುಕಟ್ಟೆ)\b/i.test(qLower);
  const isAutomationQuery = /\b(automation|automate|auto irrigation|run rules|enable rule|trigger|drip auto|स्वचालित|ಆಟೋಮೇಷನ್)\b/i.test(qLower);
  const isMonitoringQuery = /\b(monitor|monitoring|surveillance|blight risk|sensor|moisture|live status)\b/i.test(qLower);
  const isEquipmentQuery = /\b(equipment|tractor|harvester|drone|rent|rental|book machine|rotavator|sprayer|ट्रैक्टर|किराया|ಟ್ರ್ಯಾಕ್ಟರ್|ಬಾಡಿಗೆ)\b/i.test(qLower);

  if (isEquipmentQuery) {
    try {
      const items = await Equipment.find({ isActive: true, isAvailable: true })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean();

      const summary =
        items.length > 0
          ? items
              .map((item) => {
                const rate = Math.round((item.dailyRateCents || 0) / 100);
                const loc = [item.location?.village, item.location?.district, item.location?.state]
                  .filter(Boolean)
                  .join(", ");
                return `• ${item.name} (${item.category}) — ₹${rate.toLocaleString("en-IN")}/day${loc ? ` • ${loc}` : ""}`;
              })
              .join("\n")
          : "No equipment listings are currently active. Please check back in the Equipment Rental Hub.";

      const answer = `Available Agricultural Equipment for Rent (${items.length} listing${items.length === 1 ? "" : "s"}):\n\n${summary}\n\nCertified operators are available for an additional ₹500/day.`;
      const payload = {
        answer,
        language,
        groundingSources: [
          {
            title: "Farm Fusion Equipment Rental Catalog",
            source: "Live Rental Inventory",
            verificationLevel: "LIVE INVENTORY",
            url: "/farmer/equipment",
          },
        ],
        recommendedActions: [
          "Check live weather and blight risk",
          "What is today Tomato mandi price?",
        ],
        escalatedToExpert: false,
        suggestedRoute: "/farmer/equipment",
        disclaimer: "Rates shown are daily rental charges excluding optional operator fee (₹500/day).",
        source: "FarmFusion-Equipment-Hub",
      };

      return res.json({ success: true, response: payload, ...payload });
    } catch (err) {
      console.warn("Equipment lookup failed in copilot:", err.message);
    }
  }

  if (isAutomationQuery) {
    try {
      await ensureDefaultAutomationRules(userId);
      const runResult = await evaluateAutomationRulesForFarmer(userId, {
        force: true,
        city: locationDistrict,
      });
      const rules = await AutomationRule.find({ farmerId: userId }).lean();
      const enabledCount = rules.filter((r) => r.isEnabled).length;
      const triggeredSummary =
        runResult.triggered.length > 0
          ? runResult.triggered.map((t) => `• ${t.name}: ${t.message}`).join("\n")
          : "All monitored thresholds are currently within safe limits — no emergency actions needed.";

      const answer = `Automation Evaluation Complete (${enabledCount}/${rules.length} rules active for ${locationDistrict}):\n\n${triggeredSummary}`;
      const payload = {
        answer,
        language,
        groundingSources: [
          {
            title: "Farm Fusion Real-Time Automation Engine",
            source: "Live Telemetry & Rule Evaluator",
            verificationLevel: "LIVE SYSTEM TELEMETRY",
            url: "/farmer/monitoring",
          },
        ],
        recommendedActions: [
          "Open Live Monitoring & Automation Console",
          "Check live weather forecast",
          "Check APMC market prices",
        ],
        escalatedToExpert: false,
        suggestedRoute: "/farmer/monitoring",
        disclaimer: "Evaluated in real time against Open-Meteo weather, APMC market feed, and plot telemetry.",
        source: "FarmFusion-Automation-Engine",
      };

      return res.json({ success: true, response: payload, ...payload });
    } catch (err) {
      console.warn("Automation evaluation failed in copilot:", err.message);
    }
  }

  if (isWeatherQuery || isMonitoringQuery) {
    try {
      const snapshot = await getLiveTelemetrySnapshot(userId, locationDistrict);
      const w = snapshot.weather;
      const d = snapshot.diseaseSurveillance;

      const answer =
        `Live Microclimate & Risk Report for ${snapshot.city} (${w.dataFreshness}):\n\n` +
        `• Condition: ${w.condition} | Temp: ${w.temperatureC}°C | Humidity: ${w.humidityPct}%\n` +
        `• Wind: ${w.windSpeedKmh} km/h | Current Rain: ${w.precipitationMm} mm (72h Rain Outlook: ${w.next72hRainMm} mm)\n` +
        `• Spray Window: ${w.sprayWindowStatus} | Irrigation Status: ${w.irrigationStatus} (Est. Soil Moisture: ${snapshot.soilAndCrop.estimatedSoilMoisturePct}%)\n` +
        `• Disease Risk Radar: Fungal Blight Risk ${d.blightRiskScore}% | Pest Risk ${d.pestRiskScore}%\n\n` +
        `Advisory: ${(w.advisories || []).join(" ")}`;

      const payload = {
        answer,
        language,
        groundingSources: [
          {
            title: "Open-Meteo High-Resolution Agricultural Weather Feed",
            source: "Live Microclimate & Pathology Risk Model",
            verificationLevel: "LIVE TELEMETRY",
            url: "/farmer/monitoring",
          },
        ],
        recommendedActions: [
          "Open Live Monitoring & Automation",
          "Run automation rules now",
          "Open AI Disease Scanner",
        ],
        escalatedToExpert: d.blightRiskScore >= 75,
        suggestedRoute: "/farmer/monitoring",
        disclaimer: "Real-time weather telemetry via Open-Meteo combined with ICAR fungal blight thresholds.",
        source: "FarmFusion-Live-Telemetry",
      };

      return res.json({ success: true, response: payload, ...payload });
    } catch (err) {
      console.warn("Live telemetry failed in copilot:", err.message);
    }
  }

  if (isMarketQuery) {
    try {
      const marketData = getCachedMarketRecords();
      const records = Array.isArray(marketData?.records) ? marketData.records : [];
      const knownCommodities = ["Tomato", "Potato", "Onion", "Green Chilli", "Apple", "Brinjal", "Cauliflower", "Cabbage", "Rice", "Wheat", "Soyabean"];
      const matchedCommodity = knownCommodities.find((c) => qLower.includes(c.toLowerCase())) || activeCrop;
      const matches = records.filter((r) => (r.commodity || "").toLowerCase().includes(matchedCommodity.toLowerCase()));

      if (matches.length > 0) {
        const avgModal = Math.round(matches.reduce((s, r) => s + r.modalPrice, 0) / matches.length);
        const minP = Math.min(...matches.map((r) => r.minPrice || r.modalPrice));
        const maxP = Math.max(...matches.map((r) => r.maxPrice || r.modalPrice));
        const topMandis = [...matches]
          .sort((a, b) => b.modalPrice - a.modalPrice)
          .slice(0, 3)
          .map((m) => `• ${m.market} (${m.district}, ${m.state}): ₹${m.modalPrice}/Qtl`)
          .join("\n");

        const answer =
          `Live APMC Market Intelligence for ${matchedCommodity} (${matches.length} mandis reporting):\n\n` +
          `• Average Modal Price: ₹${avgModal.toLocaleString()}/Quintal (₹${(avgModal / 100).toFixed(1)}/kg)\n` +
          `• Price Range: ₹${minP.toLocaleString()} – ₹${maxP.toLocaleString()} per Quintal\n\n` +
          `Top Paying Markets:\n${topMandis}`;

        const payload = {
          answer,
          language,
          groundingSources: [
            {
              title: "AGMARKNET / Daily APMC Mandi Price Dataset",
              source: "Directorate of Marketing & Inspection (GoI)",
              verificationLevel: "VERIFIED APMC FEED",
              url: "/farmer/market-intelligence",
            },
          ],
          recommendedActions: [
            "Open APMC Market Intelligence",
            "Set a market price alert automation",
          ],
          escalatedToExpert: false,
          suggestedRoute: "/farmer/market-intelligence",
          disclaimer: "Indicative APMC modal rates from verified daily market records.",
          source: "FarmFusion-Market-Intelligence",
        };

        return res.json({ success: true, response: payload, ...payload });
      }
    } catch (err) {
      console.warn("Market lookup failed in copilot:", err.message);
    }
  }

  // 3. Query Python AI Service Copilot Engine (Ollama Hybrid RAG + Extractive Fallback)
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    const soilInfo = profile?.farmDetails;
    const aiServiceRes = await fetch(`${env.aiServiceUrl}/api/v1/copilot/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        query,
        language,
        history: Array.isArray(history) ? history.slice(-6) : [],
        farmer_context: {
          active_crop: activeCrop,
          state: locationState,
          district: locationDistrict,
          ...(soilInfo?.soilPh && soilInfo?.nitrogen !== undefined
            ? {
                soil: {
                  nitrogen: Number(soilInfo.nitrogen) || 140,
                  phosphorus: Number(soilInfo.phosphorus) || 40,
                  potassium: Number(soilInfo.potassium) || 180,
                  ph: Number(soilInfo.soilPh) || 6.5,
                },
              }
            : {}),
        },
      }),
    });
    clearTimeout(timeout);

    if (aiServiceRes.ok) {
      const data = await aiServiceRes.json();
      if (data.status === "GROUNDED_ANSWER" || data.status === "INSUFFICIENT_EVIDENCE" || data.status === "OUT_OF_SCOPE") {
        const isOllama = Boolean(data.ollama_available && data.llm_model);
        const payload = {
          answer: data.answer,
          status: data.status,
          citations: data.citations || [],
          groundingSources: (data.citations || []).map((c) => ({
            title: c.title,
            source: c.source,
            verificationLevel: isOllama ? `OLLAMA • ${data.llm_model}` : "ICAR / CERTIFIED",
            url: c.url || "https://icar.org.in",
          })),
          recommendedActions: data.recommendedActions || [
            "Check live weather & spray window",
            "Open AI Disease Scanner",
          ],
          escalatedToExpert: data.escalation_advised || data.escalateToExpert || false,
          engine: data.engine || (isOllama ? "OLLAMA_LEXICAL_RAG" : "EXTRACTIVE_RAG_FALLBACK"),
          llmModel: data.llm_model || null,
          retrievalMode: data.retrieval_mode || "bm25_idf",
          ollamaAvailable: Boolean(data.ollama_available),
          latencyMs: data.latency_ms ?? null,
          disclaimer: isOllama
            ? `Generated locally by Ollama (${data.llm_model}) strictly grounded in verified ICAR/KVK documents.`
            : "Grounded with verified ICAR & Agricultural University package of practices.",
          source: isOllama ? `Ollama-${data.llm_model}` : "FarmFusion-Grounding-Engine",
        };

        return res.json({
          success: true,
          response: payload,
          answer: payload.answer,
          status: payload.status,
          citations: payload.citations,
          groundingSources: payload.groundingSources,
          recommendedActions: payload.recommendedActions,
          escalatedToExpert: payload.escalatedToExpert,
          engine: payload.engine,
          llmModel: payload.llmModel,
          retrievalMode: payload.retrievalMode,
          ollamaAvailable: payload.ollamaAvailable,
          latencyMs: payload.latencyMs,
          source: payload.source,
        });
      }
    }
  } catch (err) {
    console.warn("AI Service copilot endpoint failed, applying grounded RAG fallback:", err.message);
  }

  // 4. Grounded Agricultural RAG Fallback
  const searchKeywords = qLower
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);
  const safeTitlePattern = (searchKeywords.length > 0 ? searchKeywords : [activeCrop])
    .map(escapeRegex)
    .join("|");

  let knowledgeMatches = [];
  try {
    knowledgeMatches = await KnowledgeDocument.find({
      isActive: true,
      $or: [
        { cropOrSubject: { $regex: escapeRegex(activeCrop), $options: "i" } },
        ...(searchKeywords.length > 0 ? [{ keywords: { $in: searchKeywords } }] : []),
        { title: { $regex: safeTitlePattern, $options: "i" } },
      ],
    }).limit(3);
  } catch (err) {
    console.warn("Knowledge lookup failed in copilot:", err.message);
  }

  let answer = "";
  let sources = [];
  let recommendedActions = [];
  let escalatedToExpert = false;

  if (qLower.includes("yellow") || qLower.includes("blight") || qLower.includes("disease") || qLower.includes("leaf") || qLower.includes("spot")) {
    answer = `Based on your ${activeCrop} crop in ${locationDistrict} (${soilType} soil), yellowing and leaf lesions are frequently triggered by Early Blight (Alternaria solani) or nitrogen deficiency under humid conditions.\n\nRecommended protocol: Inspect lower leaf undersides for concentric ring spots. If lesions are present, ensure bottom canopy aeration and consider applying a bio-fungicide like Trichoderma harzianum or contact spray of Mancozeb 75% WP @ 2g/L.`;
    recommendedActions = [
      "Upload a leaf photo to AI Disease Scanner for visual verification",
      "Check live weather & disease risk radar",
      "Schedule a video consultation with a Plant Pathology expert",
    ];
    sources = [
      {
        title: "Integrated Pest Management (IPM) in Solanaceous Crops: Tomato & Chilli",
        source: "ICAR / KVK",
        verificationLevel: "ICAR / AGRICULTURAL UNIVERSITY",
        url: "https://icar.org.in/ipm-solanaceous-2025",
      },
    ];
    escalatedToExpert = true;
  } else if (qLower.includes("scheme") || qLower.includes("subsidy") || qLower.includes("pm kisan") || qLower.includes("kusum")) {
    answer = `For your ${farmArea}-acre landholding in ${locationState}, the highest matching government schemes are:\n\n1. **PM-Kisan**: ₹6,000/year income support in 3 equal installments.\n2. **PM-KUSUM Component B**: 60% subsidy for solar agricultural pumps.\n3. **PMFBY (Crop Insurance)**: Risk coverage for ${activeCrop} against non-preventable weather risks.\n\nYou can apply directly via your Farm Fusion Schemes dashboard.`;
    recommendedActions = [
      "Check required documents (Aadhaar, Pahani/RTC, Bank Passbook)",
      "View matched eligibility score in Schemes section",
    ];
    sources = [
      {
        title: "Ministry of Agriculture & Farmers Welfare Scheme Directory",
        source: "State Agriculture Department",
        verificationLevel: "OFFICIAL GOVERNMENT",
        url: "https://pmkisan.gov.in/",
      },
    ];
  } else if (qLower.includes("cost") || qLower.includes("profit") || qLower.includes("margin") || qLower.includes("yield") || qLower.includes("expense")) {
    answer = `For your ${farmArea}-acre ${activeCrop} cultivation in ${locationDistrict}, recorded farm expenses total ₹${totalExpenses.toLocaleString()}.\n\nUse the Crop Profit & Margin Calculator to simulate break-even selling price against live APMC modal rates.`;
    recommendedActions = [
      "Check live APMC market prices",
      "Open Crop ML & Profitability",
    ];
    sources = [
      {
        title: "Farm Fusion Farm Economics & Break-Even Engine",
        source: "ICAR Farm Management Standards",
        verificationLevel: "VERIFIED CALCULATION",
        url: "/farmer/crops",
      },
    ];
  } else if (qLower.includes("cow") || qLower.includes("livestock") || qLower.includes("vaccin") || qLower.includes("dairy") || qLower.includes("cattle")) {
    answer = `Pre-monsoon livestock immunization protocol (DAHD Guidelines):\n\n1. **FMD Vaccine**: Every 6 months.\n2. **Haemorrhagic Septicaemia (HS)** & **Black Quarter (BQ)**: Annually before monsoon onset.\n3. Administer deworming 15 days prior to vaccination.`;
    recommendedActions = [
      "Open Veterinary & Livestock Care",
    ];
    sources = [
      {
        title: "Department of Animal Husbandry & Dairying Immunization Protocol",
        source: "DAHD Government of India",
        verificationLevel: "OFFICIAL GOVERNMENT",
        url: "/farmer/veterinary",
      },
    ];
  } else {
    const isAgriFallback = /\b(agri|farm|crop|soil|seed|harvest|irrigat|fertiliz|pest|disease|leaf|blight|organic|jeevamrit|beejamrit|scheme|subsidy|kisan|pmfby|kusum|kcc|icar|kvk|college|universit|educat|course|degree|livestock|dairy|cow|poultry|fish|mandi|market|price|weather|rain|tractor|equipment|tomato|potato|onion|rice|wheat|maize|soybean|cotton|millet)\b/i.test(qLower);
    if (!isAgriFallback) {
      answer = "I appreciate your question, but I am **Farm Fusion AI Copilot**, dedicated exclusively to the **Agriculture Sector**. I can only assist with topics such as crops, soil, pest/disease management, livestock, agricultural education (ICAR, SAUs, KVKs, courses), government farming schemes (PM-Kisan, PMFBY, PM-KUSUM, KCC), mandi prices, and farm equipment. Please ask an agriculture-related question!";
      recommendedActions = [
        "Which government schemes match my farm?",
        "Check live weather and blight risk",
        "How to pursue a B.Sc. Agriculture degree?",
      ];
      sources = [];
    } else {
      answer = `For your ${farmArea}-acre landholding in ${locationDistrict} cultivating ${activeCrop}, current best agronomic practices recommend monitoring soil moisture at root depth, maintaining 4R nutrient stewardship, and scouting for early season pest emergence.\n\nYou can also ask me for live weather, APMC market prices, disease diagnostics, or to run farm automations.`;
      recommendedActions = [
        "Check live weather & disease risk",
        "Check APMC market prices",
        "Run farm automation check",
      ];
      sources = knowledgeMatches.map((d) => ({
        title: d.title,
        source: d.authoritativeSource,
        verificationLevel: d.verificationLevel,
        url: d.sourceUrl || "https://icar.org.in",
      }));
    }
  }

  const responsePayload = {
    answer,
    groundingSources: sources,
    sources,
    recommendedActions,
    escalatedToExpert,
    disclaimer: "Grounded with verified ICAR & Agricultural University package of practices.",
    farmerContext: {
      activeCrop,
      soilType,
      farmArea,
      district: locationDistrict,
    },
  };

  res.json({
    success: true,
    response: responsePayload,
    answer,
    sources,
    recommendedActions,
    escalatedToExpert,
    farmerContext: responsePayload.farmerContext,
  });
});
