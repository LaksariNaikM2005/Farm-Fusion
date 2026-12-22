/**
 * Research-Grounded Crop Intelligence & Profitability Engine (ICAR / UAS / TNAU / CACP Benchmarks)
 *
 * Replaces static mock crop recommendations with dynamic multi-factor scoring across
 * 18 major Indian crops, live APMC mandi price enrichment, NPK deficit & Urea/DAP/MOP
 * fertilizer bag estimation, pH remediation, Bear/Base/Bull risk scenarios, and a 5x5
 * price × yield sensitivity matrix.
 */

import { getCachedMarketRecords } from "../controllers/external.controller.js";

export const CROP_DATABASE = [
  {
    crop: "Tomato",
    botanical: "Solanum lycopersicum",
    marketKey: "Tomato",
    soils: ["Red", "Loamy", "Alluvial", "Black"],
    phRange: [6.0, 7.2],
    idealN: 150, idealP: 80, idealK: 110,
    tempRange: [18, 30], rainfallRange: [550, 1100],
    waterReq: "MEDIUM",
    irrigationFit: ["Borewell / Tube Well", "Drip", "Sprinkler", "Canal"],
    seasons: ["KHARIF", "RABI", "WHOLE_YEAR"],
    durationDays: "100–120 days",
    yieldRangeKgAcre: [16000, 22000, 28000],
    benchmarkPriceKg: 22,
    costBreakdownPerAcre: { seed: 6000, fertilizer: 9500, pesticide: 4500, labor: 11000, machinery: 4500, irrigation: 3500, transport: 3500, landMisc: 2500 },
    varieties: ["Arka Rakshak (IIHR)", "Arka Samrat", "Syngenta Abhinav"],
    source: "ICAR-IIHR Bengaluru Package of Practices",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Finger Millet (Ragi)",
    botanical: "Eleusine coracana",
    marketKey: "Ragi",
    soils: ["Red", "Laterite", "Loamy", "Sandy"],
    phRange: [5.5, 7.5],
    idealN: 60, idealP: 30, idealK: 30,
    tempRange: [20, 34], rainfallRange: [450, 1000],
    waterReq: "LOW",
    irrigationFit: ["Rainfed", "Borewell / Tube Well", "Sprinkler", "Canal"],
    seasons: ["KHARIF", "RABI"],
    durationDays: "105–120 days",
    yieldRangeKgAcre: [1000, 1500, 2000],
    benchmarkPriceKg: 38,
    costBreakdownPerAcre: { seed: 1200, fertilizer: 3200, pesticide: 800, labor: 6500, machinery: 2500, irrigation: 800, transport: 1000, landMisc: 1000 },
    varieties: ["GPU-28", "ML-365", "Indaf-9"],
    source: "UAS Bengaluru GKVK Dryland Agronomy Guide",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Paddy (Rice)",
    botanical: "Oryza sativa",
    marketKey: "Rice",
    soils: ["Alluvial", "Clay", "Loamy", "Black"],
    phRange: [5.2, 7.2],
    idealN: 120, idealP: 60, idealK: 50,
    tempRange: [22, 35], rainfallRange: [1100, 2000],
    waterReq: "VERY_HIGH",
    irrigationFit: ["Canal", "Borewell / Tube Well", "Flood"],
    seasons: ["KHARIF", "RABI"],
    durationDays: "120–135 days",
    yieldRangeKgAcre: [2000, 2600, 3200],
    benchmarkPriceKg: 24,
    costBreakdownPerAcre: { seed: 2400, fertilizer: 5800, pesticide: 2600, labor: 9500, machinery: 5200, irrigation: 3500, transport: 1800, landMisc: 1800 },
    varieties: ["BPT 5204 (Sona Masoori)", "Arize 6444 Gold", "IR-64"],
    source: "ICAR-NRRI Cuttack Package of Practices",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Wheat",
    botanical: "Triticum aestivum",
    marketKey: "Wheat",
    soils: ["Alluvial", "Loamy", "Black", "Clay"],
    phRange: [6.0, 7.8],
    idealN: 120, idealP: 60, idealK: 40,
    tempRange: [12, 24], rainfallRange: [400, 750],
    waterReq: "MEDIUM",
    irrigationFit: ["Canal", "Borewell / Tube Well", "Sprinkler"],
    seasons: ["RABI"],
    durationDays: "115–130 days",
    yieldRangeKgAcre: [1600, 2100, 2600],
    benchmarkPriceKg: 25,
    costBreakdownPerAcre: { seed: 2800, fertilizer: 5200, pesticide: 1800, labor: 5500, machinery: 4800, irrigation: 2400, transport: 1500, landMisc: 1500 },
    varieties: ["HD 2967", "PBW 343", "HD 3086"],
    source: "ICAR-IIWBR Karnal Rabi Agronomy Standards",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Maize (Corn)",
    botanical: "Zea mays",
    marketKey: "Maize",
    soils: ["Loamy", "Red", "Alluvial", "Black"],
    phRange: [5.8, 7.5],
    idealN: 135, idealP: 60, idealK: 45,
    tempRange: [20, 32], rainfallRange: [550, 950],
    waterReq: "MEDIUM",
    irrigationFit: ["Borewell / Tube Well", "Rainfed", "Drip", "Sprinkler", "Canal"],
    seasons: ["KHARIF", "RABI", "WHOLE_YEAR"],
    durationDays: "95–115 days",
    yieldRangeKgAcre: [2000, 2800, 3600],
    benchmarkPriceKg: 22,
    costBreakdownPerAcre: { seed: 2200, fertilizer: 5400, pesticide: 2200, labor: 6000, machinery: 4200, irrigation: 1800, transport: 1800, landMisc: 1400 },
    varieties: ["Pioneer P3396", "DKC 9108", "NK 6240"],
    source: "ICAR-IIMR Ludhiana Maize Production Guide",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Potato",
    botanical: "Solanum tuberosum",
    marketKey: "Potato",
    soils: ["Loamy", "Alluvial", "Sandy", "Red"],
    phRange: [5.2, 6.8],
    idealN: 150, idealP: 90, idealK: 120,
    tempRange: [14, 24], rainfallRange: [500, 900],
    waterReq: "MEDIUM",
    irrigationFit: ["Drip", "Sprinkler", "Borewell / Tube Well", "Canal"],
    seasons: ["RABI", "KHARIF"],
    durationDays: "90–110 days",
    yieldRangeKgAcre: [8000, 11000, 14500],
    benchmarkPriceKg: 18,
    costBreakdownPerAcre: { seed: 18000, fertilizer: 11000, pesticide: 5200, labor: 10500, machinery: 6000, irrigation: 3200, transport: 4000, landMisc: 2800 },
    varieties: ["Kufri Jyoti", "Kufri Pukhraj", "Kufri Bahar"],
    source: "ICAR-CPRI Shimla Potato Cultivation Manual",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Onion",
    botanical: "Allium cepa",
    marketKey: "Onion",
    soils: ["Loamy", "Red", "Black", "Alluvial"],
    phRange: [6.0, 7.5],
    idealN: 110, idealP: 55, idealK: 75,
    tempRange: [16, 30], rainfallRange: [450, 800],
    waterReq: "MEDIUM",
    irrigationFit: ["Drip", "Sprinkler", "Borewell / Tube Well"],
    seasons: ["KHARIF", "RABI"],
    durationDays: "110–130 days",
    yieldRangeKgAcre: [7000, 9500, 12500],
    benchmarkPriceKg: 24,
    costBreakdownPerAcre: { seed: 5500, fertilizer: 7800, pesticide: 3800, labor: 12000, machinery: 4000, irrigation: 2800, transport: 3200, landMisc: 2200 },
    varieties: ["Bhima Super", "Arka Kalyan", "Nasik Red N-53"],
    source: "ICAR-DOGR Pune Onion Production Guidelines",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Green Chilli",
    botanical: "Capsicum annuum",
    marketKey: "Green Chilli",
    soils: ["Red", "Loamy", "Black", "Alluvial"],
    phRange: [6.0, 7.2],
    idealN: 140, idealP: 70, idealK: 80,
    tempRange: [20, 32], rainfallRange: [600, 1100],
    waterReq: "MEDIUM",
    irrigationFit: ["Drip", "Borewell / Tube Well", "Sprinkler"],
    seasons: ["KHARIF", "RABI", "WHOLE_YEAR"],
    durationDays: "140–170 days",
    yieldRangeKgAcre: [6000, 9000, 12000],
    benchmarkPriceKg: 35,
    costBreakdownPerAcre: { seed: 4800, fertilizer: 8800, pesticide: 6200, labor: 14000, machinery: 4000, irrigation: 3500, transport: 3200, landMisc: 2500 },
    varieties: ["Tejaswini F1", "Arka Meghana", "Syngenta G-4"],
    source: "ICAR-IIHR Bengaluru Chilli IPM Guide",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Cotton",
    botanical: "Gossypium hirsutum",
    marketKey: "Cotton",
    soils: ["Black", "Loamy", "Alluvial", "Red"],
    phRange: [6.0, 8.2],
    idealN: 120, idealP: 60, idealK: 60,
    tempRange: [22, 36], rainfallRange: [550, 1000],
    waterReq: "MEDIUM",
    irrigationFit: ["Rainfed", "Drip", "Borewell / Tube Well", "Canal"],
    seasons: ["KHARIF"],
    durationDays: "155–180 days",
    yieldRangeKgAcre: [700, 1050, 1400],
    benchmarkPriceKg: 72,
    costBreakdownPerAcre: { seed: 2800, fertilizer: 6800, pesticide: 6500, labor: 12500, machinery: 4000, irrigation: 2000, transport: 2000, landMisc: 2000 },
    varieties: ["RCH-659 BG-II", "MRC-7017", "Suraj"],
    source: "ICAR-CICR Nagpur Cotton Agronomy Bulletin",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Soybean",
    botanical: "Glycine max",
    marketKey: "Soyabean",
    soils: ["Black", "Loamy", "Red"],
    phRange: [6.0, 7.5],
    idealN: 30, idealP: 60, idealK: 40,
    tempRange: [20, 32], rainfallRange: [600, 1000],
    waterReq: "LOW",
    irrigationFit: ["Rainfed", "Sprinkler", "Borewell / Tube Well"],
    seasons: ["KHARIF"],
    durationDays: "95–105 days",
    yieldRangeKgAcre: [700, 1000, 1300],
    benchmarkPriceKg: 48,
    costBreakdownPerAcre: { seed: 3400, fertilizer: 3600, pesticide: 2400, labor: 5200, machinery: 3800, irrigation: 900, transport: 1200, landMisc: 1200 },
    varieties: ["JS 335", "JS 95-60", "MACS 1188"],
    source: "ICAR-IISR Indore Soybean Package",
    legumeNFixKgHa: 45,
  },
  {
    crop: "Groundnut",
    botanical: "Arachis hypogaea",
    marketKey: "Groundnut",
    soils: ["Sandy", "Red", "Loamy"],
    phRange: [5.8, 7.2],
    idealN: 25, idealP: 50, idealK: 40,
    tempRange: [22, 34], rainfallRange: [450, 800],
    waterReq: "LOW",
    irrigationFit: ["Rainfed", "Sprinkler", "Borewell / Tube Well"],
    seasons: ["KHARIF", "RABI"],
    durationDays: "105–120 days",
    yieldRangeKgAcre: [750, 1100, 1450],
    benchmarkPriceKg: 64,
    costBreakdownPerAcre: { seed: 6200, fertilizer: 3800, pesticide: 2200, labor: 7500, machinery: 3600, irrigation: 1500, transport: 1500, landMisc: 1500 },
    varieties: ["TG 37A", "TMV-2", "GPBD-4"],
    source: "ICAR-DGR Junagadh Oilseed Standards",
    legumeNFixKgHa: 40,
  },
  {
    crop: "Pigeon Pea (Tur Dal)",
    botanical: "Cajanus cajan",
    marketKey: "Arhar",
    soils: ["Red", "Black", "Loamy"],
    phRange: [5.8, 7.8],
    idealN: 25, idealP: 50, idealK: 25,
    tempRange: [20, 35], rainfallRange: [500, 950],
    waterReq: "LOW",
    irrigationFit: ["Rainfed", "Sprinkler", "Borewell / Tube Well"],
    seasons: ["KHARIF"],
    durationDays: "150–180 days",
    yieldRangeKgAcre: [600, 900, 1250],
    benchmarkPriceKg: 78,
    costBreakdownPerAcre: { seed: 1800, fertilizer: 3000, pesticide: 2800, labor: 6200, machinery: 2600, irrigation: 800, transport: 1200, landMisc: 1200 },
    varieties: ["BRG-1", "BRG-2", "ICPL 87119 (Asha)"],
    source: "ICAR-IIPR Kanpur Pulses Advisory",
    legumeNFixKgHa: 50,
  },
  {
    crop: "Chickpea (Chana)",
    botanical: "Cicer arietinum",
    marketKey: "Bengal Gram",
    soils: ["Black", "Loamy", "Alluvial", "Clay"],
    phRange: [6.0, 8.2],
    idealN: 25, idealP: 50, idealK: 25,
    tempRange: [15, 28], rainfallRange: [300, 600],
    waterReq: "LOW",
    irrigationFit: ["Rainfed", "Sprinkler", "Borewell / Tube Well"],
    seasons: ["RABI"],
    durationDays: "95–115 days",
    yieldRangeKgAcre: [600, 850, 1150],
    benchmarkPriceKg: 58,
    costBreakdownPerAcre: { seed: 3200, fertilizer: 2600, pesticide: 1800, labor: 4800, machinery: 2800, irrigation: 700, transport: 1000, landMisc: 1000 },
    varieties: ["JG 11", "JAKI 9218", "A-1"],
    source: "ICAR-IIPR Kanpur Rabi Pulse Package",
    legumeNFixKgHa: 45,
  },
  {
    crop: "Mustard",
    botanical: "Brassica juncea",
    marketKey: "Mustard",
    soils: ["Alluvial", "Loamy", "Sandy", "Black"],
    phRange: [6.0, 7.8],
    idealN: 80, idealP: 40, idealK: 40,
    tempRange: [12, 24], rainfallRange: [300, 600],
    waterReq: "LOW",
    irrigationFit: ["Rainfed", "Sprinkler", "Canal", "Borewell / Tube Well"],
    seasons: ["RABI"],
    durationDays: "105–120 days",
    yieldRangeKgAcre: [550, 800, 1050],
    benchmarkPriceKg: 56,
    costBreakdownPerAcre: { seed: 900, fertilizer: 3600, pesticide: 1600, labor: 4500, machinery: 2600, irrigation: 1200, transport: 1000, landMisc: 1000 },
    varieties: ["Pusa Bold", "RH 749", "NRCHB 101"],
    source: "ICAR-DRMR Bharatpur Oilseed Guide",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Sugarcane",
    botanical: "Saccharum officinarum",
    marketKey: "Sugarcane",
    soils: ["Alluvial", "Black", "Loamy", "Red"],
    phRange: [6.0, 7.8],
    idealN: 250, idealP: 100, idealK: 125,
    tempRange: [22, 36], rainfallRange: [1100, 1800],
    waterReq: "VERY_HIGH",
    irrigationFit: ["Drip", "Canal", "Borewell / Tube Well", "Flood"],
    seasons: ["WHOLE_YEAR"],
    durationDays: "300–360 days",
    yieldRangeKgAcre: [35000, 48000, 62000],
    benchmarkPriceKg: 3.4,
    costBreakdownPerAcre: { seed: 12000, fertilizer: 14000, pesticide: 4000, labor: 18000, machinery: 7000, irrigation: 6500, transport: 7500, landMisc: 4000 },
    varieties: ["Co 86032", "Co 0238", "VCF 0517"],
    source: "ICAR-SBI Coimbatore Sugarcane Advisory",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Cabbage",
    botanical: "Brassica oleracea var. capitata",
    marketKey: "Cabbage",
    soils: ["Loamy", "Alluvial", "Red", "Clay"],
    phRange: [6.0, 7.2],
    idealN: 130, idealP: 65, idealK: 80,
    tempRange: [14, 24], rainfallRange: [500, 900],
    waterReq: "MEDIUM",
    irrigationFit: ["Drip", "Sprinkler", "Borewell / Tube Well"],
    seasons: ["RABI", "KHARIF"],
    durationDays: "65–85 days",
    yieldRangeKgAcre: [11000, 15000, 19000],
    benchmarkPriceKg: 14,
    costBreakdownPerAcre: { seed: 3800, fertilizer: 7200, pesticide: 3800, labor: 9000, machinery: 3500, irrigation: 2400, transport: 3000, landMisc: 1800 },
    varieties: ["Golden Acre", "Green Express", "Pride of India"],
    source: "ICAR-IIHR Bengaluru Cole Crops Guide",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Cauliflower",
    botanical: "Brassica oleracea var. botrytis",
    marketKey: "Cauliflower",
    soils: ["Loamy", "Alluvial", "Red"],
    phRange: [5.8, 7.2],
    idealN: 130, idealP: 70, idealK: 75,
    tempRange: [13, 23], rainfallRange: [500, 900],
    waterReq: "MEDIUM",
    irrigationFit: ["Drip", "Sprinkler", "Borewell / Tube Well"],
    seasons: ["RABI"],
    durationDays: "75–95 days",
    yieldRangeKgAcre: [8000, 11500, 15000],
    benchmarkPriceKg: 18,
    costBreakdownPerAcre: { seed: 4200, fertilizer: 7400, pesticide: 3900, labor: 9200, machinery: 3500, irrigation: 2500, transport: 3000, landMisc: 1800 },
    varieties: ["Pusa Snowball K-1", "Pusa Sharad", "Syngenta CFL-1522"],
    source: "ICAR-IARI New Delhi Vegetable Production Manual",
    legumeNFixKgHa: 0,
  },
  {
    crop: "Brinjal (Eggplant)",
    botanical: "Solanum melongena",
    marketKey: "Brinjal",
    soils: ["Loamy", "Red", "Alluvial", "Black"],
    phRange: [5.8, 7.2],
    idealN: 120, idealP: 65, idealK: 75,
    tempRange: [20, 32], rainfallRange: [600, 1050],
    waterReq: "MEDIUM",
    irrigationFit: ["Drip", "Borewell / Tube Well", "Sprinkler"],
    seasons: ["KHARIF", "RABI", "WHOLE_YEAR"],
    durationDays: "120–145 days",
    yieldRangeKgAcre: [10000, 14000, 18000],
    benchmarkPriceKg: 20,
    costBreakdownPerAcre: { seed: 3500, fertilizer: 7800, pesticide: 4800, labor: 11500, machinery: 3600, irrigation: 2800, transport: 3000, landMisc: 2000 },
    varieties: ["VNR 212 F1", "Arka Shirish", "Pusa Purple Long"],
    source: "ICAR-IIHR Bengaluru Solanaceous Advisory",
    legumeNFixKgHa: 0,
  },
];

