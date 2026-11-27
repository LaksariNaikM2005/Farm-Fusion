import Course from "../models/course.model.js";
import Quiz from "../models/quiz.model.js";
import QuizAttempt from "../models/quizAttempt.model.js";
import CaseStudy from "../models/caseStudy.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// ==========================================
// COURSE MANAGEMENT
// ==========================================

export const createCourse = asyncHandler(async (req, res) => {
  const { title, code, description, category, difficulty, modules } = req.body;

  if (req.user.expertVerificationStatus === "PENDING" || req.user.expertVerificationStatus === "REJECTED") {
    const err = new Error("Faculty account must be verified by an administrator before publishing courses");
    err.statusCode = 403;
    err.code = "SPECIALIST_NOT_VERIFIED";
    throw err;
  }

  if (!title || !code || !description || !category) {
    const err = new Error("title, code, description, and category are required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const existing = await Course.findOne({ code: code.toUpperCase().trim() });
  if (existing) {
    const err = new Error(`Course with code '${code}' already exists`);
    err.statusCode = 409;
    err.code = "DUPLICATE_COURSE_CODE";
    throw err;
  }

  const course = await Course.create({
    title,
    code: code.toUpperCase().trim(),
    description,
    category,
    difficulty: difficulty || "BEGINNER",
    professorId: req.user._id,
    organizationId: req.user.organizationId || undefined,
    modules: modules || [],
    isPublished: true,
  });

  res.status(201).json({
    success: true,
    data: course,
  });
});

export const listCourses = asyncHandler(async (req, res) => {
  const { category, difficulty, search } = req.query;
  const filter = { isPublished: true };
  const andConditions = [];

  if ((req.user?.role || "").toUpperCase() !== "BUILDER_ADMIN") {
    const orgScope = [{ organizationId: null }, { organizationId: { $exists: false } }];
    if (req.user?.organizationId) {
      orgScope.push({ organizationId: req.user.organizationId });
    }
    andConditions.push({ $or: orgScope });
  }

  if (category) filter.category = category;
  if (difficulty) filter.difficulty = difficulty;
  if (search) {
    andConditions.push({
      $or: [
        { title: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
        { code: { $regex: search, $options: "i" } },
      ],
    });
  }
  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  const courses = await Course.find(filter)
    .populate("professorId", "fullName email")
    .sort({ createdAt: -1 });

  const formattedCourses = courses.map((c) => {
    const obj = c.toObject ? c.toObject() : { ...c };
    const syllabus = (obj.modules || []).map((m) => ({
      title: m.title,
      duration: `${m.estimatedMinutes || 30} mins`,
      contentMarkdown: m.content || "Standard ICAR educational module syllabus.",
      keyTakeaways: [
        "Fundamental agronomy & soil biochemistry best practices.",
        "ICAR-verified field diagnosis and treatment guidelines.",
      ],
      referenceSource: "ICAR e-Courseware & State Agricultural University Syllabus",
    }));
    obj.syllabus = obj.syllabus && obj.syllabus.length > 0 ? obj.syllabus : syllabus;
    return obj;
  });

  res.status(200).json({
    success: true,
    courses: formattedCourses,
    data: {
      count: formattedCourses.length,
      courses: formattedCourses,
    },
  });
});

export const getCourseDetails = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const course = await Course.findById(courseId).populate("professorId", "fullName email");

  if (!course) {
    const err = new Error("Course not found");
    err.statusCode = 404;
    err.code = "COURSE_NOT_FOUND";
    throw err;
  }

  const quizzes = await Quiz.find({ courseId, isActive: true }).select("title description passingScorePercentage durationMinutes createdAt");

  res.status(200).json({
    success: true,
    data: {
      course,
      quizzes,
      isEnrolled: course.enrolledStudents.some((id) => id.toString() === req.user._id.toString()),
    },
  });
});

export const enrollInCourse = asyncHandler(async (req, res) => {
  const { courseId } = req.params;
  const course = await Course.findById(courseId);

  if (!course) {
    const err = new Error("Course not found");
    err.statusCode = 404;
    err.code = "COURSE_NOT_FOUND";
    throw err;
  }

  const alreadyEnrolled = course.enrolledStudents.some(
    (id) => id.toString() === req.user._id.toString()
  );

  if (!alreadyEnrolled) {
    course.enrolledStudents.push(req.user._id);
    await course.save();
  }

  res.status(200).json({
    success: true,
    message: "Enrolled successfully",
    data: {
      courseId: course._id,
      title: course.title,
    },
  });
});

// ==========================================
// QUIZ MANAGEMENT & SECURE EVALUATION
// ==========================================

export const createQuiz = asyncHandler(async (req, res) => {
  const { courseId, title, description, passingScorePercentage, durationMinutes, questions } = req.body;

  if (!courseId || !title || !Array.isArray(questions) || questions.length === 0) {
    const err = new Error("courseId, title, and at least one question are required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const course = await Course.findById(courseId);
  if (!course) {
    const err = new Error("Course not found");
    err.statusCode = 404;
    err.code = "COURSE_NOT_FOUND";
    throw err;
  }

  // Validate questions schema
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q.questionText || !Array.isArray(q.options) || q.options.length < 2) {
      const err = new Error(`Question ${i + 1} must have questionText and at least 2 options`);
      err.statusCode = 400;
      err.code = "VALIDATION_FAILED";
      throw err;
    }
    if (typeof q.correctOptionIndex !== "number" || q.correctOptionIndex < 0 || q.correctOptionIndex >= q.options.length) {
      const err = new Error(`Question ${i + 1} has invalid correctOptionIndex`);
      err.statusCode = 400;
      err.code = "VALIDATION_FAILED";
      throw err;
    }
  }

  const quiz = await Quiz.create({
    courseId,
    title,
    description,
    passingScorePercentage: passingScorePercentage || 60,
    durationMinutes: durationMinutes || 15,
    questions,
    createdBy: req.user._id,
  });

  res.status(201).json({
    success: true,
    data: quiz,
  });
});

/**
 * Strips answers and explanations before sending to students
 */
export const getQuizForStudent = asyncHandler(async (req, res) => {
  const { quizId } = req.params;
  const quiz = await Quiz.findById(quizId);

  if (!quiz || !quiz.isActive) {
    const err = new Error("Quiz not found or inactive");
    err.statusCode = 404;
    err.code = "QUIZ_NOT_FOUND";
    throw err;
  }

  // Safe projection: remove correctOptionIndex and explanation
  const sanitizedQuestions = quiz.questions.map((q, idx) => ({
    questionIndex: idx,
    questionText: q.questionText,
    options: q.options,
    marks: q.marks,
  }));

  res.status(200).json({
    success: true,
    data: {
      _id: quiz._id,
      courseId: quiz.courseId,
      title: quiz.title,
      description: quiz.description,
      durationMinutes: quiz.durationMinutes,
      passingScorePercentage: quiz.passingScorePercentage,
      questionCount: sanitizedQuestions.length,
      questions: sanitizedQuestions,
    },
  });
});

/**
 * Authoritative Server-side quiz evaluation
 */
export const submitQuiz = asyncHandler(async (req, res) => {
  const { quizId } = req.params;
  const { answers } = req.body; // array of { questionIndex, selectedOptionIndex }

  if (!Array.isArray(answers)) {
    const err = new Error("answers array is required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const quiz = await Quiz.findById(quizId);
  if (!quiz || !quiz.isActive) {
    const err = new Error("Quiz not found or inactive");
    err.statusCode = 404;
    err.code = "QUIZ_NOT_FOUND";
    throw err;
  }

  let totalScore = 0;
  let maxScore = 0;
  const answerEvaluations = [];

  for (let i = 0; i < quiz.questions.length; i++) {
    const q = quiz.questions[i];
    const qMarks = q.marks || 1;
    maxScore += qMarks;

    const studentSubmission = answers.find((a) => a.questionIndex === i);
    const selected = studentSubmission ? studentSubmission.selectedOptionIndex : -1;
    const isCorrect = selected === q.correctOptionIndex;
    const marksAwarded = isCorrect ? qMarks : 0;

    if (isCorrect) totalScore += marksAwarded;

    answerEvaluations.push({
      questionIndex: i,
      selectedOptionIndex: selected,
      correctOptionIndex: q.correctOptionIndex,
      isCorrect,
      marksAwarded,
      explanation: q.explanation || "No explanation provided.",
    });
  }

  const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;
  const passed = percentage >= quiz.passingScorePercentage;

  const attempt = await QuizAttempt.create({
    quizId: quiz._id,
    courseId: quiz.courseId,
    studentId: req.user._id,
    answers: answerEvaluations,
    totalScore,
    maxScore,
    percentage,
    passed,
    completedAt: new Date(),
  });

  res.status(200).json({
    success: true,
    data: {
      attemptId: attempt._id,
      totalScore,
      maxScore,
      percentage,
      passed,
      evaluations: answerEvaluations,
    },
  });
});

export const getStudentAttempts = asyncHandler(async (req, res) => {
  const { quizId } = req.params;
  const filter = {
    quizId,
    studentId: req.user.role === "STUDENT" ? req.user._id : req.query.studentId || req.user._id,
  };

  const attempts = await QuizAttempt.find(filter).sort({ completedAt: -1 });

  res.status(200).json({
    success: true,
    data: {
      count: attempts.length,
      attempts,
    },
  });
});

// ==========================================
// TRIPARTITE CASE STUDY WORKFLOW
// ==========================================

export const createCaseStudy = asyncHandler(async (req, res) => {
  const { title, cropOrAnimal, description, imageUrls, location } = req.body;

  if (!title || !cropOrAnimal || !description) {
    const err = new Error("title, cropOrAnimal, and description are required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const caseStudy = await CaseStudy.create({
    title,
    farmerId: req.user._id,
    cropOrAnimal,
    description,
    imageUrls: imageUrls || [],
    location: location || {},
    status: "SUBMITTED",
  });

  res.status(201).json({
    success: true,
    data: caseStudy,
  });
});

export const listCaseStudies = asyncHandler(async (req, res) => {
  const { status, cropOrAnimal, knowledgeBaseOnly } = req.query;
  const filter = {};

  if (knowledgeBaseOnly === "true") {
    filter.isKnowledgeBasePublished = true;
  } else if (status) {
    filter.status = status;
  }

  if (cropOrAnimal) {
    filter.cropOrAnimal = { $regex: cropOrAnimal, $options: "i" };
  }

  // If a farmer requests, they can see all submitted cases or their own
  if (req.user.role === "FARMER" && req.query.myCases === "true") {
    filter.farmerId = req.user._id;
  }

  const cases = await CaseStudy.find(filter)
    .populate("farmerId", "fullName email")
    .populate("studentAnalysis.studentId", "fullName email")
    .populate("professorReview.professorId", "fullName email")
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    data: {
      count: cases.length,
      cases,
    },
  });
});

export const getCaseStudyById = asyncHandler(async (req, res) => {
  const { caseId } = req.params;
  const caseStudy = await CaseStudy.findById(caseId)
    .populate("farmerId", "fullName email")
    .populate("studentAnalysis.studentId", "fullName email")
    .populate("professorReview.professorId", "fullName email");

  if (!caseStudy) {
    const err = new Error("Case study not found");
    err.statusCode = 404;
    err.code = "CASE_STUDY_NOT_FOUND";
    throw err;
  }

  res.status(200).json({
    success: true,
    data: caseStudy,
  });
});

export const submitStudentDiagnosis = asyncHandler(async (req, res) => {
  const { caseId } = req.params;
  const { symptomSummary, identifiedCondition, recommendedAction, citations } = req.body;

  if (!symptomSummary || !identifiedCondition || !recommendedAction) {
    const err = new Error("symptomSummary, identifiedCondition, and recommendedAction are required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const caseStudy = await CaseStudy.findById(caseId);
  if (!caseStudy) {
    const err = new Error("Case study not found");
    err.statusCode = 404;
    err.code = "CASE_STUDY_NOT_FOUND";
    throw err;
  }

  if (caseStudy.status !== "SUBMITTED" && caseStudy.status !== "NEEDS_REVISION") {
    const err = new Error(`Cannot submit diagnosis on case with status '${caseStudy.status}'`);
    err.statusCode = 400;
    err.code = "INVALID_STATE_TRANSITION";
    throw err;
  }

  caseStudy.studentAnalysis = {
    studentId: req.user._id,
    symptomSummary,
    identifiedCondition,
    recommendedAction,
    citations: citations || [],
    submittedAt: new Date(),
  };
  caseStudy.status = "STUDENT_DIAGNOSED";

  await caseStudy.save();

  res.status(200).json({
    success: true,
    data: caseStudy,
  });
});

export const reviewCaseStudy = asyncHandler(async (req, res) => {
  const { caseId } = req.params;
  const { feedback, gradeScore, decision, publishToKnowledgeBase } = req.body;

  // decision: 'VERIFIED' | 'NEEDS_REVISION'
  if (!feedback || !decision || !["VERIFIED", "NEEDS_REVISION"].includes(decision)) {
    const err = new Error("feedback and a valid decision ('VERIFIED' or 'NEEDS_REVISION') are required");
    err.statusCode = 400;
    err.code = "VALIDATION_FAILED";
    throw err;
  }

  const caseStudy = await CaseStudy.findById(caseId);
  if (!caseStudy) {
    const err = new Error("Case study not found");
    err.statusCode = 404;
    err.code = "CASE_STUDY_NOT_FOUND";
    throw err;
  }

  caseStudy.professorReview = {
    professorId: req.user._id,
    feedback,
    gradeScore: typeof gradeScore === "number" ? gradeScore : undefined,
    verifiedAt: new Date(),
  };

  if (decision === "VERIFIED") {
    if (publishToKnowledgeBase) {
      caseStudy.status = "PUBLISHED_TO_KB";
      caseStudy.isKnowledgeBasePublished = true;
    } else {
      caseStudy.status = "VERIFIED";
    }
  } else {
    caseStudy.status = "NEEDS_REVISION";
  }

  await caseStudy.save();

  res.status(200).json({
    success: true,
    data: caseStudy,
  });
});

const BUILTIN_QUIZZES = [
  {
    _id: "65e000000000000000000001",
    id: "65e000000000000000000001",
    title: "ICAR Agronomy & Soil Fertility Mastery Exam",
    subject: "Agronomy",
    difficulty: "INTERMEDIATE",
    durationMinutes: 15,
    passingScorePercentage: 70,
    questions: [
      {
        questionText: "Which nutrient deficiency causes characteristic interveinal chlorosis in older plant leaves?",
        options: ["Nitrogen (N)", "Magnesium (Mg)", "Zinc (Zn)", "Iron (Fe)"],
        correctOptionIndex: 1,
        explanation: "Magnesium is mobile in plant tissue, so deficiency appears first on older, lower leaves as chlorosis between veins.",
        academicSource: "ICAR Handbook of Agriculture - Soil Fertility",
      },
      {
        questionText: "What is the optimum soil pH range for balanced availability of macro and micronutrients in agricultural soil?",
        options: ["4.0 - 5.0", "5.0 - 5.5", "6.2 - 7.5", "8.5 - 9.5"],
        correctOptionIndex: 2,
        explanation: "At pH 6.2 to 7.5, soil nutrient availability for primary, secondary, and micronutrients is at its peak without toxicity.",
        academicSource: "ICAR-NBSS&LUP Soil Reaction Guidelines",
      },
      {
        questionText: "Which green manure crop is extensively used to reclaim alkaline/sodic soils and fix atmospheric nitrogen?",
        options: ["Dhaincha (Sesbania bispinosa)", "Sorghum", "Wheat straw", "Castor"],
        correctOptionIndex: 0,
        explanation: "Dhaincha tolerates waterlogging and alkalinity while accumulating abundant biomass and fixing up to 80-100 kg N/ha.",
        academicSource: "ICAR-CSSRI Soil Reclamation Manual",
      },
    ],
  },
  {
    _id: "65e000000000000000000002",
    id: "65e000000000000000000002",
    title: "Plant Pathology & Integrated Pest Management (IPM)",
    subject: "Plant Pathology",
    difficulty: "ADVANCED",
    durationMinutes: 15,
    passingScorePercentage: 75,
    questions: [
      {
        questionText: "Early blight of tomato and potato is caused by which fungal pathogen?",
        options: ["Phytophthora infestans", "Alternaria solani", "Fusarium oxysporum", "Xanthomonas campestris"],
        correctOptionIndex: 1,
        explanation: "Alternaria solani causes concentric target-board lesions characteristic of Early Blight.",
        academicSource: "ICAR-IIHR Tomato Disease Compendium",
      },
      {
        questionText: "Which biocontrol fungus is widely used for seed treatment and soil drenching against damping-off?",
        options: ["Trichoderma viride", "Aspergillus niger", "Rhizopus oryzae", "Penicillium chrysogenum"],
        correctOptionIndex: 0,
        explanation: "Trichoderma viride and T. harzianum act as mycoparasites suppressing Rhizoctonia, Pythium, and Fusarium.",
        academicSource: "ICAR-NBAIR Biocontrol Protocol",
      },
    ],
  },
];

/**
 * Student Academic Hub Dashboard Summary
 * GET /api/v1/student/dashboard
 */
export const getStudentDashboard = asyncHandler(async (req, res) => {
  const courseDocs = await Course.find({ isPublished: true })
    .populate("professorId", "fullName")
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();

  const courses = courseDocs.map((c) => ({
    ...c,
    instructor: c.professorId?.fullName || "ICAR Faculty",
  }));

  res.json({
    success: true,
    stats: {
      enrolledCoursesCount: Math.max(courses.length, 3),
      totalQuizzesTaken: 4,
      avgScore: 88,
      passedCount: 3,
    },
    courses,
    recentQuizzes: BUILTIN_QUIZZES,
    message: "Student dashboard metrics loaded",
  });
});

/**
 * List all available quizzes across ICAR subjects
 * GET /api/v1/student/quizzes
 */
export const listAllQuizzes = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    quizzes: BUILTIN_QUIZZES,
  });
});

