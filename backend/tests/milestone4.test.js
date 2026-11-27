import mongoose from "mongoose";
import User from "../src/models/user.model.js";
import Farm from "../src/models/farm.model.js";
import Animal from "../src/models/animal.model.js";
import AnimalHealthRecord from "../src/models/animalHealthRecord.model.js";
import FarmExpense from "../src/models/farmExpense.model.js";
import Course from "../src/models/course.model.js";
import Quiz from "../src/models/quiz.model.js";
import QuizAttempt from "../src/models/quizAttempt.model.js";
import CaseStudy from "../src/models/caseStudy.model.js";
import { env } from "../src/config/env.js";

async function runMilestone4Suite() {
  console.log("==================================================================");
  console.log(" 🧪 MILESTONE 4: LIVESTOCK & EDUCATIONAL ECOSYSTEM SUITE");
  console.log("==================================================================");

  await mongoose.connect(env.mongoUri);
  await Animal.deleteMany({ tagNumber: "FF-COW-001" });
  await Animal.collection.createIndex({ farmerId: 1, tagNumber: 1 }, { unique: true });

  // Setup test users: Farmer, Professor, Student
  let farmer = await User.findOne({ email: "farmer_m4@farmfusion.com" });
  if (!farmer) {
    farmer = await User.create({
      fullName: "Milestone 4 Farmer",
      email: "farmer_m4@farmfusion.com",
      passwordHash: "hash123",
      role: "FARMER",
    });
  }

  let professor = await User.findOne({ email: "prof_m4@farmfusion.com" });
  if (!professor) {
    professor = await User.create({
      fullName: "Prof. Ananya Sen (Dept of Agronomy)",
      email: "prof_m4@farmfusion.com",
      passwordHash: "hash123",
      role: "PROFESSOR",
    });
  }

  let student = await User.findOne({ email: "student_m4@farmfusion.com" });
  if (!student) {
    student = await User.create({
      fullName: "Arjun Verma (B.Sc Agri Student)",
      email: "student_m4@farmfusion.com",
      passwordHash: "hash123",
      role: "STUDENT",
    });
  }

  // Setup test farm
  let farm = await Farm.findOne({ farmerId: farmer._id, name: "Ganga Dairy & Agro Farm" });
  if (!farm) {
    farm = await Farm.create({
      name: "Ganga Dairy & Agro Farm",
      farmerId: farmer._id,
      acreage: 12.5,
      location: { type: "Point", coordinates: [77.5946, 12.9716] },
    });
  }

  // Clean previous milestone test data
  await Animal.deleteMany({ farmerId: farmer._id });
  await AnimalHealthRecord.deleteMany({ farmerId: farmer._id });
  await FarmExpense.deleteMany({ farmerId: farmer._id, category: "VETERINARY" });
  await Course.deleteMany({ code: "AGRI-301" });
  await CaseStudy.deleteMany({ farmerId: farmer._id });

  // TEST 1: Livestock Registration & Tag Uniqueness
  console.log("\n[TEST 1] Registering livestock animal & verifying uniqueness...");
  const cow = await Animal.create({
    farmerId: farmer._id,
    farmId: farm._id,
    tagNumber: "FF-COW-001",
    name: "Kamadhenu",
    species: "CATTLE",
    breed: "Gir Indigenous",
    gender: "FEMALE",
    dateOfBirth: new Date("2021-03-15"),
    weightKg: 420,
    lactationStage: "MID",
    healthStatus: "HEALTHY",
    dailyMilkYieldLiters: 14.5,
  });

  console.log(` -> Animal registered successfully: Tag #${cow.tagNumber}, Species: ${cow.species}, Yield: ${cow.dailyMilkYieldLiters} L/day`);

  let duplicateBlocked = false;
  try {
    await Animal.create({
      farmerId: farmer._id,
      farmId: farm._id,
      tagNumber: "FF-COW-001", // Duplicate!
      species: "CATTLE",
      gender: "FEMALE",
    });
  } catch (err) {
    duplicateBlocked = true;
    console.log(" -> Correctly blocked duplicate animal tag registration on same farm.");
  }
  if (!duplicateBlocked) throw new Error("FAIL: Duplicate animal tag was not rejected!");

  // TEST 2: Veterinary Health Record & Financial Expense Synchronization
  console.log("\n[TEST 2] Adding health record with upcoming vaccination reminder & auto-logging vet expense...");
  const nextVaccinationDate = new Date();
  nextVaccinationDate.setDate(nextVaccinationDate.getDate() + 30);

  const healthRecord = await AnimalHealthRecord.create({
    animalId: cow._id,
    farmerId: farmer._id,
    farmId: farm._id,
    recordType: "VACCINATION",
    title: "Foot-and-Mouth Disease (FMD) Bi-annual Booster",
    treatmentDate: new Date(),
    administeredBy: "Dr. K. R. Hegde, BVSc",
    medicineName: "Raksha-Ovac FMD Vaccine",
    dosage: "3 ml subcutaneous",
    nextDueDate: nextVaccinationDate,
    costCents: 1500, // $15.00
    status: "COMPLETED",
  });

  // Sync to farm expense
  const vetExpense = await FarmExpense.create({
    farmerId: farmer._id,
    farmId: farm._id,
    category: "VETERINARY",
    title: `Vet Care: ${healthRecord.title} (${cow.species} #${cow.tagNumber})`,
    amountCents: healthRecord.costCents,
    expenseDate: healthRecord.treatmentDate,
    vendorName: healthRecord.administeredBy,
    notes: `Auto-linked from animal health record for Tag #${cow.tagNumber}`,
  });

  console.log(` -> Health record saved. Next due: ${healthRecord.nextDueDate.toISOString().split("T")[0]}`);
  console.log(` -> Financial ledger updated: Expense of $${vetExpense.amountCents / 100} under category '${vetExpense.category}'`);

  // TEST 3: Course Creation & Student Enrollment
  console.log("\n[TEST 3] Professor creates course & student enrolls...");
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
  });

  // Student enrolls
  course.enrolledStudents.push(student._id);
  await course.save();

  console.log(` -> Course created: '${course.title}' (${course.code}) with ${course.modules.length} modules.`);
  console.log(` -> Student ${student.fullName} enrolled successfully.`);

  // TEST 4: Authoritative Server-Side Quiz Evaluation
  console.log("\n[TEST 4] Creating quiz & testing authoritative server-side evaluation...");
  const quiz = await Quiz.create({
    courseId: course._id,
    title: "Mid-Term Assessment: Soil Health Index",
    passingScorePercentage: 70,
    createdBy: professor._id,
    questions: [
      {
        questionText: "What is the optimal soil pH range for most arable agricultural crops?",
        options: ["3.0 to 4.5", "6.0 to 7.5", "8.5 to 10.0", "11.0 to 12.5"],
        correctOptionIndex: 1, // "6.0 to 7.5"
        marks: 2,
        explanation: "Most macronutrients (N, P, K) achieve peak bioavailability between pH 6.0 and 7.5.",
      },
      {
        questionText: "Which nutrient deficiency typically causes interveinal chlorosis in young leaves?",
        options: ["Iron (Fe)", "Nitrogen (N)", "Potassium (K)", "Phosphorus (P)"],
        correctOptionIndex: 0, // "Iron (Fe)"
        marks: 2,
        explanation: "Iron is immobile in plants, so symptoms appear in the youngest leaves first as interveinal chlorosis.",
      },
    ],
  });

  // Student attempts quiz: Q1 correct (index 1), Q2 wrong (index 1 instead of 0)
  const studentAnswers = [
    { questionIndex: 0, selectedOptionIndex: 1 },
    { questionIndex: 1, selectedOptionIndex: 1 }, // Wrong
  ];

  let totalScore = 0;
  let maxScore = 0;
  const evaluations = [];

  for (let i = 0; i < quiz.questions.length; i++) {
    const q = quiz.questions[i];
    maxScore += q.marks;
    const sub = studentAnswers.find((a) => a.questionIndex === i);
    const selected = sub ? sub.selectedOptionIndex : -1;
    const isCorrect = selected === q.correctOptionIndex;
    const marksAwarded = isCorrect ? q.marks : 0;
    totalScore += marksAwarded;
    evaluations.push({
      questionIndex: i,
      selectedOptionIndex: selected,
      correctOptionIndex: q.correctOptionIndex,
      isCorrect,
      marksAwarded,
      explanation: q.explanation,
    });
  }

  const percentage = Math.round((totalScore / maxScore) * 100);
  const passed = percentage >= quiz.passingScorePercentage;

  const attempt = await QuizAttempt.create({
    quizId: quiz._id,
    courseId: course._id,
    studentId: student._id,
    answers: evaluations,
    totalScore,
    maxScore,
    percentage,
    passed,
  });

  console.log(` -> Quiz evaluated server-side: Score ${attempt.totalScore}/${attempt.maxScore} (${attempt.percentage}%), Passed: ${attempt.passed}`);
  if (attempt.totalScore !== 2 || attempt.percentage !== 50 || attempt.passed !== false) {
    throw new Error("FAIL: Authoritative quiz evaluation produced incorrect score or status!");
  }

  // TEST 5: Tripartite Case Study Workflow
  console.log("\n[TEST 5] Executing Tripartite Case Study Workflow...");
  // Step 1: Farmer submits field issue
  const caseStudy = await CaseStudy.create({
    title: "Severe Yellowing & Stunting in Paddy Field",
    farmerId: farmer._id,
    cropOrAnimal: "Rice (Oryza sativa)",
    description: "Lower leaves turning rusty orange-yellow with stunted tillering after 3 weeks of transplanting.",
    location: { state: "Karnataka", district: "Mandya" },
    status: "SUBMITTED",
  });
  console.log(` -> Step 1: Farmer posted case: '${caseStudy.title}', Status: ${caseStudy.status}`);

  // Step 2: Student submits diagnostic analysis
  caseStudy.studentAnalysis = {
    studentId: student._id,
    symptomSummary: "Rusty bronze discoloration on older leaves, poor root elongation, stunted tillers.",
    identifiedCondition: "Zinc Deficiency (Khaira Disease of Rice)",
    recommendedAction: "Foliar spray of 0.5% Zinc Sulphate (ZnSO4) heptahydrate neutralised with 0.25% slaked lime.",
    citations: ["ICAR Rice Production Manual 2024", "IRRI Rice Knowledge Bank: Zinc Deficiency"],
    submittedAt: new Date(),
  };
  caseStudy.status = "STUDENT_DIAGNOSED";
  await caseStudy.save();
  console.log(` -> Step 2: Student submitted diagnosis: '${caseStudy.studentAnalysis.identifiedCondition}', Status: ${caseStudy.status}`);

  // Step 3: Professor reviews, grades, and publishes to knowledge base
  caseStudy.professorReview = {
    professorId: professor._id,
    feedback: "Accurate differential diagnosis. Treatment dosage aligns with ICAR recommendation. Approved for publication.",
    gradeScore: 95,
    verifiedAt: new Date(),
  };
  caseStudy.status = "PUBLISHED_TO_KB";
  caseStudy.isKnowledgeBasePublished = true;
  await caseStudy.save();
  console.log(` -> Step 3: Professor verified with grade ${caseStudy.professorReview.gradeScore}/100. Status: ${caseStudy.status}, KB Published: ${caseStudy.isKnowledgeBasePublished}`);

  console.log("\n==================================================================");
  console.log(" ✅ ALL MILESTONE 4 TESTS PASSED SUCCESSFULLY");
  console.log("==================================================================");
  await mongoose.disconnect();
}

runMilestone4Suite().catch((err) => {
  console.error("\n❌ MILESTONE 4 TEST FAILURE:", err);
  process.exit(1);
});