function rangeScore(val, [minV, maxV], pad) {
  if (val >= minV && val <= maxV) return 1.0;
  const dist = val < minV ? minV - val : val - maxV;
  return Math.max(0.15, 1.0 - dist / pad);
}

function nutrientScore(soilVal, idealVal) {
  const ratio = soilVal / Math.max(1, idealVal);
  if (ratio >= 0.85 && ratio <= 1.25) return 1.0;
  if (ratio < 0.85) return Math.max(0.25, ratio / 0.85);
  return Math.max(0.45, 1.0 - (ratio - 1.25) * 0.35);
}

function lookupLiveMandiPricePerKg(marketKey) {
  try {
    const cached = getCachedMarketRecords();
    const records = Array.isArray(cached?.records) ? cached.records : [];
    const matches = records.filter((r) =>
      String(r.commodity || "").toLowerCase().includes(marketKey.toLowerCase())
    );
    if (!matches.length) return null;
    const avgModalQtl = matches.reduce((s, r) => s + Number(r.modalPrice || 0), 0) / matches.length;
    if (!avgModalQtl || avgModalQtl <= 0) return null;
    return {
      pricePerKg: Number((avgModalQtl / 100).toFixed(2)),
      modalPerQtl: Math.round(avgModalQtl),
      mandiCount: matches.length,
    };
  } catch {
    return null;
  }
}

