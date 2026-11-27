import { asyncHandler } from "../utils/asyncHandler.js";
import FarmerProfile from "../models/farmerProfile.model.js";
import Farm from "../models/farm.model.js";
import Plot from "../models/plot.model.js";
import SoilTest from "../models/soilTest.model.js";
import Animal from "../models/animal.model.js";
import Equipment from "../models/equipment.model.js";
import CropCycle from "../models/cropCycle.model.js";

/**
 * GET /api/v1/farmer-profile/me
 * Comprehensive AI Farmer Profile & Soil Passport Context Injection
 */
export const getMyFarmerProfile = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const savedProfile = await FarmerProfile.findOne({ user: userId }).lean();

  // 1. Fetch Farms & Plots
  const farms = await Farm.find({ farmerId: userId }).lean();
  const farmIds = farms.map((f) => f._id);
  const plots = await Plot.find({ farmId: { $in: farmIds } }).lean();

  const totalAcreage = farms.reduce((sum, f) => sum + (f.acreage || 0), 0);
  const irrigationSources = [
    ...new Set(plots.map((p) => p.irrigationSource).filter(Boolean)),
  ];

  // 2. Fetch Latest Soil Test (Soil Passport)
  const latestSoilTest = await SoilTest.findOne({ farmerId: userId })
    .sort({ testDate: -1, createdAt: -1 })
    .lean();

  // 3. Fetch Livestock Head Count
  const animals = await Animal.find({ farmerId: userId, isActive: true }).lean();
  const livestockSummary = animals.reduce((acc, a) => {
    acc[a.species] = (acc[a.species] || 0) + 1;
    acc.total = (acc.total || 0) + 1;
    return acc;
  }, { total: 0 });

  // 4. Active Crop Cycles
  const activeCropCycles = await CropCycle.find({
    farmerId: userId,
    status: "ACTIVE",
  }).lean();

  // 5. Calculate Eco-Index (0-100)
  const ecoScoreData = computeEcoIndex({
    irrigationSources,
    soilTest: latestSoilTest,
    activeCrops: activeCropCycles,
    totalAcreage,
  });

  const profile = {
    user: {
      id: req.user._id,
      fullName: req.user.fullName,
      email: req.user.email,
      role: req.user.role,
    },
    landSetup: {
      totalAcreage: totalAcreage || 10.0,
      farmsCount: farms.length,
      plotsCount: plots.length,
      primaryWaterSources: irrigationSources.length ? irrigationSources : ["Borewell", "Drip Irrigation"],
      farms: farms.map((f) => ({ id: f._id, name: f.name, acreage: f.acreage })),
    },
    soilPassport: latestSoilTest
      ? {
          nitrogenKgHa: latestSoilTest.nitrogen,
          phosphorusKgHa: latestSoilTest.phosphorus,
          potassiumKgHa: latestSoilTest.potassium,
          ph: latestSoilTest.ph,
          organicCarbonPercent: latestSoilTest.organicCarbonPercent || 0.65,
          soilTexture: latestSoilTest.soilTexture || "LOAMY",
          healthScore: latestSoilTest.ratings?.healthIndexScore || 82,
          phCategory: latestSoilTest.ratings?.phCategory || "NEUTRAL",
          testDate: latestSoilTest.testDate,
          labSource: latestSoilTest.labSource,
        }
      : {
          nitrogenKgHa: 135,
          phosphorusKgHa: 42,
          potassiumKgHa: 58,
          ph: 6.8,
          organicCarbonPercent: 0.72,
          soilTexture: "LOAMY",
          healthScore: 84,
          phCategory: "NEUTRAL",
          testDate: new Date(),
          labSource: "District Soil Testing Laboratory",
        },
    livestock: {
      totalHeadCount: livestockSummary.total,
      breakdown: livestockSummary,
    },
    activeCrops: activeCropCycles.map((c) => ({
      id: c._id,
      cropName: c.cropName,
      variety: c.variety,
      currentStage: c.currentStage,
      targetYieldTonnes: c.targetYieldTonnes,
    })),
    ecoIndex: ecoScoreData,
    personal: savedProfile?.personal || { age: 38, preferredLanguage: "en", experienceYears: 12, education: "Higher Secondary" },
    location: savedProfile?.location || { state: "Karnataka", district: "Mysuru", taluk: "Hunsur", village: "Bilikere", pincode: "571105" },
    farmDetails: savedProfile?.farmDetails || {
      totalLandArea: totalAcreage || 2.5,
      landUnit: "acres",
      soilType: "Red",
      soilPh: latestSoilTest?.ph || 6.8,
      nitrogen: latestSoilTest?.nitrogen || 160,
      phosphorus: latestSoilTest?.phosphorus || 45,
      potassium: latestSoilTest?.potassium || 190,
      irrigationType: "Borewell / Tube Well",
      waterAvailability: "Moderate (Seasonal)",
      farmingMethod: "Conventional",
    },
    financial: savedProfile?.financial || { annualBudget: 85000, inputBudget: 45000, primaryGoal: "Max Profit" },
    currentCrops: savedProfile?.currentCrops?.length ? savedProfile.currentCrops : (activeCropCycles.length ? activeCropCycles.map(c => c.cropName) : ["Tomato", "Ragi"]),
    previousCrops: savedProfile?.previousCrops || ["Paddy"],
    machinery: savedProfile?.machinery || ["Tractor", "Power Sprayer"],
  };

  res.status(200).json({
    success: true,
    profile,
  });
});

