import Scheme from "../models/scheme.model.js";
import FarmerProfile from "../models/farmerProfile.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// GET /api/v1/schemes
export const getSchemes = asyncHandler(async (req, res) => {
  const { category, schemeType, state, search } = req.query;
  const filter = { isActive: true };
  if (category && category !== "all") filter.category = category;
  if (schemeType && schemeType !== "ALL") filter.schemeType = String(schemeType).toUpperCase();
  if (state && state !== "All") {
    filter.$or = [{ state: "All India" }, { state }, { applicableStates: { $in: ["All India", state] } }];
  }
  if (search) {
    filter.$or = [
      { title: { $regex: search, $options: "i" } },
      { description: { $regex: search, $options: "i" } },
      { authority: { $regex: search, $options: "i" } },
    ];
  }

  let schemes = await Scheme.find(filter).sort({ createdAt: -1 });

  // Seed default schemes if database is empty
  if (schemes.length === 0 && !search && !category) {
    const defaultSchemes = [
      {
        title: "Pradhan Mantri Fasal Bima Yojana (PMFBY)",
        authority: "Ministry of Agriculture & Farmers Welfare, GoI",
        description: "Comprehensive risk coverage from pre-sowing to post-harvest losses due to natural perils.",
        eligibility: "All farmers growing notified crops in notified areas including sharecroppers.",
        benefits: "Maximum premium of only 2% for Kharif crops, 1.5% for Rabi, and 5% for commercial/horticultural crops.",
        howToApply: "Apply online at pmfby.gov.in or through nearest CSC or designated commercial banks.",
        category: "insurance",
        state: "All India",
        applicableStates: ["All India"],
        applicableCrops: ["All"],
        maxLandLimitAcres: 999,
        link: "https://pmfby.gov.in/",
      },
      {
        title: "PM Kisan Samman Nidhi (PM-KISAN)",
        authority: "Department of Agriculture and Farmers Welfare, GoI",
        description: "Direct financial assistance of ₹6,000 per year in three equal quarterly installments.",
        eligibility: "All landholding farmer families having cultivable land in their names.",
        benefits: "₹6,000 direct bank transfer per year.",
        howToApply: "Apply via pmkisan.gov.in portal or through local revenue officials.",
        category: "crop_support",
        state: "All India",
        applicableStates: ["All India"],
        applicableCrops: ["All"],
        maxLandLimitAcres: 999,
        link: "https://pmkisan.gov.in/",
      },
      {
        title: "PM-KUSUM Component B (Solar Agriculture Pumps)",
        authority: "Ministry of New and Renewable Energy (MNRE)",
        description: "60% subsidy for installation of stand-alone solar agriculture pumps up to 7.5 HP.",
        eligibility: "Individual farmers, water user associations, and farmer producer organizations.",
        benefits: "Up to 60% capital subsidy from Central and State governments.",
        howToApply: "Apply through State Nodal Renewable Energy Agency or designated DISCOM portal.",
        category: "equipment",
        state: "All India",
        applicableStates: ["All India"],
        applicableCrops: ["All"],
        maxLandLimitAcres: 999,
        link: "https://pmkusum.mnre.gov.in/",
      },
      {
        title: "Kisan Credit Card (KCC) Low Interest Scheme",
        authority: "NABARD & Reserve Bank of India",
        description: "Timely and adequate credit support for farming requirements with 3% prompt repayment incentive.",
        eligibility: "Owner cultivators, tenant farmers, sharecroppers, and SHGs of farmers.",
        benefits: "Effective interest rate of 4% per annum for credit up to ₹3,00,000.",
        howToApply: "Submit application form with land records to any commercial or cooperative bank branch.",
        category: "loan",
        state: "All India",
        applicableStates: ["All India"],
        applicableCrops: ["All"],
        maxLandLimitAcres: 999,
        link: "https://www.myscheme.gov.in/schemes/kcc",
      },
    ];
    await Scheme.insertMany(defaultSchemes);
    schemes = await Scheme.find(filter).sort({ createdAt: -1 });
  }

  res.json({ success: true, count: schemes.length, schemes });
});

// GET /api/v1/schemes/:id
export const getSchemeById = asyncHandler(async (req, res) => {
  const scheme = await Scheme.findById(req.params.id);
  if (!scheme) {
    const err = new Error("Scheme not found");
    err.statusCode = 404;
    throw err;
  }
  res.json({ success: true, scheme });
});

// POST /api/v1/schemes
export const createScheme = asyncHandler(async (req, res) => {
  const payload = { ...req.body, addedBy: req.user._id || req.user.id };
  if (!payload.deadline) delete payload.deadline;
  const scheme = await Scheme.create(payload);
  res.status(201).json({ success: true, scheme });
});