export function buildFertilizerAdvisory({ nitrogen, phosphorus, potassium, soilPh }, crop) {
  const nGap = Math.max(0, Math.round(crop.idealN - nitrogen));
  const pGap = Math.max(0, Math.round(crop.idealP - phosphorus));
  const kGap = Math.max(0, Math.round(crop.idealK - potassium));

  // Standard fertilizer nutrient contents: DAP (18% N, 46% P), Urea (46% N), MOP (60% K)
  const dapKgHa = pGap > 0 ? Math.round((pGap / 0.46)) : 0;
  const nFromDap = Math.round(dapKgHa * 0.18);
  const ureaKgHa = Math.max(0, Math.round((nGap - nFromDap) / 0.46));
  const mopKgHa = kGap > 0 ? Math.round(kGap / 0.60) : 0;

  // Convert per hectare -> per acre (÷ 2.471)
  const toAcre = (v) => Math.round(v / 2.471);
  let phRemediation = "Soil pH is in a healthy range for nutrient uptake.";
  if (soilPh < 6.0) {
    phRemediation = `Acidic soil (pH ${soilPh}): apply agricultural lime/dolomite @ 2–4 quintals/acre 3 weeks before sowing.`;
  } else if (soilPh > 8.2) {
    phRemediation = `Alkaline/sodic soil (pH ${soilPh}): apply agricultural gypsum @ 1–2 tonnes/acre with Dhaincha green manuring.`;
  }

  return {
    deficitKgHa: { n: nGap, p: pGap, k: kGap },
    perAcreDosageEstimate: {
      ureaKg: toAcre(ureaKgHa),
      ureaBags45kg: Number((toAcre(ureaKgHa) / 45).toFixed(2)),
      dapKg: toAcre(dapKgHa),
      dapBags50kg: Number((toAcre(dapKgHa) / 50).toFixed(2)),
      mopKg: toAcre(mopKgHa),
      mopBags50kg: Number((toAcre(mopKgHa) / 50).toFixed(2)),
    },
    estimatedFertilizerCostPerAcre: Math.round(
      (toAcre(ureaKgHa) / 45) * 267 + (toAcre(dapKgHa) / 50) * 1350 + (toAcre(mopKgHa) / 50) * 1700
    ),
    phRemediation,
    note: "Indicative NPK gap estimate based on ICAR soil balance formula; confirm with Soil Health Card & KVK.",
  };
}

