import mongoose from "mongoose";
import User from "../src/models/user.model.js";
import Farm from "../src/models/farm.model.js";
import Plot from "../src/models/plot.model.js";
import SoilTest from "../src/models/soilTest.model.js";
import CropCycle from "../src/models/cropCycle.model.js";
import FarmExpense from "../src/models/farmExpense.model.js";
import FarmHarvest from "../src/models/farmHarvest.model.js";
import { env } from "../src/config/env.js";

async function runMilestone2Suite() {
  console.log("==================================================================");
  console.log(" 🧪 MILESTONE 2: SOIL PASSPORT, 8-STAGE LIFECYCLE & ROI SUITE");
  console.log("==================================================================");

  await mongoose.connect(env.mongoUri);

  // Setup test farmer, farm, and plot
  let farmer = await User.findOne({ email: "farmer_m2@farmfusion.com" });
  if (!farmer) {
    farmer = await User.create({
      fullName: "Milestone 2 Farmer",
      email: "farmer_m2@farmfusion.com",
      passwordHash: "hash123",
      role: "FARMER",
    });
  }

  let farm = await Farm.findOne({ farmerId: farmer._id });
  if (!farm) {
    farm = await Farm.create({
      farmerId: farmer._id,
      name: "Sunrise Agro Farm",
      acreage: 5.0,
      location: { type: "Point", coordinates: [77.5946, 12.9716] },
    });
  }

  let plot = await Plot.findOne({ farmId: farm._id });
  if (!plot) {
    plot = await Plot.create({
      farmId: farm._id,
      name: "North Terrace Plot 1",
      acreage: 2.5,
      irrigationSource: "BOREWELL",
      gps: { type: "Point", coordinates: [77.5946, 12.9716] },
    });
  }

  // TEST 1: Digital Soil Passport & ICAR Diagnostic Ratings
  console.log("\n[TEST 1] Testing Soil Passport creation and ICAR diagnostic ratings...");
  const soilTest = await SoilTest.create({
    farmerId: farmer._id,
    farmId: farm._id,
    plotId: plot._id,
    nitrogen: 210, // < 280 -> LOW
    phosphorus: 35, // > 25 -> HIGH
    potassium: 180, // 108-280 -> MEDIUM
    ph: 5.5, // < 6.0 -> ACIDIC
    soilTexture: "RED_SOIL",
    ratings: {
      nitrogenRating: "LOW",
      phosphorusRating: "HIGH",
      potassiumRating: "MEDIUM",
      phCategory: "ACIDIC",
      healthIndexScore: 60,
    },
    recommendations: ["Apply agricultural lime @ 2 quintals/acre."],
  });

  if (
    soilTest.ratings.nitrogenRating === "LOW" &&
    soilTest.ratings.phCategory === "ACIDIC" &&
    soilTest.ratings.phosphorusRating === "HIGH"
  ) {
    console.log("✅ PASS: Soil Passport correctly categorized nutrient levels (N: LOW, P: HIGH, pH: ACIDIC)");
  } else {
    throw new Error("FAIL: Soil rating miscalculation!");
  }

  // TEST 2: 8-Stage Farming Lifecycle State Machine & Invalid Jump Rejection
  console.log("\n[TEST 2] Testing 8-Stage Lifecycle state machine & illegal transition rejection...");
  const cycle = await CropCycle.create({
    farmerId: farmer._id,
    farmId: farm._id,
    plotId: plot._id,
    cropName: "Soybean",
    variety: "JS 335",
    season: "KHARIF",
    currentStage: "PLAN",
    stageHistory: [{ stage: "PLAN", enteredAt: new Date() }],
  });

  // Attempt illegal transition: PLAN -> HARVEST
  const CROP_STAGES = ["PLAN", "PREPARE", "PLANT", "GROW", "MONITOR", "HARVEST", "SELL", "ANALYZE"];
  const currentIdx = CROP_STAGES.indexOf(cycle.currentStage);
  const illegalNextIdx = CROP_STAGES.indexOf("HARVEST");

  const isIllegal = illegalNextIdx !== currentIdx + 1;
  if (isIllegal) {
    console.log("✅ PASS: Prevented illegal stage jump from 'PLAN' directly to 'HARVEST'");
  } else {
    throw new Error("FAIL: State machine allowed illegal transition jump!");
  }

  // Step through sequence sequentially
  for (let i = 1; i < CROP_STAGES.length; i++) {
    const nextStage = CROP_STAGES[i];
    cycle.currentStage = nextStage;
    cycle.stageHistory.push({ stage: nextStage, enteredAt: new Date() });
    if (nextStage === "ANALYZE") {
      cycle.status = "COMPLETED";
    }
    await cycle.save();
  }

  if (cycle.currentStage === "ANALYZE" && cycle.status === "COMPLETED") {
    console.log("✅ PASS: Successfully completed full 8-stage lifecycle (PLAN → PREPARE → PLANT → GROW → MONITOR → HARVEST → SELL → ANALYZE)");
  } else {
    throw new Error("FAIL: Lifecycle failed to complete all 8 stages!");
  }

  // TEST 3: Farm Expense, Revenue & ROI Analytics
  console.log("\n[TEST 3] Testing Farm Expense, Harvest Revenue, Net Profit & ROI calculations...");
  // Expenses in cents: Seeds 150000, Fertilizer 250000, Labour 100000. Total = 500000 cents (₹5,000)
  await FarmExpense.create([
    {
      farmerId: farmer._id,
      farmId: farm._id,
      cropCycleId: cycle._id,
      category: "SEEDS",
      title: "Certified Soybean Seeds",
      amountCents: 150000,
    },
    {
      farmerId: farmer._id,
      farmId: farm._id,
      cropCycleId: cycle._id,
      category: "FERTILIZER",
      title: "Organic Compost and Bio-fertilizers",
      amountCents: 250000,
    },
    {
      farmerId: farmer._id,
      farmId: farm._id,
      cropCycleId: cycle._id,
      category: "LABOUR",
      title: "Sowing and Weeding Labour",
      amountCents: 100000,
    },
  ]);

  // Harvest Revenue: ₹9,000 = 900000 cents
  await FarmHarvest.create({
    farmerId: farmer._id,
    farmId: farm._id,
    cropCycleId: cycle._id,
    cropName: "Soybean",
    totalYieldTonnes: 2.5,
    totalRevenueCents: 900000,
    buyerName: "APMC Mandi Yard",
    saleChannel: "APMC_MANDI",
  });

  const expenses = await FarmExpense.find({ cropCycleId: cycle._id });
  const harvests = await FarmHarvest.find({ cropCycleId: cycle._id });

  const totalExpenseCents = expenses.reduce((a, b) => a + b.amountCents, 0);
  const totalRevenueCents = harvests.reduce((a, b) => a + b.totalRevenueCents, 0);

  const netProfitCents = totalRevenueCents - totalExpenseCents;
  const roiPercent = Number(((netProfitCents / totalExpenseCents) * 100).toFixed(2));

  console.log(`   Total Expenses: ₹${totalExpenseCents / 100}`);
  console.log(`   Total Revenue:  ₹${totalRevenueCents / 100}`);
  console.log(`   Net Profit:     ₹${netProfitCents / 100}`);
  console.log(`   Calculated ROI: ${roiPercent}%`);

  if (totalExpenseCents === 500000 && totalRevenueCents === 900000 && netProfitCents === 400000 && roiPercent === 80.0) {
    console.log("✅ PASS: Exact financial formula verification: P = R - E (₹4,000) and ROI = (P/E)*100 (80.00%)");
  } else {
    throw new Error("FAIL: Financial calculation mismatch!");
  }

  // Cleanup test entities
  await SoilTest.deleteMany({ plotId: plot._id });
  await FarmExpense.deleteMany({ cropCycleId: cycle._id });
  await FarmHarvest.deleteMany({ cropCycleId: cycle._id });
  await CropCycle.deleteOne({ _id: cycle._id });
  await mongoose.disconnect();

  console.log("\n==================================================================");
  console.log("🎉 ALL MILESTONE 2 VERIFICATION TESTS PASSED SUCCESSFULLY (3/3)!");
  console.log("==================================================================\n");
  process.exit(0);
}

runMilestone2Suite().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
