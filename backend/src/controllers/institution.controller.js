import mongoose from "mongoose";
import Institution from "../models/institution.model.js";
import InstitutionCampus from "../models/institutionCampus.model.js";
import InstitutionVerificationRequest from "../models/institutionVerificationRequest.model.js";
import User from "../models/user.model.js";
import AuditLog from "../models/auditLog.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildInstitutionFilter(query) {
  const filter = {};
  const {
    search,
    q,
    state,
    district,
    category,
    institution_category,
    type,
    institution_type,
    sub_category,
    ownership,
    ownership_type,
    recognition_authority,
    recognition_status,
    specialization,
    active_status,
  } = query;

  const searchTerm = (search || q || "").trim();
  if (searchTerm) {
    const rx = new RegExp(escapeRegex(searchTerm), "i");
    filter.$or = [
      { institution_name: rx },
      { abbreviation: rx },
      { institution_id: rx },
      { aliases: rx },
      { city: rx },
      { district: rx },
      { state: rx },
      { specializations: rx },
      { research_areas: rx },
    ];
  }

  if (state) filter.state = new RegExp(`^${escapeRegex(state.trim())}$`, "i");
  if (district) filter.district = new RegExp(escapeRegex(district.trim()), "i");

  const catVal = (category || institution_category || "").trim();
  if (catVal) filter.institution_category = catVal.toUpperCase();

  const typeVal = (type || institution_type || "").trim();
  if (typeVal) filter.institution_type = typeVal.toUpperCase();

  if (sub_category) filter.sub_category = new RegExp(escapeRegex(sub_category.trim()), "i");

  const ownerVal = (ownership || ownership_type || "").trim();
  if (ownerVal) filter.ownership_type = ownerVal.toUpperCase();

  if (recognition_authority) {
    filter.recognition_authority = new RegExp(escapeRegex(recognition_authority.trim()), "i");
  }
  if (recognition_status) {
    filter.recognition_status = recognition_status.trim().toUpperCase();
  }
  if (specialization) {
    const specRx = new RegExp(escapeRegex(specialization.trim()), "i");
    filter.$and = filter.$and || [];
    filter.$and.push({
      $or: [{ specializations: specRx }, { research_areas: specRx }, { departments: specRx }],
    });
  }
  if (active_status) {
    filter.active_status = active_status.trim().toUpperCase();
  }

  return filter;
}

/**
 * Search and filter national agricultural & allied institutions
 * GET /api/v1/institutions
 */
export const listInstitutions = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const skip = (page - 1) * limit;

  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng ?? req.query.lon);
  const radiusKm = Math.min(2000, Math.max(1, Number(req.query.radiusKm) || 150));

  const filter = buildInstitutionFilter(req.query);

  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    const pipeline = [
      {
        $geoNear: {
          near: { type: "Point", coordinates: [lng, lat] },
          distanceField: "distanceMeters",
          maxDistance: radiusKm * 1000,
          spherical: true,
          query: filter,
        },
      },
      {
        $addFields: {
          distanceKm: { $round: [{ $divide: ["$distanceMeters", 1000] }, 2] },
        },
      },
      {
        $facet: {
          metadata: [{ $count: "total" }],
          data: [{ $skip: skip }, { $limit: limit }],
        },
      },
    ];

    const [agg] = await Institution.aggregate(pipeline);
    const total = agg?.metadata?.[0]?.total || 0;
    const institutions = agg?.data || [];

    return res.json({
      success: true,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
      institutions,
      data: institutions,
    });
  }

  const [institutions, total] = await Promise.all([
    Institution.find(filter)
      .sort({ state: 1, institution_name: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Institution.countDocuments(filter),
  ]);

  res.json({
    success: true,
    total,
    page,
    limit,
    pages: Math.ceil(total / limit),
    institutions,
    data: institutions,
  });
});

/**
 * Nearby institutions for farmers & field users (2dsphere geospatial with state/district fallback)
 * GET /api/v1/institutions/nearby
 */
export const getNearbyInstitutions = asyncHandler(async (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng ?? req.query.lon);
  const radiusKm = Math.min(1000, Math.max(1, Number(req.query.radiusKm) || 150));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const filter = buildInstitutionFilter(req.query);

  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    const institutions = await Institution.aggregate([
      {
        $geoNear: {
          near: { type: "Point", coordinates: [lng, lat] },
          distanceField: "distanceMeters",
          maxDistance: radiusKm * 1000,
          spherical: true,
          query: filter,
        },
      },
      {
        $addFields: {
          distanceKm: { $round: [{ $divide: ["$distanceMeters", 1000] }, 2] },
        },
      },
      { $limit: limit },
    ]);

    return res.json({
      success: true,
      mode: "GEOSPATIAL_2DSPHERE",
      count: institutions.length,
      institutions,
      data: institutions,
    });
  }

  const fallbackInstitutions = await Institution.find(filter)
    .sort({ state: 1, district: 1, institution_name: 1 })
    .limit(limit)
    .lean();

  return res.json({
    success: true,
    mode: "ADMINISTRATIVE_REGION",
    count: fallbackInstitutions.length,
    institutions: fallbackInstitutions,
    data: fallbackInstitutions,
  });
});