export function evaluateDynamicCropRecommendations(input = {}) {
  const soilType = String(input.soilType || "Red");
  const soilPh = Number(input.soilPh ?? 6.8);
  const nitrogen = Number(input.nitrogen ?? 160);
  const phosphorus = Number(input.phosphorus ?? 45);
  const potassium = Number(input.potassium ?? 190);
  const irrigationType = String(input.irrigationType || "Borewell / Tube Well");
  const season = String(input.season || "KHARIF").toUpperCase();
  const temperatureC = Number(input.temperatureC ?? 27);
  const rainfallMm = Number(input.rainfallMm ?? 750);

  const ranked = CROP_DATABASE.map((c) => {
    const soilScore = c.soils.some((s) => s.toLowerCase() === soilType.toLowerCase()) ? 1.0 : 0.45;
    const phScore = rangeScore(soilPh, c.phRange, 2.2);
    const nScore = nutrientScore(nitrogen, c.idealN);
    const pScore = nutrientScore(phosphorus, c.idealP);
    const kScore = nutrientScore(potassium, c.idealK);
    const npkScore = (nScore + pScore + kScore) / 3;

    const irrLower = irrigationType.toLowerCase();
    const irrMatch = c.irrigationFit.some((f) => irrLower.includes(f.toLowerCase().split(" ")[0]));
    const irrScore = irrMatch
      ? 1.0
      : irrLower.includes("rainfed") && c.waterReq === "VERY_HIGH"
      ? 0.25
      : irrLower.includes("rainfed") && c.waterReq === "MEDIUM"
      ? 0.65
      : 0.78;

    const seasonScore = c.seasons.includes(season) || c.seasons.includes("WHOLE_YEAR") ? 1.0 : 0.50;
    const tempScore = rangeScore(temperatureC, c.tempRange, 14);
    const rainScore = rangeScore(rainfallMm, c.rainfallRange, 750);
    const climateScore = (tempScore + rainScore) / 2;

    const composite =
      soilScore * 0.15 +
      phScore * 0.15 +
      npkScore * 0.25 +
      irrScore * 0.15 +
      seasonScore * 0.10 +
      climateScore * 0.20;

    const scorePct = Math.round(Math.min(99, Math.max(25, composite * 100)));
    const costPerAcre = Object.values(c.costBreakdownPerAcre).reduce((a, b) => a + b, 0);
    const liveMarket = lookupLiveMandiPricePerKg(c.marketKey);
    const marketPriceKg = liveMarket?.pricePerKg || c.benchmarkPriceKg;
    const avgYieldKg = c.yieldRangeKgAcre[1];
    const estRevenuePerAcre = Math.round(avgYieldKg * marketPriceKg);
    const estNetProfitPerAcre = estRevenuePerAcre - costPerAcre;
    const bcRatio = costPerAcre > 0 ? Number((estRevenuePerAcre / costPerAcre).toFixed(2)) : 0;

    const fertilizerPlan = buildFertilizerAdvisory({ nitrogen, phosphorus, potassium, soilPh }, c);

    return {
      crop: c.crop,
      botanicalName: c.botanical,
      growthDurationDays: c.durationDays,
      avgYieldPerAcreKg: avgYieldKg,
      yieldRangeKgAcre: c.yieldRangeKgAcre,
      recommendationScore: scorePct,
      riskLevel: scorePct >= 80 ? "LOW" : scorePct >= 62 ? "MODERATE" : "HIGH",
      waterRequirement: c.waterReq,
      modelVersion: "FarmFusion-ICAR-Dynamic-v3.0",
      scoreBreakdown: {
        soilMatch: Math.round(soilScore * 100),
        phMatch: Math.round(phScore * 100),
        npkMatch: Math.round(npkScore * 100),
        irrigationMatch: Math.round(irrScore * 100),
        seasonMatch: Math.round(seasonScore * 100),
        climateMatch: Math.round(climateScore * 100),
      },
      bestVarieties: c.varieties,
      costPerAcreEstimate: costPerAcre,
      costBreakdownPerAcre: c.costBreakdownPerAcre,
      avgMarketPricePerKg: marketPriceKg,
      priceSource: liveMarket ? `LIVE_APMC (${liveMarket.mandiCount} mandis)` : "ICAR_CACP_BENCHMARK",
      estimatedRevenuePerAcre: estRevenuePerAcre,
      estimatedProfitPerAcre: estNetProfitPerAcre,
      bcRatio,
      legumeNitrogenCreditKgHa: c.legumeNFixKgHa,
      fertilizerPlan,
      academicSource: c.source,
      disclaimer:
        c.legumeNFixKgHa > 0
          ? `Fixes ~${c.legumeNFixKgHa} kg N/ha biologically — lowers Urea demand for the next crop.`
          : "Indicative agronomic match calibrated to ICAR/UAS benchmarks. Verify locally with KVK.",
    };
  });

  ranked.sort((a, b) => b.recommendationScore - a.recommendationScore || b.estimatedProfitPerAcre - a.estimatedProfitPerAcre);

  return {
    evaluated: { soilType, soilPh, nitrogen, phosphorus, potassium, irrigationType, season, temperatureC, rainfallMm },
    totalEvaluated: ranked.length,
    topRecommendations: ranked.slice(0, 8),
    comparisonMatrix: ranked.slice(0, 4),
    phStatus:
      soilPh < 6.0
        ? { level: "ACIDIC", advice: "Soil pH is acidic (< 6.0). Consider applying agricultural lime @ 2–4 quintals/acre before sowing." }
        : soilPh > 8.2
        ? { level: "ALKALINE", advice: "Soil pH is alkaline (> 8.2). Incorporate gypsum @ 1–2 tonnes/acre with Dhaincha green manuring." }
        : { level: "OPTIMAL", advice: `Soil pH (${soilPh}) is ideal for most major Indian field & vegetable crops.` },
  };
}