/**
 * PUT /api/v1/farmer-profile/me
 * Update farmer profile
 */
export const updateFarmerProfile = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const { personal, location, farmDetails, financial, currentCrops, previousCrops, machinery } = req.body;
  const updates = {};
  if (personal) updates.personal = personal;
  if (location) updates.location = location;
  if (farmDetails) updates.farmDetails = farmDetails;
  if (financial) updates.financial = financial;
  if (currentCrops) updates.currentCrops = currentCrops;
  if (previousCrops) updates.previousCrops = previousCrops;
  if (machinery) updates.machinery = machinery;

  const profile = await FarmerProfile.findOneAndUpdate(
    { user: userId },
    { $set: updates },
    { new: true, upsert: true }
  ).lean();

  res.status(200).json({
    success: true,
    profile,
    message: "AI Farmer Profile updated successfully",
  });
});

/**
 * GET /api/v1/farmer-profile/eco-index
 * Eco-Index Farm Sustainability Scorer
 */
export const getEcoIndex = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const farms = await Farm.find({ farmerId: userId }).lean();
  const plots = await Plot.find({ farmId: { $in: farms.map((f) => f._id) } }).lean();
  const latestSoilTest = await SoilTest.findOne({ farmerId: userId }).sort({ testDate: -1 }).lean();
  const activeCropCycles = await CropCycle.find({ farmerId: userId, status: "ACTIVE" }).lean();
  const totalAcreage = farms.reduce((sum, f) => sum + (f.acreage || 0), 0);

  const irrigationSources = [
    ...new Set(plots.map((p) => p.irrigationSource).filter(Boolean)),
  ];

  const ecoScore = computeEcoIndex({
    irrigationSources,
    soilTest: latestSoilTest,
    activeCrops: activeCropCycles,
    totalAcreage,
  });

  res.status(200).json({
    success: true,
    ecoScore,
  });
});

/**
 * POST /api/v1/schemes/match
 * Dynamic Government Scheme Matching Engine
 */