/**
 * Filter facets & summary statistics for directory UI
 * GET /api/v1/institutions/filters
 */
export const getInstitutionFilters = asyncHandler(async (req, res) => {
  const stateFilter = req.query.state ? { state: new RegExp(`^${escapeRegex(req.query.state.trim())}$`, "i") } : {};

  const [
    states,
    districts,
    categories,
    types,
    recognitionAuthorities,
    recognitionStatuses,
    ownershipTypes,
    specializations,
    totalCount,
    verifiedCount,
    withCoordsCount,
  ] = await Promise.all([
    Institution.distinct("state"),
    Institution.distinct("district", stateFilter),
    Institution.distinct("institution_category"),
    Institution.distinct("institution_type"),
    Institution.distinct("recognition_authority"),
    Institution.distinct("recognition_status"),
    Institution.distinct("ownership_type"),
    Institution.distinct("specializations"),
    Institution.countDocuments({}),
    Institution.countDocuments({ recognition_status: "VERIFIED" }),
    Institution.countDocuments({ "location.coordinates.0": { $exists: true } }),
  ]);

  res.json({
    success: true,
    stats: {
      totalInstitutions: totalCount,
      verifiedRecognition: verifiedCount,
      geolocated: withCoordsCount,
    },
    filters: {
      states: states.filter(Boolean).sort(),
      districts: districts.filter(Boolean).sort(),
      categories: categories.filter(Boolean).sort(),
      types: types.filter(Boolean).sort(),
      recognitionAuthorities: recognitionAuthorities.filter(Boolean).sort(),
      recognitionStatuses: recognitionStatuses.filter(Boolean).sort(),
      ownershipTypes: ownershipTypes.filter(Boolean).sort(),
      specializations: specializations.filter(Boolean).sort().slice(0, 120),
    },
  });
});

/**
 * Get single institution profile, campuses, and verified institutional personnel
 * GET /api/v1/institutions/:id
 */
export const getInstitutionById = asyncHandler(async (req, res) => {
  const idParam = String(req.params.id || "").trim();
  const query = mongoose.Types.ObjectId.isValid(idParam)
    ? { $or: [{ _id: idParam }, { institution_id: idParam }] }
    : { institution_id: idParam };

  const institution = await Institution.findOne(query).lean();
  if (!institution) {
    const err = new Error("Institution not found");
    err.statusCode = 404;
    err.code = "INSTITUTION_NOT_FOUND";
    throw err;
  }

  const [campuses, verifiedMembers] = await Promise.all([
    InstitutionCampus.find({ institution_id: institution.institution_id }).sort({ campus_name: 1 }).lean(),
    User.find({
      institutionId: institution._id,
      institutionVerificationStatus: "VERIFIED",
      isActive: true,
    })
      .select("_id fullName role specialization rating experience")
      .limit(25)
      .lean(),
  ]);

  res.json({
    success: true,
    institution,
    campuses,
    verifiedMembers,
    data: { ...institution, campuses, verifiedMembers },
  });
});

/**
 * Submit an institution verification request (NEVER marks verified automatically)
 * POST /api/v1/institutions/verification-requests
 */
export const submitInstitutionVerificationRequest = asyncHandler(async (req, res) => {
  const {
    institutionId,
    institution_id,
    submittedInstitutionName,
    campusName,
    department,
    enrollmentOrEmployeeId,
    credentialProof,
    institutionalEmail,
  } = req.body;

  let inst = null;
  if (institutionId && mongoose.Types.ObjectId.isValid(institutionId)) {
    inst = await Institution.findById(institutionId).lean();
  } else if (institution_id) {
    inst = await Institution.findOne({ institution_id: String(institution_id).trim() }).lean();
  }

  const instName = inst?.institution_name || String(submittedInstitutionName || "").trim();
  if (!instName) {
    const err = new Error("institutionId or submittedInstitutionName is required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const userRole = String(req.user.role || "").toUpperCase();
  const allowedRoles = ["STUDENT", "PROFESSOR", "SCIENTIST", "EXPERT"];
  const requestedRole = allowedRoles.includes(userRole) ? userRole : "EXPERT";

  const requestDoc = await InstitutionVerificationRequest.create({
    userId: req.user._id,
    requestedRole,
    institutionRef: inst?._id,
    institution_id: inst?.institution_id || "",
    submittedInstitutionName: instName,
    campusName: campusName ? String(campusName).trim() : "",
    department: department ? String(department).trim() : "",
    enrollmentOrEmployeeId: enrollmentOrEmployeeId ? String(enrollmentOrEmployeeId).trim() : "",
    credentialProof: credentialProof ? String(credentialProof).trim() : "",
    institutionalEmail: institutionalEmail ? String(institutionalEmail).trim().toLowerCase() : "",
    status: "PENDING",
  });

  await User.findByIdAndUpdate(req.user._id, {
    $set: {
      institutionId: inst?._id || undefined,
      institutionCode: inst?.institution_id || "",
      institutionName: instName,
      institutionVerificationStatus: "PENDING",
      institutionProof: credentialProof ? String(credentialProof).trim() : "",
    },
  });

  await AuditLog.create({
    action: "INSTITUTION_VERIFICATION_REQUESTED",
    actorUserId: req.user._id,
    userId: req.user._id,
    userEmail: req.user.email || req.user.phone,
    userRole: req.user.role,
    resourceType: "InstitutionVerificationRequest",
    resourceId: String(requestDoc._id),
    status: "SUCCESS",
    details: {
      institution_id: inst?.institution_id || null,
      submittedInstitutionName: instName,
    },
  });

  res.status(201).json({
    success: true,
    message: "Institution verification request submitted and queued as PENDING administrator review.",
    request: requestDoc,
    data: requestDoc,
  });
});

/**
 * Get current user's institution verification requests
 * GET /api/v1/institutions/verification-requests/me
 */
export const getMyInstitutionVerificationRequests = asyncHandler(async (req, res) => {
  const requests = await InstitutionVerificationRequest.find({ userId: req.user._id })
    .populate("institutionRef", "institution_id institution_name state district recognition_status official_website")
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    currentStatus: req.user.institutionVerificationStatus || "UNVERIFIED",
    institutionName: req.user.institutionName || "",
    institutionCode: req.user.institutionCode || "",
    requests,
    data: requests,
  });
});

