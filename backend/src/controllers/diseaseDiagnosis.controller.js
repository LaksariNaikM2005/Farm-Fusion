import DiseaseDiagnosis from "../models/diseaseDiagnosis.model.js";
import Notification from "../models/notification.model.js";
import User from "../models/user.model.js";
import Farm from "../models/farm.model.js";
import Plot from "../models/plot.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { env } from "../config/env.js";
import { getSocketIO } from "../socket.js";
import { buildTreatmentRecommendation } from "../services/treatment.service.js";
import fs from "fs";

// Curated ICAR-verified treatments for common crop pathologies
const ICAR_TREATMENTS = {
  "Early_Blight": [
    {
      title: "Bio-fungicide Spray",
      description: "Apply Trichoderma harzianum @ 5g/L water at 10-day intervals.",
      organicAlternative: "Spray fermented butter-milk (chaas) @ 50ml/L or 1% Bordeaux mixture.",
    },
    {
      title: "Cultural Canopy Management",
      description: "Prune infected lower foliage to reduce soil splash inoculum and improve airflow.",
      organicAlternative: "Avoid overhead sprinkler irrigation; irrigate strictly at the root zone.",
    },
  ],
  "Late_Blight": [
    {
      title: "Copper-based Prophylactic",
      description: "Spray Copper Oxychloride 50% WP @ 2.5g/L or Mancozeb 75% WP @ 2g/L.",
      organicAlternative: "Apply Beejamrit/Jeevamrit soil drench and spray neem oil (10,000 ppm) @ 3ml/L.",
    },
  ],
  "Leaf_Spot": [
    {
      title: "Neem Seed Kernel Extract",
      description: "Spray 5% NSKE (Neem Seed Kernel Extract) or Pseudomonas fluorescens @ 10g/L.",
      organicAlternative: "Intercrop with marigold to disrupt spore transmission.",
    },
  ],
  "Powdery_Mildew": [
    {
      title: "Wettable Sulphur Treatment",
      description: "Spray Wettable Sulphur 80% WP @ 2g/L or bio-agent Ampelomyces quisqualis.",
      organicAlternative: "Baking soda solution (5g/L) mixed with mild soap as a wetting agent.",
    },
  ],
  "Default": [
    {
      title: "Integrated Pest Management (IPM)",
      description: "Isolate affected crops, maintain optimum plant spacing, and destroy symptomatic debris.",
      organicAlternative: "Apply fresh Jeevamrit spray @ 10% concentration during morning hours.",
    },
  ],
};

/**
 * Submit leaf photograph for YOLOv8 diagnosis and persist to MongoDB
 * POST /api/v1/disease-diagnoses/upload
 */
