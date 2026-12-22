import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { env } from "../src/config/env.js";

import User from "../src/models/user.model.js";
import Farm from "../src/models/farm.model.js";
import Plot from "../src/models/plot.model.js";
import SoilTest from "../src/models/soilTest.model.js";
import CropCycle from "../src/models/cropCycle.model.js";
import FarmExpense from "../src/models/farmExpense.model.js";
import FarmHarvest from "../src/models/farmHarvest.model.js";
import Animal from "../src/models/animal.model.js";
import AnimalHealthRecord from "../src/models/animalHealthRecord.model.js";
import Product from "../src/models/product.model.js";
import Equipment from "../src/models/equipment.model.js";
import Course from "../src/models/course.model.js";
import Quiz from "../src/models/quiz.model.js";
import CaseStudy from "../src/models/caseStudy.model.js";
import ForumPost from "../src/models/forumPost.model.js";
import Notification from "../src/models/notification.model.js";

async function seed() {
  console.log("🌱 Starting Farm Fusion Demo Ecosystem Seeder...");
  await mongoose.connect(env.mongoUri);

  const passwordHash = await bcrypt.hash("FarmFusion@2026", 10);

  // 1. Users & Roles
  console.log(" -> Seeding users across all tiers...");
  const users = [
    { fullName: "Builder Superadmin", email: "admin@farmfusion.com", role: "BUILDER_ADMIN", password: passwordHash },
    { fullName: "Ramesh Patel", email: "farmer@farmfusion.com", role: "FARMER", password: passwordHash },
    { fullName: "Dr. K. Swaminathan (Agronomist)", email: "expert@farmfusion.com", role: "EXPERT", password: passwordHash },
    { fullName: "Arjun Verma", email: "student@farmfusion.com", role: "STUDENT", password: passwordHash },
    { fullName: "Prof. Ananya Sen", email: "professor@farmfusion.com", role: "PROFESSOR", password: passwordHash },
  ];

  const userMap = {};
  for (const u of users) {
    let doc = await User.findOne({ email: u.email });
    if (!doc) {
      doc = await User.create({
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        passwordHash: u.password,
        isActive: true,
      });
    } else {
      // Ensure password hash matches
      doc.passwordHash = u.password;
      await doc.save();
    }
    if (!userMap[u.role]) {
      userMap[u.role] = doc;
    }
  }

  const farmer = userMap["FARMER"];
  const expert = userMap["EXPERT"];
  const professor = userMap["PROFESSOR"];
  const student = userMap["STUDENT"];
  const admin = userMap["BUILDER_ADMIN"];

  // 2. Farm & Plots
  console.log(" -> Seeding demo farm & plots...");
  let farm = await Farm.findOne({ farmerId: farmer._id, name: "Green Valley Agro Farm" });
  if (!farm) {
    farm = await Farm.create({
      name: "Green Valley Agro Farm",
      farmerId: farmer._id,
      acreage: 18.5,
      location: { type: "Point", coordinates: [77.5946, 12.9716] }, // Bangalore / Mandya Agri corridor
    });
  }

  let plotPaddy = await Plot.findOne({ farmId: farm._id, name: "North Plot - Paddy Field" });
  if (!plotPaddy) {
    plotPaddy = await Plot.create({
      farmId: farm._id,
      name: "North Plot - Paddy Field",
      acreage: 8.5,
      soilType: "Clay Loam",
      currentCrop: "Paddy (Oryza sativa)",
      gps: { type: "Point", coordinates: [77.595, 12.972] },
    });
  }

  let plotCotton = await Plot.findOne({ farmId: farm._id, name: "South Plot - Cotton" });
  if (!plotCotton) {
    plotCotton = await Plot.create({
      farmId: farm._id,
      name: "South Plot - Cotton",
      acreage: 6.0,
      soilType: "Black Cotton Soil",
      currentCrop: "Bt Cotton",
      gps: { type: "Point", coordinates: [77.594, 12.971] },
    });
  }

  // 3. Digital Soil Passport
  console.log(" -> Seeding calibrated ICAR soil passport...");
  await SoilTest.deleteMany({ farmId: farm._id });
  await SoilTest.create({
    farmerId: farmer._id,
    farmId: farm._id,
    plotId: plotPaddy._id,
    sampleDate: new Date("2026-09-15"),
    labName: "ICAR Mandya Regional Soil Testing Lab",
    nitrogen: 240, // Low (<280)
    phosphorus: 32, // Medium (23-56)
    potassium: 190, // Medium (145-337)
    ph: 6.8, // Optimal neutral (6.5 - 7.5)
    organicCarbonPct: 0.65,
    healthScore: 78,
    nitrogenRating: "LOW",
    phosphorusRating: "MEDIUM",
    potassiumRating: "MEDIUM",
    phRating: "OPTIMAL",
    remediationAdvice: [
      {
        nutrient: "NITROGEN",
        severity: "WARNING",
        action: "Apply split doses of Neem-coated Urea (50 kg/acre) or fermented Jeevamrit during vegetative stage.",
      },
    ],
  });

  // 4. 8-Stage Crop Lifecycle
  console.log(" -> Seeding 8-stage crop lifecycle...");
  await CropCycle.deleteMany({ farmId: farm._id });
  const cycle = await CropCycle.create({
    farmerId: farmer._id,
    farmId: farm._id,
    plotId: plotPaddy._id,
    cropName: "Paddy (Basmati PB-1121)",
    variety: "ICAR Certified PB-1121",
    season: "KHARIF",
    startDate: new Date("2026-06-15"),
    targetHarvestDate: new Date("2026-11-20"),
    currentStage: "MONITOR",
    history: [
      { stage: "PLAN", transitionedAt: new Date("2026-06-15"), notes: "Field selected and seed sourcing finalized." },
      { stage: "PREPARE", transitionedAt: new Date("2026-06-25"), notes: "Deep summer plowing and green manuring with Sesbania." },
      { stage: "PLANT", transitionedAt: new Date("2026-07-10"), notes: "Transplanted 25-day old seedlings with 20x15cm spacing." },
      { stage: "GROW", transitionedAt: new Date("2026-08-05"), notes: "Active tillering. Split dose of nitrogen applied." },
      { stage: "MONITOR", transitionedAt: new Date("2026-09-10"), notes: "Panicle initiation stage. Monitored for stem borer." },
    ],
  });

  // 5. Farm Financial Accounting
  console.log(" -> Seeding financial ledger & ROI analytics...");
  await FarmExpense.deleteMany({ farmId: farm._id });
  await FarmExpense.create([
    { farmerId: farmer._id, farmId: farm._id, cropCycleId: cycle._id, category: "SEEDS", title: "Certified Basmati Seed 30kg", amountCents: 4500 },
    { farmerId: farmer._id, farmId: farm._id, cropCycleId: cycle._id, category: "FERTILIZER", title: "Neem Coated Urea & SSP", amountCents: 8500 },
    { farmerId: farmer._id, farmId: farm._id, cropCycleId: cycle._id, category: "LABOUR", title: "Transplanting & weeding labour", amountCents: 16000 },
    { farmerId: farmer._id, farmId: farm._id, cropCycleId: cycle._id, category: "VETERINARY", title: "FMD Vaccine & Deworming", amountCents: 2500 },
  ]);

  await FarmHarvest.deleteMany({ farmId: farm._id });
  await FarmHarvest.create({
    farmerId: farmer._id,
    farmId: farm._id,
    cropCycleId: cycle._id,
    cropName: cycle.cropName,
    harvestDate: new Date("2026-11-01"),
    totalYieldTonnes: 4.2,
    soldYieldTonnes: 3.8,
    storedYieldTonnes: 0.4,
    pricePerTonneCents: 48000, // $480/tonne
    totalRevenueCents: 182400, // $1,824.00
    buyerName: "Karnataka State Agricultural Marketing Board",
    saleChannel: "APMC_MANDI",
  });

  // 6. Livestock & Veterinary Alerts
  console.log(" -> Seeding livestock herd & health schedules...");
  try {
    await Animal.collection.dropIndex("farmId_1_tagId_1");
  } catch (e) {
    // Ignore if index doesn't exist
  }
  await Animal.deleteMany({ farmerId: farmer._id });
  const cow = await Animal.create({
    farmerId: farmer._id,
    farmId: farm._id,
    tagNumber: "FF-COW-101",
    name: "Kamadhenu",
    species: "CATTLE",
    breed: "Gir Indigenous",
    gender: "FEMALE",
    lactationStage: "MID",
    healthStatus: "HEALTHY",
    dailyMilkYieldLiters: 14.5,
    weightKg: 410,
  });

  const buffalo = await Animal.create({
    farmerId: farmer._id,
    farmId: farm._id,
    tagNumber: "FF-BUF-201",
    name: "Lakshmi",
    species: "BUFFALO",
    breed: "Murrah",
    gender: "FEMALE",
    lactationStage: "EARLY",
    healthStatus: "HEALTHY",
    dailyMilkYieldLiters: 16.0,
    weightKg: 520,
  });

  await AnimalHealthRecord.deleteMany({ farmerId: farmer._id });
  const nextDueDate = new Date();
  nextDueDate.setDate(nextDueDate.getDate() + 12);

  await AnimalHealthRecord.create({
    animalId: cow._id,
    farmerId: farmer._id,
    farmId: farm._id,
    recordType: "VACCINATION",
    title: "Foot & Mouth Disease (FMD) Booster",
    administeredBy: "Dr. K. R. Hegde, BVSc",
    medicineName: "Raksha-Ovac",
    nextDueDate,
    costCents: 1500,
  });

  // 7. Agricultural Marketplace Catalog
  console.log(" -> Seeding marketplace products...");
  await Product.deleteMany({});
  await Product.create([
    {
      name: "ICAR Certified Basmati Rice Seeds PB-1121",
      description: "98% germination rate certified disease-free aromatic paddy seeds.",
      priceCents: 2400, // $24.00
      stock: 150,
      unit: "25kg Bag",
      categories: ["SEEDS"],
      sellerId: admin._id,
      isActive: true,
    },
    {
      name: "Bio-Enriched Vermicompost (Organic N-P-K)",
      description: "High humic acid microbial organic compost enriched with beneficial Trichoderma.",
      priceCents: 1250, // $12.50
      stock: 300,
      unit: "50kg Bag",
      categories: ["FERTILIZER"],
      sellerId: admin._id,
      isActive: true,
    },
    {
      name: "Pure Cold-Pressed Neem Oil (10,000 PPM Azadirachtin)",
      description: "Broad-spectrum biological insecticide effective against aphids, thrips, and bollworms.",
      priceCents: 1800, // $18.00
      stock: 80,
      unit: "1 Liter Bottle",
      categories: ["PESTICIDES"],
      sellerId: admin._id,
      isActive: true,
    },
    {
      name: "Wireless IoT Soil N-P-K & Moisture Probe",
      description: "Solar-powered 4G telemetry probe sending real-time nitrogen, phosphorus, and moisture to Farm Fusion.",
      priceCents: 8900, // $89.00
      stock: 25,
      unit: "Sensor Unit",
      categories: ["TOOLS"],
      sellerId: admin._id,
      isActive: true,
    },
  ]);

  // 8. Machinery Equipment for Rent
  console.log(" -> Seeding machinery equipment inventory...");
  await Equipment.deleteMany({});
  await Equipment.create([
    {
      name: "Mahindra 575 DI 45 HP Tractor with Rotavator",
      category: "TRACTOR",
      description: "Fuel efficient 45 HP multi-speed tractor equipped with 42-blade rotavator for seedbed preparation.",
      dailyRateCents: 180000, // ₹1,800/day
      ownerId: admin._id,
      location: { village: "Maddur", district: "Mandya", state: "Karnataka" },
      images: ["/images/equipment/tractor.jpg"],
      isAvailable: true,
      isActive: true,
    },
    {
      name: "DJI Agras T40 Agricultural Drone Sprayer",
      category: "DRONE",
      description: "40-liter active spraying drone capable of covering 40 acres per hour with centimetre RTK precision.",
      dailyRateCents: 250000, // ₹2,500/day
      ownerId: admin._id,
      location: { village: "Srirangapatna", district: "Mandya", state: "Karnataka" },
      images: ["/images/equipment/drone-sprayer.jpg"],
      isAvailable: true,
      isActive: true,
    },
    {
      name: "Kubota Multi-Crop Combine Harvester",
      category: "HARVESTER",
      description: "High speed rubber-crawler combine harvester for wet and marshy paddy fields with zero grain damage.",
      dailyRateCents: 450000, // ₹4,500/day
      ownerId: admin._id,
      location: { village: "Pandavapura", district: "Mandya", state: "Karnataka" },
      images: ["/images/equipment/harvester.jpg"],
      isAvailable: true,
      isActive: true,
    },
  ]);

  // 9. University Courses & Quizzes
  console.log(" -> Seeding university courses & authoritative quizzes...");
  await Course.deleteMany({});
  const course = await Course.create({
    title: "Precision Agronomy & Smart Nutrient Management",
    code: "AGRI-301",
    description: "Advanced principles of soil fertility, N-P-K balancing, and ICAR soil passport analysis.",
    category: "SOIL_SCIENCE",
    difficulty: "INTERMEDIATE",
    professorId: professor._id,
    modules: [
      {
        moduleNumber: 1,
        title: "Soil Chemistry Fundamentals",
        content: "Detailed notes on pH buffer capacity, cation exchange, and electrical conductivity.",
      },
      {
        moduleNumber: 2,
        title: "Balanced Macro and Micronutrients",
        content: "Nitrogen loss pathways, phosphorus fixation, and zinc deficiency symptoms.",
      },
    ],
    enrolledStudents: [student._id],
  });

  await Quiz.deleteMany({});
  await Quiz.create({
    courseId: course._id,
    title: "Mid-Term Assessment: Soil Health Index",
    passingScorePercentage: 70,
    durationMinutes: 15,
    createdBy: professor._id,
    questions: [
      {
        questionText: "What is the optimal soil pH range for most arable agricultural crops?",
        options: ["3.0 to 4.5", "6.0 to 7.5", "8.5 to 10.0", "11.0 to 12.5"],
        correctOptionIndex: 1,
        marks: 2,
        explanation: "Most macronutrients (N, P, K) achieve peak bioavailability between pH 6.0 and 7.5.",
      },
      {
        questionText: "Which nutrient deficiency typically causes interveinal chlorosis in young leaves?",
        options: ["Iron (Fe)", "Nitrogen (N)", "Potassium (K)", "Phosphorus (P)"],
        correctOptionIndex: 0,
        marks: 2,
        explanation: "Iron is immobile in plants, so symptoms appear in the youngest leaves first as interveinal chlorosis.",
      },
    ],
  });

  // 10. Tripartite Case Studies
  console.log(" -> Seeding tripartite case study...");
  await CaseStudy.deleteMany({});
  await CaseStudy.create({
    title: "Severe Leaf Chlorosis and Stunting in Paddy Field",
    farmerId: farmer._id,
    cropOrAnimal: "Rice (Oryza sativa)",
    description: "Lower leaves turning rusty bronze with stunted tillering after 3 weeks of transplanting.",
    location: { state: "Karnataka", district: "Mandya" },
    status: "PUBLISHED_TO_KB",
    studentAnalysis: {
      studentId: student._id,
      symptomSummary: "Rusty bronze discoloration on older leaves, poor root elongation, stunted tillers.",
      identifiedCondition: "Zinc Deficiency (Khaira Disease of Rice)",
      recommendedAction: "Foliar spray of 0.5% Zinc Sulphate (ZnSO4) heptahydrate neutralised with 0.25% slaked lime.",
      citations: ["ICAR Rice Production Manual 2024", "IRRI Rice Knowledge Bank: Zinc Deficiency"],
      submittedAt: new Date("2026-09-18"),
    },
    professorReview: {
      professorId: professor._id,
      feedback: "Accurate differential diagnosis. Treatment dosage aligns with ICAR recommendation. Approved for publication.",
      gradeScore: 95,
      verifiedAt: new Date("2026-09-20"),
    },
    isKnowledgeBasePublished: true,
  });

  // 11. Community Forum Threads
  console.log(" -> Seeding community forum discussions...");
  await ForumPost.deleteMany({});
  await ForumPost.create({
    authorId: farmer._id,
    title: "Pink Bollworm Infestation in Bt Cotton Squares",
    content: "Noticing rosette flowers and premature dropping of cotton squares in 60-day-old crop. What IPM spray is recommended?",
    cropTag: "Cotton",
    category: "PEST_CONTROL",
    answers: [
      {
        authorId: expert._id,
        authorRole: "EXPERT",
        content: "Install pheromone traps @ 5/ha for monitoring. If moth catch exceeds 8/trap/day, apply Profenofos 50 EC @ 2ml/L.",
        isExpertVerified: true,
        verifiedBy: expert._id,
        upvotes: [farmer._id],
        createdAt: new Date(),
      },
    ],
  });

  // 12. In-App Notifications
  console.log(" -> Seeding initial notifications...");
  await Notification.deleteMany({ userId: farmer._id });
  await Notification.create([
    {
      userId: farmer._id,
      type: "VACCINATION_DUE",
      title: "Vaccination Reminder: FMD Booster Due",
      message: "Booster vaccination for Gir Cow #FF-COW-101 is scheduled in 12 days.",
      linkUrl: "/livestock",
      isRead: false,
    },
    {
      userId: farmer._id,
      type: "DIAGNOSIS_READY",
      title: "Soil Passport Generated",
      message: "ICAR soil rating for North Plot - Paddy Field is now available (Health Score: 78/100).",
      linkUrl: "/dashboard",
      isRead: true,
    },
  ]);

  console.log("\n==================================================================");
  console.log(" 🎉 DETERMINISTIC DEMO ECOSYSTEM SEEDED SUCCESSFULLY!");
  console.log("==================================================================");
  console.log("Login Credentials (Password for all: 'FarmFusion@2026'):");
  console.log("  • Superadmin: admin@farmfusion.com");
  console.log("  • Farmer:     farmer@farmfusion.com");
  console.log("  • Expert:     expert@farmfusion.com");
  console.log("  • Student:    student@farmfusion.com");
  console.log("  • Professor:  professor@farmfusion.com");
  console.log("==================================================================\n");

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error("❌ Seeding failure:", err);
  process.exit(1);
});