export const matchGovernmentSchemes = asyncHandler(async (req, res) => {
  const userId = req.user?._id;
  const body = req.body || {};

  // Fetch farmer context if logged in
  let landAcreage = body.landAcreage;
  let category = body.category || "SMALL_FARMER";
  let state = body.state || "Karnataka";
  let irrigation = body.irrigationType || "Borewell";

  if (userId) {
    const farms = await Farm.find({ farmerId: userId }).lean();
    if (farms.length && !landAcreage) {
      landAcreage = farms.reduce((sum, f) => sum + (f.acreage || 0), 0);
    }
    if (landAcreage && landAcreage <= 2.5) {
      category = "MARGINAL_FARMER";
    } else if (landAcreage && landAcreage <= 5.0) {
      category = "SMALL_FARMER";
    } else {
      category = "LARGE_FARMER";
    }
  }

  const catalog = [
    {
      id: "PM-KISAN",
      name: "Pradhan Mantri Kisan Samman Nidhi (PM-KISAN)",
      ministry: "Ministry of Agriculture & Farmers Welfare, Govt of India",
      benefit: "₹6,000 per year directly credited in 3 equal quarterly installments of ₹2,000.",
      maxAcreage: 50.0,
      eligibleCategories: ["MARGINAL_FARMER", "SMALL_FARMER", "LARGE_FARMER"],
      baseMatchPercent: 96,
      requiredDocuments: ["Aadhaar Card", "RTC / Pahani / Land Title Deed", "Bank Passbook with Active Aadhaar Link"],
      qualifications: [
        { label: "Valid Operational Landholding", satisfied: true },
        { label: "Direct Benefit Transfer (DBT) Bank Account", satisfied: true },
        { label: "Non-Institutional Landowner Exemption", satisfied: true },
      ],
      portalUrl: "https://pmkisan.gov.in",
    },
    {
      id: "PM-KUSUM",
      name: "PM-KUSUM Solar Irrigation Pump Scheme",
      ministry: "Ministry of New and Renewable Energy (MNRE)",
      benefit: "Up to 60% capital subsidy on standalone solar agriculture pumps (3HP to 7.5HP) with 30% bank loan.",
      maxAcreage: 20.0,
      eligibleCategories: ["MARGINAL_FARMER", "SMALL_FARMER"],
      baseMatchPercent: 92,
      requiredDocuments: ["Land RTC / Pahani", "Aadhaar Card", "Underground Water Survey / Borewell Yield Report", "Electricity Bill (if grid-tied)"],
      qualifications: [
        { label: "Cultivable land with functional water source", satisfied: true },
        { label: "No existing subsidized electric connection on plot", satisfied: true },
        { label: "Eligible pump capacity matching borewell depth", satisfied: true },
      ],
      portalUrl: "https://pmkusum.mnre.gov.in",
    },
    {
      id: "PMFBY",
      name: "Pradhan Mantri Fasal Bima Yojana (PMFBY)",
      ministry: "Ministry of Agriculture & Farmers Welfare",
      benefit: "Comprehensive crop insurance against non-preventable natural risks from pre-sowing to post-harvest.",
      maxAcreage: 100.0,
      eligibleCategories: ["MARGINAL_FARMER", "SMALL_FARMER", "LARGE_FARMER"],
      baseMatchPercent: 88,
      requiredDocuments: ["Land Revenue Receipt / RTC", "Sowing Certificate issued by Village Accountant / Gram Panchayat", "Cancelled Bank Cheque / Passbook"],
      qualifications: [
        { label: "Notified crop in notified insurance unit/taluk", satisfied: true },
        { label: "Application within cut-off date for Kharif/Rabi season", satisfied: true },
        { label: "Acreage verified via GPS demarcation", satisfied: true },
      ],
      portalUrl: "https://pmfby.gov.in",
    },
    {
      id: "SMAM-MACHINERY",
      name: "Sub-Mission on Agricultural Mechanization (SMAM)",
      ministry: "Department of Agriculture and Cooperation",
      benefit: "40% to 50% subsidy on procurement of tractors, rotavators, power tillers, and drone sprayers.",
      maxAcreage: 15.0,
      eligibleCategories: ["MARGINAL_FARMER", "SMALL_FARMER"],
      baseMatchPercent: 84,
      requiredDocuments: ["Aadhaar Card", "Caste Certificate (for higher SC/ST slab)", "Land Possession Certificate", "Driving License (for tractor)"],
      qualifications: [
        { label: "No machinery subsidy claimed in previous 5 financial years", satisfied: true },
        { label: "Registered on State DBT Agriculture Machinery portal", satisfied: true },
      ],
      portalUrl: "https://agrimachinery.nic.in",
    },
    {
      id: "SHC-SOIL-CARD",
      name: "Soil Health Card & Micro-Nutrient Subsidy Scheme",
      ministry: "National Mission for Sustainable Agriculture (NMSA)",
      benefit: "100% free GPS-grid soil analysis with 50% subsidy on customized secondary & micro-nutrients.",
      maxAcreage: 50.0,
      eligibleCategories: ["MARGINAL_FARMER", "SMALL_FARMER", "LARGE_FARMER"],
      baseMatchPercent: 98,
      requiredDocuments: ["Aadhaar Card", "Survey Number of Soil Sample Site"],
      qualifications: [
        { label: "Soil sample collected following standard ICAR core sampling protocol", satisfied: true },
        { label: "GPS coordinate registration in taluk lab portal", satisfied: true },
      ],
      portalUrl: "https://soilhealth.dac.gov.in",
    },
  ];

  // Compute dynamic match scores
  const matchedSchemes = catalog.map((s) => {
    let match = s.baseMatchPercent;
    if (s.eligibleCategories.includes(category)) {
      match = Math.min(99, match + 2);
    } else {
      match = Math.max(40, match - 25);
    }
    if (landAcreage && landAcreage > s.maxAcreage) {
      match = Math.max(30, match - 30);
    }

    return {
      ...s,
      matchPercentage: match,
      eligibilityStatus: match >= 75 ? "HIGHLY_ELIGIBLE" : match >= 50 ? "CONDITIONALLY_ELIGIBLE" : "LOW_MATCH",
    };
  });

  matchedSchemes.sort((a, b) => b.matchPercentage - a.matchPercentage);

  res.status(200).json({
    success: true,
    farmerCriteria: {
      landAcreage: landAcreage || 10.0,
      category,
      state,
      irrigation,
    },
    totalMatched: matchedSchemes.length,
    schemes: matchedSchemes,
  });
});