// PUT /api/v1/schemes/:id
export const updateScheme = asyncHandler(async (req, res) => {
  const payload = { ...req.body };
  if (payload.deadline === "") payload.deadline = null;
  const scheme = await Scheme.findByIdAndUpdate(req.params.id, { $set: payload }, { new: true });
  if (!scheme) {
    const err = new Error("Scheme not found");
    err.statusCode = 404;
    throw err;
  }
  res.json({ success: true, scheme });
});

// DELETE /api/v1/schemes/:id
export const deleteScheme = asyncHandler(async (req, res) => {
  const scheme = await Scheme.findByIdAndUpdate(req.params.id, { $set: { isActive: false } }, { new: true });
  if (!scheme) {
    const err = new Error("Scheme not found");
    err.statusCode = 404;
    throw err;
  }
  res.json({ success: true, message: "Scheme deleted" });
});

// POST /api/v1/schemes/match
export const matchSchemes = asyncHandler(async (req, res) => {
  let profile = null;
  const userId = req.user?._id || req.user?.id;
  if (userId) {
    profile = await FarmerProfile.findOne({ user: userId });
  }

  const {
    state = profile?.location?.state || "Karnataka",
    landArea = profile?.farmDetails?.totalLandArea || 2.5,
    crop = profile?.currentCrops?.[0] || "Tomato",
    farmingMethod = profile?.farmDetails?.farmingMethod || "Conventional",
    irrigationType = profile?.farmDetails?.irrigationType || "Drip",
  } = req.body;

  let schemes = await Scheme.find({ isActive: true });
  if (schemes.length === 0) {
    // Ensure default schemes exist
    await getSchemes(req, { json: () => {} });
    schemes = await Scheme.find({ isActive: true });
  }

  const evaluatedSchemes = schemes.map((s) => {
    let score = 50;
    const matched = [];
    const missingOrUnmet = [];

    // Check location
    if (
      s.state === "All" ||
      s.state === "All India" ||
      s.applicableStates?.includes("All India") ||
      s.applicableStates?.includes(state) ||
      s.state === state
    ) {
      score += 20;
      matched.push(`Location eligible for ${state}`);
    } else {
      score -= 20;
      missingOrUnmet.push(`Requires residency in ${s.state}`);
    }

    // Check land size limits
    const maxLand = s.maxLandLimitAcres || 999;
    const minLand = s.minLandLimitAcres || 0;
    if (landArea >= minLand && landArea <= maxLand) {
      score += 15;
      matched.push(`Landholding of ${landArea} acres qualifies (Limit: ${minLand}-${maxLand === 999 ? "No limit" : maxLand} acres)`);
    } else {
      score -= 15;
      missingOrUnmet.push(`Landholding exceeds scheme limit of ${maxLand} acres`);
    }

    // Check crop applicability
    if (
      !s.applicableCrops ||
      s.applicableCrops.length === 0 ||
      s.applicableCrops.includes("All") ||
      s.applicableCrops.some((c) => c.toLowerCase() === crop.toLowerCase())
    ) {
      score += 10;
      matched.push(`Crop (${crop}) is supported under scheme`);
    }

    // Category specific matching
    if (s.category === "equipment" && (profile?.machinery?.length === 0 || req.body.needEquipment)) {
      score += 10;
      matched.push("High priority for farm mechanization upgrade");
    }
    if (s.category === "insurance" && crop) {
      score += 8;
      matched.push(`Crop risk protection for ${crop}`);
    }
    if (s.category === "subsidy" && (irrigationType.includes("Drip") || irrigationType.includes("Sprinkler"))) {
      if (s.title.toLowerCase().includes("drip") || s.title.toLowerCase().includes("irrigation") || s.title.toLowerCase().includes("kusum")) {
        score += 12;
        matched.push("Matches micro-irrigation and solar pump subsidy eligibility");
      }
    }

    const finalMatchPercent = Math.min(Math.max(Math.round(score), 35), 98);

    return {
      _id: s._id,
      title: s.title,
      authority: s.authority || "Ministry of Agriculture, GoI",
      schemeType: s.schemeType || "GOVT",
      category: s.category,
      state: s.state || "All India",
      description: s.description,
      eligibility: s.eligibility,
      benefits: s.benefits,
      howToApply: s.howToApply,
      link: s.link,
      officialSourceUrl: s.officialSourceUrl || s.link,
      requiredDocuments: s.requiredDocuments?.length > 0 ? s.requiredDocuments : ["Aadhaar Card", "Land Pahani (RTC)", "Bank Passbook", "Crop Sowing Certificate"],
      matchPercentage: finalMatchPercent,
      matchedConditions: matched,
      unmetConditions: missingOrUnmet,
      whyRecommended: `Recommended based on your ${landArea}-acre landholding in ${state} cultivating ${crop}.`,
      lastVerifiedDate: s.lastVerifiedDate || "2026-04-15",
    };
  });

  evaluatedSchemes.sort((a, b) => b.matchPercentage - a.matchPercentage);

  res.json({
    success: true,
    farmerCriteria: { state, landArea, crop, farmingMethod, irrigationType },
    matchedSchemes: evaluatedSchemes,
  });
});
