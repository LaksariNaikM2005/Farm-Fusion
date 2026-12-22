import CaseStudy from "../models/caseStudy.model.js";
import User from "../models/user.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// GET /api/v1/cases
export const getCases = asyncHandler(async (req, res) => {
  const { status, category } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (category) filter.category = category;

  let cases = await CaseStudy.find(filter)
    .sort({ createdAt: -1 })
    .populate("farmerId", "fullName email location")
    .populate("farmer", "fullName email location")
    .populate("studentAnalyses.studentId", "fullName email")
    .populate("studentAnalyses.student", "fullName email")
    .populate("expertValidation.expert", "fullName email specialization")
    .populate("professorReview.professorId", "fullName email specialization");

  if (cases.length === 0) {
    const farmerUser = await User.findOne({ role: { $in: ["FARMER", "farmer"] } }) || req.user;
    const expertUser = await User.findOne({ role: { $in: ["EXPERT", "expert", "PROFESSOR", "SCIENTIST"] } });

    const seedCase = await CaseStudy.create({
      farmerId: farmerUser._id,
      farmer: farmerUser._id,
      title: "Marginal Leaf Scorch and Stunted Growth in 40-day Tomato Crop",
      category: "Plant Pathology",
      cropOrAnimal: "Tomato (Solanum lycopersicum)",
      description: "After recent heavy showers followed by high heat (34°C), lower and middle leaves show dark brown concentric rings with yellow halo. Stems show elongated lesions.",
      symptoms: ["Concentric ring lesions on leaves", "Yellow chlorotic margins", "Lower foliage drop"],
      imageUrls: ["https://images.unsplash.com/photo-1592417817098-8f3d6ef23a07?w=600"],
      images: ["https://images.unsplash.com/photo-1592417817098-8f3d6ef23a07?w=600"],
      location: { district: "Mysuru", state: "Karnataka" },
      studentAnalyses: [
        {
          studentId: req.user._id,
          student: req.user._id,
          hypothesis: "Symptoms are characteristic of Early Blight caused by Alternaria solani. High temperature post-rain facilitates conidial germination.",
          symptomSummary: "Symptoms are characteristic of Early Blight caused by Alternaria solani.",
          identifiedCondition: "Early Blight (Alternaria solani)",
          recommendedAction: "Foliar spray of Mancozeb 75% WP @ 2g/L or Azoxystrobin 23% SC @ 1ml/L.",
          recommendedIntervention: "1. Prune affected bottom foliage. 2. Foliar spray of Mancozeb 75% WP @ 2g/L or Azoxystrobin 23% SC @ 1ml/L. 3. Avoid overhead sprinkler irrigation.",
          referencedLiterature: "ICAR-IIHR Tomato Disease Management Package (2025)",
          createdAt: new Date(Date.now() - 2 * 86400000),
        },
      ],
      expertValidation: expertUser
        ? {
            professorId: expertUser._id,
            expert: expertUser._id,
            verdict: "Approved",
            officialDiagnosis: "Confirmed Alternaria solani (Early Blight) in active vegetative phase.",
            validatedActionPlan: "Student analysis is accurate. Recommend Mancozeb contact spray immediately, followed by Trichoderma harzianum soil drenching after 5 days to prevent reinfection.",
            feedback: "Excellent diagnostic methodology and dosage reference by the student.",
            comments: "Excellent diagnostic methodology and dosage reference by the student.",
            gradeScore: 95,
            validatedAt: new Date(Date.now() - 1 * 86400000),
          }
        : undefined,
      status: expertUser ? "Expert Validated" : "Analysis Submitted",
    });

    cases = [seedCase];
  }

  const formattedCases = cases.map((c) => {
    const obj = c.toObject ? c.toObject() : { ...c };
    const farmerDoc = obj.farmer || obj.farmerId;
    obj.farmer = farmerDoc
      ? { _id: farmerDoc._id || farmerDoc, name: farmerDoc.fullName || farmerDoc.name || "Farmer", email: farmerDoc.email }
      : { name: "Farmer" };

    if ((!obj.studentAnalyses || obj.studentAnalyses.length === 0) && obj.studentAnalysis) {
      const sa = obj.studentAnalysis;
      obj.studentAnalyses = [
        {
          ...sa,
          student: sa.student || (sa.studentId ? { _id: sa.studentId._id || sa.studentId, name: sa.studentId.fullName || "Agriculture Scholar" } : { name: "Agriculture Scholar" }),
          hypothesis: sa.hypothesis || sa.symptomSummary || sa.identifiedCondition,
          recommendedIntervention: sa.recommendedIntervention || sa.recommendedAction,
          referencedLiterature: sa.referencedLiterature || (Array.isArray(sa.citations) ? sa.citations.join(", ") : "ICAR Reference"),
        },
      ];
    }

    if (!obj.expertValidation && obj.professorReview) {
      const pr = obj.professorReview;
      obj.expertValidation = {
        ...pr,
        expert: pr.expert || (pr.professorId ? { _id: pr.professorId._id || pr.professorId, name: pr.professorId.fullName || "Agricultural Professor" } : { name: "Agricultural Professor" }),
        verdict: pr.verdict || "Approved",
        officialDiagnosis: pr.officialDiagnosis || obj.studentAnalysis?.identifiedCondition || "Verified Field Diagnosis",
        validatedActionPlan: pr.validatedActionPlan || pr.feedback,
        comments: pr.comments || pr.feedback,
      };
    }

    return obj;
  });

  res.json({ success: true, cases: formattedCases });
});