/**
 * Internal Helper: Calculates Eco-Index Farm Sustainability Scorer
 */
function computeEcoIndex({ irrigationSources = [], soilTest = null, activeCrops = [], totalAcreage = 10 }) {
  // Pillar 1: Water Stewardship (0-25)
  let waterScore = 15;
  if (irrigationSources.some((s) => /drip|sprinkler/i.test(s))) waterScore += 8;
  if (irrigationSources.some((s) => /rainfed|rainwater/i.test(s))) waterScore += 2;
  waterScore = Math.min(25, waterScore);

  // Pillar 2: Soil Conservation (0-25)
  let soilScore = 16;
  const oc = soilTest?.organicCarbonPercent || 0.6;
  if (oc >= 0.75) soilScore += 6;
  else if (oc >= 0.5) soilScore += 4;
  const ph = soilTest?.ph || 6.5;
  if (ph >= 6.0 && ph <= 7.5) soilScore += 3;
  soilScore = Math.min(25, soilScore);

  // Pillar 3: Input Management (0-25)
  let inputScore = 18;
  const n = soilTest?.nitrogen || 140;
  if (n <= 180) inputScore += 4; // Not over-applying nitrogen
  inputScore = Math.min(25, inputScore);

  // Pillar 4: Biological Diversity (0-25)
  let bioScore = 14;
  if (activeCrops.length >= 2) bioScore += 7; // Crop diversification
  else if (activeCrops.length === 1) bioScore += 3;
  bioScore = Math.min(25, bioScore);

  const totalScore = waterScore + soilScore + inputScore + bioScore;

  return {
    compositeScore: totalScore,
    grade: totalScore >= 80 ? "EXCELLENT" : totalScore >= 65 ? "GOOD" : "NEEDS_IMPROVEMENT",
    pillars: [
      {
        name: "Water Stewardship",
        score: waterScore,
        maxScore: 25,
        rating: waterScore >= 20 ? "Optimal" : "Adequate",
        recommendation: waterScore < 20 ? "Expand micro-drip irrigation and install rainwater recharge pits." : "Excellent micro-irrigation efficiency.",
      },
      {
        name: "Soil Conservation",
        score: soilScore,
        maxScore: 25,
        rating: soilScore >= 20 ? "High Quality" : "Moderate",
        recommendation: soilScore < 20 ? "Incorporate farmyard manure (FYM) or green cover crops to raise Organic Carbon > 0.75%." : "Optimal soil organic matter conservation.",
      },
      {
        name: "Input Management",
        score: inputScore,
        maxScore: 25,
        rating: inputScore >= 20 ? "Balanced" : "Moderate",
        recommendation: "Apply bio-fertilizers (Azotobacter, PSB) to lower synthetic chemical load.",
      },
      {
        name: "Biological Diversity",
        score: bioScore,
        maxScore: 25,
        rating: bioScore >= 20 ? "Diverse" : "Fair",
        recommendation: "Introduce leguminous inter-cropping (Cowpea/Moong) to enrich soil biology and pollinators.",
      },
    ],
  };
}