export function calculateAdvancedProfitability(input = {}) {
  const cropName = String(input.cropName || "Tomato").trim();
  const landArea = Math.max(0.1, Number(input.landArea) || 1.0);
  const seedCost = Math.max(0, Number(input.seedCost) || 0);
  const fertilizerCost = Math.max(0, Number(input.fertilizerCost) || 0);
  const pesticideCost = Math.max(0, Number(input.pesticideCost) || 0);
  const laborCost = Math.max(0, Number(input.laborCost) || 0);
  const machineryCost = Math.max(0, Number(input.machineryCost) || 0);
  const irrigationCost = Math.max(0, Number(input.irrigationCost) || 0);
  const transportCost = Math.max(0, Number(input.transportCost) || 0);
  const landMiscCost = Math.max(0, Number(input.landMiscCost) || 0);
  const expectedYieldKg = Math.max(1, Number(input.expectedYieldKg) || 1000);
  const marketPricePerKg = Math.max(0.1, Number(input.marketPricePerKg) || 20);
  const insuranceRatePct = Math.max(0, Number(input.insuranceRatePct ?? 2));

  const matchedCrop = CROP_DATABASE.find((c) => c.crop.toLowerCase().includes(cropName.toLowerCase()));
  const liveMarket = lookupLiveMandiPricePerKg(matchedCrop?.marketKey || cropName);

  const subTotalCost = seedCost + fertilizerCost + pesticideCost + laborCost + machineryCost + irrigationCost + transportCost + landMiscCost;
  const totalRevenue = Math.round(expectedYieldKg * marketPricePerKg);
  const pmfbyPremiumEstimate = Math.round((subTotalCost * insuranceRatePct) / 100);
  const totalCost = subTotalCost + pmfbyPremiumEstimate;
  const netMargin = totalRevenue - totalCost;
  const roiPercent = totalCost > 0 ? Number(((netMargin / totalCost) * 100).toFixed(1)) : 0;
  const bcRatio = totalCost > 0 ? Number((totalRevenue / totalCost).toFixed(2)) : 0;
  const breakEvenPricePerKg = Number((totalCost / expectedYieldKg).toFixed(2));
  const breakEvenYieldKg = Math.round(totalCost / marketPricePerKg);
  const costPerKg = Number((totalCost / expectedYieldKg).toFixed(2));

  const costBreakdown = [
    { name: "Seeds", value: seedCost },
    { name: "Fertilizers", value: fertilizerCost },
    { name: "Crop Protection", value: pesticideCost },
    { name: "Labor", value: laborCost },
    { name: "Machinery", value: machineryCost },
    { name: "Irrigation", value: irrigationCost },
    { name: "Transport", value: transportCost },
    { name: "Land & Misc", value: landMiscCost },
    { name: "PMFBY Ins.", value: pmfbyPremiumEstimate },
  ].filter((c) => c.value > 0);

  const scenarios = [
    {
      name: "Pessimistic (Bear)",
      yieldFactor: 0.82,
      priceFactor: 0.80,
      revenue: Math.round(expectedYieldKg * 0.82 * marketPricePerKg * 0.80),
      cost: totalCost,
    },
    {
      name: "Expected (Base)",
      yieldFactor: 1.0,
      priceFactor: 1.0,
      revenue: totalRevenue,
      cost: totalCost,
    },
    {
      name: "Optimistic (Bull)",
      yieldFactor: 1.12,
      priceFactor: 1.20,
      revenue: Math.round(expectedYieldKg * 1.12 * marketPricePerKg * 1.20),
      cost: totalCost,
    },
  ].map((s) => ({
    ...s,
    netProfit: s.revenue - s.cost,
    roiPercent: s.cost > 0 ? Number((((s.revenue - s.cost) / s.cost) * 100).toFixed(1)) : 0,
  }));

  // 5x5 Price × Yield Sensitivity Matrix
  const yieldMultipliers = [0.75, 0.88, 1.0, 1.12, 1.25];
  const priceMultipliers = [0.75, 0.88, 1.0, 1.12, 1.25];
  const sensitivityMatrix = {
    priceHeaders: priceMultipliers.map((pm) => Number((marketPricePerKg * pm).toFixed(1))),
    rows: yieldMultipliers.map((ym) => {
      const yKg = Math.round(expectedYieldKg * ym);
      return {
        yieldKg: yKg,
        yieldLabel: `${Math.round(ym * 100)}% (${yKg.toLocaleString()} kg)`,
        cells: priceMultipliers.map((pm) => {
          const p = marketPricePerKg * pm;
          const profit = Math.round(yKg * p - totalCost);
          return { price: Number(p.toFixed(1)), profit };
        }),
      };
    }),
  };

  return {
    economics: {
      cropName,
      landArea,
      totalCost,
      costPerAcre: Math.round(totalCost / landArea),
      costPerKg,
      totalRevenue,
      revenuePerAcre: Math.round(totalRevenue / landArea),
      netMargin,
      profitPerAcre: Math.round(netMargin / landArea),
      returnOnInvestmentPercent: roiPercent,
      benefitCostRatio: bcRatio,
      breakEvenPricePerKg,
      breakEvenYieldKg,
      safetyMarginPercent: Number((((expectedYieldKg - breakEvenYieldKg) / expectedYieldKg) * 100).toFixed(1)),
      pmfbyPremiumEstimate,
      insuranceRatePct,
      isProfitable: netMargin > 0,
      liveMandiPricePerKg: liveMarket?.pricePerKg || null,
      liveMandiCount: liveMarket?.mandiCount || 0,
    },
    costBreakdown,
    scenarios,
    sensitivityMatrix,
    disclaimer:
      "Financial projections are scenario estimates based on entered input costs and market rates. Actual returns vary with rainfall, pest incidence, and APMC auction prices.",
  };
}
