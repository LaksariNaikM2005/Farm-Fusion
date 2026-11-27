import Animal from "../models/animal.model.js";
import AnimalHealthRecord from "../models/animalHealthRecord.model.js";
import Farm from "../models/farm.model.js";
import FarmExpense from "../models/farmExpense.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const createAnimal = asyncHandler(async (req, res) => {
  const {
    farmId,
    tagNumber,
    name,
    species,
    breed,
    gender,
    dateOfBirth,
    weightKg,
    lactationStage,
    healthStatus,
    dailyMilkYieldLiters,
    notes,
  } = req.body;

  if (!farmId || !tagNumber || !species || !gender) {
    const err = new Error("farmId, tagNumber, species, and gender are required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  // Verify farm ownership
  const farm = await Farm.findById(farmId);
  if (!farm) {
    const err = new Error("Farm not found");
    err.statusCode = 404;
    err.code = "FARM_NOT_FOUND";
    throw err;
  }

  if (farm.farmerId.toString() !== req.user._id.toString() && req.user.role !== "BUILDER_ADMIN") {
    const err = new Error("Unauthorized: Farm does not belong to user");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const existing = await Animal.findOne({ farmerId: req.user._id, tagNumber });
  if (existing) {
    const err = new Error(`Animal with tag number '${tagNumber}' already registered in your farm`);
    err.statusCode = 409;
    err.code = "DUPLICATE_ANIMAL_TAG";
    throw err;
  }

  const animal = await Animal.create({
    farmerId: req.user._id,
    farmId,
    tagNumber,
    name,
    species,
    breed,
    gender,
    dateOfBirth,
    weightKg,
    lactationStage: lactationStage || "NOT_APPLICABLE",
    healthStatus: healthStatus || "HEALTHY",
    dailyMilkYieldLiters: dailyMilkYieldLiters || 0,
    notes,
  });

  res.status(201).json({
    success: true,
    data: animal,
  });
});

export const listAnimals = asyncHandler(async (req, res) => {
  const { farmId, species, healthStatus, lactationStage } = req.query;
  const filter = {};

  if (req.user.role === "FARMER") {
    filter.farmerId = req.user._id;
  } else if (req.query.farmerId && ["BUILDER_ADMIN", "EXPERT", "SCIENTIST"].includes(req.user.role)) {
    filter.farmerId = req.query.farmerId;
  }

  if (farmId) filter.farmId = farmId;
  if (species) filter.species = species;
  if (healthStatus) filter.healthStatus = healthStatus;
  if (lactationStage) filter.lactationStage = lactationStage;

  const animals = await Animal.find(filter)
    .populate("farmId", "name location")
    .sort({ createdAt: -1 })
    .lean();

  const formattedAnimals = animals.map((a) => ({
    ...a,
    status: a.healthStatus || "HEALTHY",
    animalType: a.species,
    dailyYieldLiters: a.dailyMilkYieldLiters ?? 0,
    lactationStatus: a.lactationStage || "NOT_APPLICABLE",
    ageMonths: a.ageMonths || 36,
  }));

  res.status(200).json({
    success: true,
    animals: formattedAnimals,
    data: {
      count: formattedAnimals.length,
      animals: formattedAnimals,
    },
  });
});

export const getAnimalById = asyncHandler(async (req, res) => {
  const { animalId } = req.params;
  const animal = await Animal.findById(animalId).populate("farmId", "name location");

  if (!animal) {
    const err = new Error("Animal not found");
    err.statusCode = 404;
    err.code = "ANIMAL_NOT_FOUND";
    throw err;
  }

  if (
    animal.farmerId.toString() !== req.user._id.toString() &&
    !["BUILDER_ADMIN", "EXPERT", "SCIENTIST"].includes(req.user.role)
  ) {
    const err = new Error("Unauthorized to access animal record");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const healthRecords = await AnimalHealthRecord.find({ animalId })
    .sort({ treatmentDate: -1 })
    .limit(50);

  res.status(200).json({
    success: true,
    data: {
      animal,
      healthRecords,
    },
  });
});

export const updateAnimal = asyncHandler(async (req, res) => {
  const { animalId } = req.params;
  const animal = await Animal.findById(animalId);

  if (!animal) {
    const err = new Error("Animal not found");
    err.statusCode = 404;
    err.code = "ANIMAL_NOT_FOUND";
    throw err;
  }

  if (animal.farmerId.toString() !== req.user._id.toString() && req.user.role !== "BUILDER_ADMIN") {
    const err = new Error("Unauthorized to update animal");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const allowedFields = [
    "name",
    "weightKg",
    "lactationStage",
    "healthStatus",
    "dailyMilkYieldLiters",
    "notes",
    "isActive",
  ];

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      animal[field] = req.body[field];
    }
  }

  await animal.save();

  res.status(200).json({
    success: true,
    data: animal,
  });
});

export const addHealthRecord = asyncHandler(async (req, res) => {
  const { animalId } = req.params;
  const {
    recordType,
    title,
    treatmentDate,
    administeredBy,
    medicineName,
    dosage,
    nextDueDate,
    costCents,
    notes,
    updateAnimalHealthStatus,
  } = req.body;

  if (!recordType || !title) {
    const err = new Error("recordType and title are required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const animal = await Animal.findById(animalId);
  if (!animal) {
    const err = new Error("Animal not found");
    err.statusCode = 404;
    err.code = "ANIMAL_NOT_FOUND";
    throw err;
  }

  if (
    animal.farmerId.toString() !== req.user._id.toString() &&
    !["BUILDER_ADMIN", "EXPERT", "SCIENTIST"].includes(req.user.role)
  ) {
    const err = new Error("Unauthorized to add health record for this animal");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const record = await AnimalHealthRecord.create({
    animalId,
    farmerId: animal.farmerId,
    farmId: animal.farmId,
    recordType,
    title,
    treatmentDate: treatmentDate || new Date(),
    administeredBy: administeredBy || (req.user.role === "EXPERT" ? req.user.fullName : "Veterinary Officer"),
    medicineName,
    dosage,
    nextDueDate,
    costCents: costCents || 0,
    notes,
    status: "COMPLETED",
  });

  // Optionally update animal's health status if requested
  if (updateAnimalHealthStatus) {
    animal.healthStatus = updateAnimalHealthStatus;
    await animal.save();
  }

  // Automatically log veterinary expense in farm finance if cost is recorded
  if (costCents && costCents > 0) {
    await FarmExpense.create({
      farmerId: animal.farmerId,
      farmId: animal.farmId,
      category: "VETERINARY",
      title: `Vet Care: ${title} (${animal.species} #${animal.tagNumber})`,
      amountCents: costCents,
      expenseDate: treatmentDate || new Date(),
      vendorName: administeredBy || "Veterinarian",
      notes: `Auto-linked from animal health record for Tag #${animal.tagNumber}`,
    });
  }

  res.status(201).json({
    success: true,
    data: record,
  });
});

export const getHealthSchedule = asyncHandler(async (req, res) => {
  const filter = {
    farmerId: req.user._id,
    nextDueDate: { $exists: true, $ne: null },
  };

  const records = await AnimalHealthRecord.find(filter)
    .populate("animalId", "tagNumber species name breed healthStatus")
    .populate("farmId", "name")
    .sort({ nextDueDate: 1 });

  const now = new Date();
  const schedule = records.map((r) => {
    const isOverdue = new Date(r.nextDueDate) < now;
    return {
      _id: r._id,
      title: r.title,
      recordType: r.recordType,
      medicineName: r.medicineName,
      nextDueDate: r.nextDueDate,
      isOverdue,
      animal: r.animalId,
      farmName: r.farmId?.name,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      count: schedule.length,
      schedule,
    },
  });
});

export const getLivestockSummary = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;

  const animals = await Animal.find({ farmerId, isActive: true });

  const speciesBreakdown = {};
  let totalDailyMilkYield = 0;
  let sickCount = 0;

  for (const a of animals) {
    speciesBreakdown[a.species] = (speciesBreakdown[a.species] || 0) + 1;
    if (a.dailyMilkYieldLiters) totalDailyMilkYield += a.dailyMilkYieldLiters;
    if (["SICK", "UNDER_TREATMENT", "QUARANTINED"].includes(a.healthStatus)) {
      sickCount++;
    }
  }

  const upcomingReminders = await AnimalHealthRecord.countDocuments({
    farmerId,
    nextDueDate: { $gte: new Date(), $lte: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000) },
  });

  const overdueVaccinations = await AnimalHealthRecord.countDocuments({
    farmerId,
    nextDueDate: { $lt: new Date() },
  });

  res.status(200).json({
    success: true,
    data: {
      totalAnimals: animals.length,
      speciesBreakdown,
      totalDailyMilkYieldLiters: Math.round(totalDailyMilkYield * 10) / 10,
      sickOrQuarantined: sickCount,
      upcomingRemindersNext14Days: upcomingReminders,
      overdueVaccinations,
    },
  });
});

/**
 * List all animal health records for the farmer
 * GET /api/v1/veterinary/records
 */
export const listAllHealthRecords = asyncHandler(async (req, res) => {
  const farmerId = req.user._id;
  const rawRecords = await AnimalHealthRecord.find({ farmerId })
    .populate("animalId", "tagNumber species name breed healthStatus")
    .sort({ treatmentDate: -1 })
    .lean();

  const records = rawRecords.map((r) => ({
    ...r,
    animal: r.animalId,
    veterinarianName: r.administeredBy || "Registered Veterinary Officer",
    medicines: r.medicineName ? [r.medicineName] : [],
  }));

  res.json({
    success: true,
    records,
    count: records.length,
  });
});

/**
 * AI Animal Symptom Safety Triage
 * POST /api/v1/veterinary/ai-symptom-check
 */
export const aiSymptomCheck = asyncHandler(async (req, res) => {
  const { animalType = "Cattle (Cow)", symptoms = "" } = req.body;

  const s = symptoms.toLowerCase();
  let urgency = "MODERATE";
  let possibleConditions = ["General Digestive Disruption / Indigestion"];
  let provisionalFirstAidAdvisory = "Monitor water and feed intake closely for 12 hours. Provide clean electrolytes.";

  if (s.includes("udder") || s.includes("milk") || s.includes("clot") || s.includes("swollen")) {
    urgency = "HIGH";
    possibleConditions = ["Bovine Mastitis (Clinical / Acute)", "Udder Oedema"];
    provisionalFirstAidAdvisory =
      "Isolate the affected cow immediately to prevent contagion. Thoroughly strip/milk out the affected quarter into a disinfectant container (do not pool milk). Apply cold compresses if acutely hot and swollen. Contact your local veterinary officer immediately for antibiotic intramammary infusion testing.";
  } else if (s.includes("blister") || s.includes("saliva") || s.includes("limp") || s.includes("hoof") || s.includes("mouth")) {
    urgency = "HIGH (CRITICAL)";
    possibleConditions = ["Foot and Mouth Disease (FMD) Suspicion", "Foot Rot (Infectious Pododermatitis)"];
    provisionalFirstAidAdvisory =
      "Strict biosecurity quarantine. Wash oral and hoof lesions with 1% potassium permanganate or mild boric acid solution. Restrict animal movement and notify the animal husbandry department immediately.";
  } else if (s.includes("fever") || s.includes("tick") || s.includes("red urine") || s.includes("pale")) {
    urgency = "HIGH";
    possibleConditions = ["Babesiosis / Tick Fever", "Theileriosis"];
    provisionalFirstAidAdvisory =
      "Keep animal in shaded, well-ventilated enclosure. Do not stress the animal. Veterinary diagnosis required for antiprotozoal injections (Buparvaquone/Diminazene).";
  }

  res.json({
    success: true,
    provisionalAnalysis: {
      animalType,
      urgency,
      possibleConditions,
      provisionalFirstAidAdvisory,
      disclaimer: "This advisory is an AI clinical screening aid aligned with ICAR-IVRI standard treatment protocols. It does not replace on-site physical examination by a registered veterinary practitioner.",
    },
  });
});