export const diagnoseCrop = asyncHandler(async (req, res) => {
  let { cropName, imageBase64, farmId, plotId } = req.body;
  if (!cropName) cropName = req.body.crop || "Tomato";

  let imageBuffer = null;
  let mimeType = "image/jpeg";

  if (req.file) {
    imageBuffer = req.file.buffer || (req.file.path ? await fs.promises.readFile(req.file.path) : null);
    mimeType = req.file.mimetype || "image/jpeg";
  } else if (imageBase64) {
    const matches = imageBase64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    mimeType = matches ? matches[1] : "image/jpeg";
    const base64Data = matches ? matches[2] : imageBase64;
    imageBuffer = Buffer.from(base64Data, "base64");
  } else {
    const err = new Error("Leaf image file or imageBase64 is required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  if (!imageBuffer || imageBuffer.length === 0) {
    const err = new Error("Uploaded leaf image file is empty");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  if (imageBuffer.length > 5 * 1024 * 1024) {
    const err = new Error("Leaf image exceeds the 5 MB maximum size limit");
    err.statusCode = 413;
    err.code = "FILE_TOO_LARGE";
    throw err;
  }

  // Normalize common browser MIME aliases and detect format from magic bytes if needed
  const normalizedMimeMap = {
    "image/jpg": "image/jpeg",
    "image/pjpeg": "image/jpeg",
    "image/jfif": "image/jpeg",
    "image/x-png": "image/png",
    "image/x-webp": "image/webp",
  };
  let safeMime = normalizedMimeMap[(mimeType || "").split(";")[0].trim().toLowerCase()] || (mimeType || "").split(";")[0].trim().toLowerCase();

  if (imageBuffer.length >= 12) {
    const isJpeg = imageBuffer[0] === 0xff && imageBuffer[1] === 0xd8 && imageBuffer[2] === 0xff;
    const isPng = imageBuffer[0] === 0x89 && imageBuffer[1] === 0x50 && imageBuffer[2] === 0x4e && imageBuffer[3] === 0x47;
    const isWebp = imageBuffer.slice(0, 4).toString("ascii") === "RIFF" && imageBuffer.slice(8, 12).toString("ascii") === "WEBP";
    const isGif = imageBuffer.slice(0, 3).toString("ascii") === "GIF";
    const isBmp = imageBuffer[0] === 0x42 && imageBuffer[1] === 0x4d;
    const isAvif = imageBuffer.slice(4, 12).toString("ascii").includes("ftypavif") || imageBuffer.slice(4, 12).toString("ascii").includes("ftypavis");
    if (isJpeg) safeMime = "image/jpeg";
    else if (isPng) safeMime = "image/png";
    else if (isWebp) safeMime = "image/webp";
    else if (isGif) safeMime = "image/gif";
    else if (isBmp) safeMime = "image/bmp";
    else if (isAvif) safeMime = "image/avif";
  }

  const extMap = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/avif": "avif",
    "image/gif": "gif",
    "image/bmp": "bmp",
    "image/tiff": "tiff",
  };
  const uploadFilename = `leaf.${extMap[safeMime] || "jpg"}`;

  // Construct multipart payload for AI microservice
  const formData = new FormData();
  formData.append("file", new Blob([imageBuffer], { type: safeMime || "application/octet-stream" }), uploadFilename);

  let aiResponse = null;
  let modelAvailable = true;
  let aiNotice = "";

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000); // 15s timeout for Grad-CAM + Vision

    const response = await fetch(`${env.aiServiceUrl}/api/v1/disease/predict`, {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (response.status === 422) {
      const qualityErr = await response.json().catch(() => ({}));
      return res.status(422).json({
        success: false,
        error: qualityErr.error || {
          code: "IMAGE_QUALITY_REJECTED",
          message: "Image failed quality validation. Please upload a clearer, well-lit leaf photo.",
        },
        quality_report: qualityErr.quality_report || null,
      });
    } else if (response.status === 400 || response.status === 413) {
      const clientErr = await response.json().catch(() => ({}));
      const msg =
        clientErr.detail ||
        clientErr.error?.message ||
        clientErr.message ||
        `Invalid image upload (status ${response.status}). Supported formats: JPG, PNG, WEBP.`;
      return res.status(response.status).json({
        success: false,
        error: {
          code: response.status === 413 ? "FILE_TOO_LARGE" : "INVALID_IMAGE",
          message: msg,
        },
      });
    } else if (response.status === 503) {
      modelAvailable = false;
      const errorJson = await response.json().catch(() => ({}));
      aiNotice = errorJson.error?.message || "AI vision model weights are currently offline.";
    } else if (response.ok) {
      aiResponse = await response.json();
    } else {
      modelAvailable = false;
      const errorJson = await response.json().catch(() => ({}));
      aiNotice =
        errorJson.detail ||
        errorJson.error?.message ||
        `AI vision service returned status ${response.status}.`;
    }
  } catch (err) {
    modelAvailable = false;
    aiNotice = `AI vision microservice is unreachable (${err.message}).`;
  }

  // STRICT MANDATE: Never return a successful diagnosis or fake symptoms/treatments when model is unavailable or inference fails.
  if (!modelAvailable || !aiResponse?.success) {
    const queuedDiagnosis = await DiseaseDiagnosis.create({
      farmerId: req.user._id,
      farmId: farmId || undefined,
      plotId: plotId || undefined,
      cropName: cropName.trim(),
      imageUrl: imageBase64
        ? imageBase64.startsWith("data:")
          ? imageBase64.substring(0, 150) + "...[TRUNCATED]"
          : imageBase64
        : req.file?.originalname || "leaf_upload.jpg",
      diagnosedDisease: "MODEL_OFFLINE_QUEUED_FOR_EXPERT",
      confidence: 0,
      aiModelAvailable: false,
      aiEngineNotice: aiNotice || "Disease vision model weights are offline.",
      escalatedToExpert: true,
      treatmentRecommendations: [],
      status: "PENDING_EXPERT_REVIEW",
    });

    return res.status(503).json({
      success: false,
      error: {
        code: "MODEL_UNAVAILABLE",
        message: aiNotice || "Plant disease vision model is unavailable. Queued for agricultural expert review.",
      },
      data: {
        diagnosisId: queuedDiagnosis._id,
        cropName: queuedDiagnosis.cropName,
        aiModelAvailable: false,
        escalatedToExpert: true,
        status: queuedDiagnosis.status,
      },
    });
  }

  // Extract verified inference results from upgraded AI microservice
  const top = aiResponse.top_prediction || {};
  const diagnosedDisease = top.disease || "UNKNOWN_OR_UNCERTAIN";
  const confidence = Number(top.confidence || 0);
  const boundingBox = top.boundingBox || null;
  const allPredictions = aiResponse.all_predictions || [];
  const shouldEscalate = Boolean(aiResponse.escalate_to_expert || aiResponse.is_unknown || confidence < 0.72);

  const icar = aiResponse.icar_guidance || {};
  const organicList = icar.recommended_actions?.organic || [];
  const chemicalList = icar.recommended_actions?.chemical || [];

  const treatmentRecommendations = [
    ...organicList.map((desc) => ({
      title: "Organic / Bio-Control",
      description: desc,
      organicAlternative: desc,
    })),
    ...chemicalList.map((desc) => ({
      title: "Targeted Chemical Control",
      description: desc,
    })),
  ];

  // Persist record to MongoDB
  const diagnosis = await DiseaseDiagnosis.create({
    farmerId: req.user._id,
    farmId: farmId || undefined,
    plotId: plotId || undefined,
    cropName: cropName.trim(),
    imageUrl: imageBase64 ? (imageBase64.startsWith("data:") ? imageBase64.substring(0, 150) + "...[TRUNCATED]" : imageBase64) : (req.file?.originalname || "leaf_upload.jpg"),
    diagnosedDisease,
    confidence,
    boundingBox,
    allPredictions,
    aiModelAvailable: true,
    aiEngineNotice: `Model v${aiResponse.model_version || "3.0.0"} (${aiResponse.model_arch || "efficientnet_b3"}) calibrated inference complete.`,
    escalatedToExpert: shouldEscalate,
    treatmentRecommendations,
    status: shouldEscalate ? "PENDING_EXPERT_REVIEW" : "AI_DIAGNOSED",
  });

  // Real-time monitoring push & alert persistence
  try {
    const isHealthy = diagnosedDisease.toLowerCase().includes("healthy");
    const isUnknown = Boolean(aiResponse.is_unknown) || diagnosedDisease === "UNKNOWN_OR_UNCERTAIN";
    const cleanLabel = diagnosedDisease.replace(/___/g, " - ").replace(/_/g, " ");
    const notifTitle = isUnknown
      ? `🔍 Uncertain Leaf Scan: Escalated to Expert`
      : isHealthy
      ? `🌿 Healthy Scan: ${cropName}`
      : `⚠️ Disease Alert: ${cleanLabel}`;
    const notifMsg = isUnknown
      ? `${cropName} scan could not be matched with sufficient confidence (${Math.round(confidence * 100)}%). Routed to an Agricultural Expert.`
      : isHealthy
      ? `Vision scan for ${cropName} looks healthy (${Math.round(confidence * 100)}% calibrated confidence).`
      : `${cropName} scan detected ${cleanLabel} (${Math.round(confidence * 100)}% calibrated confidence). ${shouldEscalate ? "Escalated to Expert." : "ICAR protocol ready."}`;

    const notif = await Notification.create({
      userId: req.user._id,
      type: "DIAGNOSIS_READY",
      title: notifTitle,
      message: notifMsg,
      linkUrl: "/farmer/diagnosis",
      metadata: { diagnosisId: diagnosis._id, diagnosedDisease, confidence, isUnknown },
    });

    const io = getSocketIO();
    if (io) {
      io.to(req.user._id.toString()).emit("notification", {
        _id: notif._id,
        type: notif.type,
        title: notif.title,
        message: notif.message,
        linkUrl: notif.linkUrl,
        read: false,
        createdAt: notif.createdAt,
      });
      io.to(req.user._id.toString()).emit("monitoring:disease_scan", {
        _id: diagnosis._id,
        cropName: diagnosis.cropName,
        diagnosedDisease: diagnosis.diagnosedDisease,
        confidence: diagnosis.confidence,
        status: diagnosis.status,
        createdAt: diagnosis.createdAt,
      });

      // Notify active Agricultural Experts when an uncertain/unknown scan requires review
      if (shouldEscalate) {
        const experts = await User.find({
          role: { $in: ["EXPERT", "PROFESSOR", "SCIENTIST"] },
          isActive: true,
        })
          .select("_id")
          .limit(5)
          .lean();
        for (const exp of experts) {
          const expNotif = await Notification.create({
            userId: exp._id,
            type: "DIAGNOSIS_READY",
            title: `🩺 Expert Review Needed: ${cropName}`,
            message: `Uncertain/OOD scan (${cleanLabel}, ${Math.round(confidence * 100)}% conf) queued for clinical verification.`,
            linkUrl: "/expert",
            metadata: { diagnosisId: diagnosis._id },
          });
          io.to(exp._id.toString()).emit("notification", {
            _id: expNotif._id,
            type: expNotif.type,
            title: expNotif.title,
            message: expNotif.message,
            linkUrl: expNotif.linkUrl,
            read: false,
            createdAt: expNotif.createdAt,
          });
        }
      }
    }
  } catch (notifyErr) {
    console.warn("Real-time disease notification warning:", notifyErr.message);
  }

  // Build source-verified, safety-gated treatment plan from solution module
  const treatmentPlan = buildTreatmentRecommendation(
    {
      crop: cropName.trim(),
      predicted_disease: diagnosedDisease,
      confidence,
      is_unknown: Boolean(aiResponse.is_unknown) || diagnosedDisease === "UNKNOWN_OR_UNCERTAIN",
      location: req.body.location || "Karnataka",
      crop_stage: req.body.cropStage || req.body.crop_stage || "Unspecified",
    },
    { userId: req.user._id }
  );

  const detection = {
    diagnosisId: diagnosis._id,
    potentialDisease: diagnosis.diagnosedDisease,
    candidateDisease: top.candidate_disease || diagnosis.diagnosedDisease,
    confidencePercentage: `${Math.round(diagnosis.confidence * 100)}%`,
    calibratedConfidence: diagnosis.confidence,
    predictionStatus: aiResponse.prediction_status,
    isUnknown: Boolean(aiResponse.is_unknown),
    escalateToExpert: shouldEscalate,
    modelVersion: aiResponse.model_version || "3.0.0",
    modelArch: aiResponse.model_arch || "efficientnet_b3",
    symptoms: icar.symptoms || [],
    recommendedActions: {
      organic: organicList,
      chemical: chemicalList,
    },
    verifiedSource: {
      authority: icar.authority || "ICAR / KVK",
      kvkReferenceCentres: icar.kvk_reference_centres || [],
    },
    escalationAdvice: icar.escalation_advice,
    disclaimer: icar.disclaimer,
    explainability: aiResponse.explainability || null,
    qualityReport: aiResponse.quality_report || null,
    calibration: aiResponse.calibration || null,
    oodAnalysis: aiResponse.ood_analysis || null,
    regionDetection: aiResponse.region_detection || null,
    severity: aiResponse.severity || null,
    allPredictions,
    warning: aiResponse.warning || null,
    treatmentPlan,
  };

  res.status(201).json({
    success: true,
    detection,
    treatmentPlan,
    data: {
      diagnosisId: diagnosis._id,
      cropName: diagnosis.cropName,
      diagnosedDisease: diagnosis.diagnosedDisease,
      confidence: diagnosis.confidence,
      boundingBox: diagnosis.boundingBox,
      aiModelAvailable: true,
      aiEngineNotice: diagnosis.aiEngineNotice,
      escalatedToExpert: diagnosis.escalatedToExpert,
      status: diagnosis.status,
      treatmentRecommendations: diagnosis.treatmentRecommendations,
      explainability: aiResponse.explainability || null,
      qualityReport: aiResponse.quality_report || null,
      severity: aiResponse.severity || null,
      warning: aiResponse.warning || null,
    },
  });
});

/**
 * List diagnoses for the authenticated farmer
 * GET /api/v1/disease-diagnoses
 */
export const getFarmerDiagnoses = asyncHandler(async (req, res) => {
  const { status, cropName, page = 1, limit = 20 } = req.query;

  const filter = { farmerId: req.user._id };
  if (status) filter.status = status.toUpperCase();
  if (cropName) filter.cropName = new RegExp(`^${cropName}$`, "i");

  const skip = (Math.max(1, Number(page)) - 1) * Number(limit);

  const [diagnoses, total] = await Promise.all([
    DiseaseDiagnosis.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .populate("expertReview.expertId", "fullName email role")
      .lean(),
    DiseaseDiagnosis.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      items: diagnoses,
      total,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
    },
  });
});