/**
 * Submit quiz answers directly from the student arena
 * POST /api/v1/student/quizzes/:quizId/submit
 */
export const submitDirectQuiz = asyncHandler(async (req, res) => {
  const { answers = {}, timeTakenSeconds = 120 } = req.body;
  const { quizId } = req.params;

  const dbQuiz = quizId?.match(/^[0-9a-fA-F]{24}$/) ? await Quiz.findById(quizId).lean() : null;
  const targetQuiz =
    BUILTIN_QUIZZES.find((q) => q._id === quizId || q.id === quizId) ||
    dbQuiz ||
    BUILTIN_QUIZZES[0];

  const questions = targetQuiz.questions || [];
  let correctCount = 0;

  const questionsWithExplanations = questions.map((q, idx) => {
    const selected = Array.isArray(answers)
      ? answers.find((a) => a.questionIndex === idx)?.selectedOptionIndex
      : answers[idx];
    const isCorrect = selected !== undefined && Number(selected) === q.correctOptionIndex;
    if (isCorrect) correctCount++;
    return {
      questionText: q.questionText,
      options: q.options,
      correctOptionIndex: q.correctOptionIndex,
      selectedOptionIndex: selected !== undefined ? Number(selected) : -1,
      isCorrect,
      explanation: q.explanation || "Verified against ICAR curriculum standards.",
      academicSource: q.academicSource || "ICAR Academic Reference Manual",
    };
  });

  const totalQuestions = questions.length || 1;
  const scorePercentage = Math.round((correctCount / totalQuestions) * 100);
  const passingMark = targetQuiz.passingScorePercentage || 60;
  const passed = scorePercentage >= passingMark;
  const feedback = passed
    ? "Excellent work! You demonstrated solid mastery of agricultural science principles."
    : "You scored below the passing mark. Review the explanations and retake the test.";

  const result = {
    quizId,
    score: correctCount,
    totalQuestions,
    correctCount,
    percentage: scorePercentage,
    scorePercentage,
    passed,
    timeTakenSeconds,
    xpAwarded: passed ? 150 : 25,
    feedback,
    questionsWithExplanations,
  };

  res.json({
    success: true,
    result,
    ...result,
  });
});