/**
 * Admin: List institution verification requests
 * GET /api/v1/institutions/admin/verification-requests
 */
export const listInstitutionVerificationRequests = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) {
    filter.status = String(req.query.status).toUpperCase().trim();
  }

  const requests = await InstitutionVerificationRequest.find(filter)
    .populate("userId", "fullName email phone role accountStatus institutionVerificationStatus")
    .populate("institutionRef", "institution_id institution_name state district recognition_authority recognition_status")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.json({ success: true, requests, data: requests });
});

/**
 * Admin: Review & approve/reject an institution verification request
 * PATCH /api/v1/institutions/admin/verification-requests/:requestId/review
 */
export const reviewInstitutionVerificationRequest = asyncHandler(async (req, res) => {
  const { decision, notes } = req.body;
  const cleanDecision = String(decision || "").toUpperCase().trim();
  if (!["VERIFIED", "REJECTED"].includes(cleanDecision)) {
    const err = new Error("Decision must be VERIFIED or REJECTED");
    err.statusCode = 400;
    err.code = "INVALID_DECISION";
    throw err;
  }

  const reqDoc = await InstitutionVerificationRequest.findById(req.params.requestId);
  if (!reqDoc) {
    const err = new Error("Institution verification request not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  reqDoc.status = cleanDecision;
  reqDoc.reviewedBy = req.user._id;
  reqDoc.reviewedAt = new Date();
  reqDoc.reviewNotes = notes ? String(notes).trim() : "";
  await reqDoc.save();

  const userUpdate = {
    institutionVerificationStatus: cleanDecision,
    institutionVerifiedAt: cleanDecision === "VERIFIED" ? new Date() : undefined,
    institutionVerifiedBy: req.user._id,
  };
  if (reqDoc.institutionRef) {
    userUpdate.institutionId = reqDoc.institutionRef;
    userUpdate.institutionCode = reqDoc.institution_id || "";
  }
  userUpdate.institutionName = reqDoc.submittedInstitutionName;

  await User.findByIdAndUpdate(reqDoc.userId, { $set: userUpdate });

  await AuditLog.create({
    action: cleanDecision === "VERIFIED" ? "INSTITUTION_VERIFICATION_APPROVED" : "INSTITUTION_VERIFICATION_REJECTED",
    actorUserId: req.user._id,
    targetUserId: reqDoc.userId,
    userId: req.user._id,
    userEmail: req.user.email,
    userRole: req.user.role,
    resourceType: "InstitutionVerificationRequest",
    resourceId: String(reqDoc._id),
    status: "SUCCESS",
    details: {
      decision: cleanDecision,
      institution_id: reqDoc.institution_id,
      submittedInstitutionName: reqDoc.submittedInstitutionName,
      notes: reqDoc.reviewNotes,
    },
  });

  res.json({
    success: true,
    request: reqDoc,
    data: reqDoc,
    message: `Institution verification ${cleanDecision.toLowerCase()}`,
  });
});

/**
 * Super Admin (BUILDER_ADMIN): Create or update verified institution directory record
 * POST /api/v1/institutions
 */
export const createInstitution = asyncHandler(async (req, res) => {
  const payload = { ...req.body };
  if (!payload.institution_id || !payload.institution_name || !payload.institution_type || !payload.institution_category) {
    const err = new Error("institution_id, institution_name, institution_type, and institution_category are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }
  if (!payload.source_name || !payload.source_url) {
    const err = new Error("source_name and source_url are required for verifiable institutional entries");
    err.statusCode = 400;
    err.code = "SOURCE_EVIDENCE_REQUIRED";
    throw err;
  }

  const inst = await Institution.create(payload);
  res.status(201).json({ success: true, institution: inst, data: inst });
});