/**
 * Get diagnosis details by ID
 * GET /api/v1/disease-diagnoses/:id
 */
export const getDiagnosisById = asyncHandler(async (req, res) => {
  const diagnosis = await DiseaseDiagnosis.findById(req.params.id)
    .populate("farmerId", "fullName email")
    .populate("farmId", "name location")
    .populate("plotId", "name acreage")
    .populate("expertReview.expertId", "fullName email role")
    .lean();

  if (!diagnosis) {
    const err = new Error("Diagnosis record not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const userId = req.user._id.toString();
  const isFarmer = diagnosis.farmerId._id.toString() === userId;
  const isExpert = ["EXPERT", "PROFESSOR", "SCIENTIST", "BUILDER_ADMIN", "CLIENT_ADMIN"].includes(req.user.role);

  if (!isFarmer && !isExpert) {
    const err = new Error("Access denied to diagnosis record");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  res.json({
    success: true,
    data: diagnosis,
  });
});

/**
 * Manually escalate a diagnosis to Agricultural Experts
 * PATCH /api/v1/disease-diagnoses/:id/escalate
 */
export const escalateDiagnosis = asyncHandler(async (req, res) => {
  const diagnosis = await DiseaseDiagnosis.findOne({
    _id: req.params.id,
    farmerId: req.user._id,
  });

  if (!diagnosis) {
    const err = new Error("Diagnosis not found or access denied");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  diagnosis.escalatedToExpert = true;
  diagnosis.status = "PENDING_EXPERT_REVIEW";
  await diagnosis.save();

  res.json({
    success: true,
    message: "Diagnosis successfully escalated for Agricultural Specialist review.",
    data: diagnosis,
  });
});

/**
 * Agricultural Specialist review and prescription
 * PATCH /api/v1/disease-diagnoses/:id/review
 */
export const reviewDiagnosis = asyncHandler(async (req, res) => {
  const { confirmedDisease, prescriptions, notes } = req.body;

  const validExpertRoles = ["EXPERT", "PROFESSOR", "SCIENTIST", "BUILDER_ADMIN", "CLIENT_ADMIN"];
  if (!validExpertRoles.includes(req.user.role)) {
    const err = new Error("Only verified agricultural experts can submit clinical reviews");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const diagnosis = await DiseaseDiagnosis.findById(req.params.id);
  if (!diagnosis) {
    const err = new Error("Diagnosis not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  diagnosis.expertReview = {
    expertId: req.user._id,
    confirmedDisease: confirmedDisease || diagnosis.diagnosedDisease,
    prescriptions: Array.isArray(prescriptions) ? prescriptions : [],
    notes: notes || "",
    reviewedAt: new Date(),
  };

  diagnosis.status = "EXPERT_VERIFIED";
  await diagnosis.save();

  res.json({
    success: true,
    message: "Clinical review and prescriptions recorded successfully.",
    data: diagnosis,
  });
});