// POST /api/v1/cases (Farmer submits problem)
export const createCase = asyncHandler(async (req, res) => {
  const { title, category, cropOrAnimal, description, symptoms, images, imageUrls, location, targetInstitution } = req.body;
  const userId = req.user._id || req.user.id;

  const newCase = await CaseStudy.create({
    farmerId: userId,
    farmer: userId,
    title,
    category: category || "Plant Pathology",
    cropOrAnimal,
    description,
    symptoms: Array.isArray(symptoms) ? symptoms : [symptoms].filter(Boolean),
    images: images || imageUrls || [],
    imageUrls: imageUrls || images || [],
    location: location || { state: "Karnataka", district: "Mysuru" },
    targetInstitution: targetInstitution?.institutionName
      ? {
          institutionId: targetInstitution.institutionId || undefined,
          institutionCode: targetInstitution.institutionCode || "",
          institutionName: targetInstitution.institutionName,
          institutionType: targetInstitution.institutionType || "",
          state: targetInstitution.state || "",
          district: targetInstitution.district || "",
          officialWebsite: targetInstitution.officialWebsite || "",
          officialEmail: targetInstitution.officialEmail || "",
          officialPhone: targetInstitution.officialPhone || "",
        }
      : undefined,
    status: "Open For Student Study",
  });

  res.status(201).json({ success: true, case: newCase });
});

// POST /api/v1/cases/:id/analyze (Student submits analysis)
export const submitStudentAnalysis = asyncHandler(async (req, res) => {
  const { hypothesis, symptomSummary, identifiedCondition, recommendedAction, recommendedIntervention, referencedLiterature } = req.body;
  const agriCase = await CaseStudy.findById(req.params.id);
  if (!agriCase) {
    const err = new Error("Case not found");
    err.statusCode = 404;
    throw err;
  }

  const userId = req.user._id || req.user.id;
  const analysisObj = {
    studentId: userId,
    student: userId,
    hypothesis: hypothesis || symptomSummary,
    symptomSummary: symptomSummary || hypothesis,
    identifiedCondition: identifiedCondition || "Suspected Plant Pathology",
    recommendedAction: recommendedAction || recommendedIntervention,
    recommendedIntervention: recommendedIntervention || recommendedAction,
    referencedLiterature,
    createdAt: new Date(),
  };

  agriCase.studentAnalyses.push(analysisObj);
  agriCase.studentAnalysis = analysisObj;

  if (agriCase.status === "Open For Student Study" || agriCase.status === "SUBMITTED") {
    agriCase.status = "Analysis Submitted";
  }
  await agriCase.save();

  res.json({ success: true, case: agriCase, message: "Analysis submitted for expert review" });
});

// POST /api/v1/cases/:id/validate (Expert validates student work)
export const validateCaseByExpert = asyncHandler(async (req, res) => {
  const { verdict, officialDiagnosis, validatedActionPlan, comments, feedback, gradeScore } = req.body;
  const userRole = (req.user?.role || "").toUpperCase();
  const isAllowedRole = ["EXPERT", "PROFESSOR", "SCIENTIST", "BUILDER_ADMIN", "CLIENT_ADMIN"].includes(userRole);
  if (!isAllowedRole || ["PENDING", "REJECTED"].includes(req.user?.expertVerificationStatus)) {
    const err = new Error("Verified specialist credentials are required to validate case studies");
    err.statusCode = 403;
    err.code = "SPECIALIST_NOT_VERIFIED";
    throw err;
  }

  const agriCase = await CaseStudy.findById(req.params.id);
  if (!agriCase) {
    const err = new Error("Case not found");
    err.statusCode = 404;
    throw err;
  }

  const userId = req.user._id || req.user.id;
  const reviewObj = {
    professorId: userId,
    expert: userId,
    verdict: verdict || "Approved",
    officialDiagnosis,
    validatedActionPlan,
    comments: comments || feedback,
    feedback: feedback || comments,
    gradeScore: gradeScore || 90,
    validatedAt: new Date(),
    verifiedAt: new Date(),
  };

  agriCase.expertValidation = reviewObj;
  agriCase.professorReview = reviewObj;
  agriCase.status = "Expert Validated";
  await agriCase.save();

  res.json({ success: true, case: agriCase, message: "Case validated successfully by expert" });
});
