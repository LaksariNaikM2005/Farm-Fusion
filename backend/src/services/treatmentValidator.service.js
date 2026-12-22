/**
 * Farm Fusion — Plant Disease Treatment Validator & Safety Guardrails
 *
 * Enforces regulatory, verification-status, confidence, and category gating
 * so unverified, restricted, or low-confidence chemical recommendations are
 * NEVER exposed as approved prescriptions.
 */

export const VALID_VERIFICATION_STATUSES = new Set([
  "CIBRC_LABEL_VERIFIED",
  "ICAR_GUIDANCE_VERIFIED",
  "UNIVERSITY_GUIDANCE_VERIFIED",
  "RELATED_CROP_EVIDENCE_ONLY",
  "HISTORICAL_RECOMMENDATION",
  "NOT_VERIFIED",
  "DIAGNOSIS_REQUIRED",
  "NO_CHEMICAL_CURE",
]);

export const CHEMICAL_ALLOWED_STATUSES = new Set([
  "CIBRC_LABEL_VERIFIED",
  "ICAR_GUIDANCE_VERIFIED",
  "UNIVERSITY_GUIDANCE_VERIFIED",
]);

export const UNVERIFIED_CHEMICAL_MESSAGE =
  "Specific chemical treatment has not been verified for this crop and disease. Please consult your nearest KVK or agricultural officer before applying pesticides.";

export const CONFIDENCE_THRESHOLD = 0.72;

export const BLOCKED_ACTIVE_PATTERNS = [
  { term: "streptocycline", reason: "Prohibition proposed in India (AMR / WHO critically important antimicrobial)." },
  { term: "streptomycin", reason: "Prohibition proposed / restricted in crop & food production in India." },
  { term: "tetracycline", reason: "Antibiotic mixture restricted; never recommend as routine crop spray." },
  { term: "plantomycin", reason: "Streptomycin + tetracycline brand blocked from routine recommendation." },
  { term: "captafol", reason: "Historical recommendation; restricted/banned for general agricultural use in India." },
];

export function isBlockedActiveIngredient(activeIngredient) {
  const lower = String(activeIngredient || "").toLowerCase();
  return BLOCKED_ACTIVE_PATTERNS.find((entry) => lower.includes(entry.term)) || null;
}

export function validateTreatmentRecord(record) {
  const errors = [];
  if (!record || typeof record !== "object") {
    return { valid: false, errors: ["Record must be an object"] };
  }

  const requiredStrings = ["disease_id", "crop", "disease_name", "category", "verification_status"];
  for (const field of requiredStrings) {
    if (!record[field] || typeof record[field] !== "string") {
      errors.push(`Missing or invalid string field: ${field}`);
    }
  }

  if (record.verification_status && !VALID_VERIFICATION_STATUSES.has(record.verification_status)) {
    errors.push(`Invalid verification_status: ${record.verification_status}`);
  }

  const requiredArrays = [
    "symptoms",
    "causes",
    "prevention",
    "cultural_management",
    "biological_management",
    "chemical_management",
    "sources",
  ];
  for (const field of requiredArrays) {
    if (!Array.isArray(record[field])) {
      errors.push(`Field must be an array: ${field}`);
    }
  }

  if (Array.isArray(record.sources)) {
    if (record.sources.length === 0) {
      errors.push("Record must include at least one source reference");
    }
    record.sources.forEach((src, idx) => {
      if (!src?.url || !/^https?:\/\//i.test(src.url)) {
        errors.push(`sources[${idx}] missing valid http(s) URL`);
      }
      if (!src?.institution) {
        errors.push(`sources[${idx}] missing institution`);
      }
    });
  }

  if (Array.isArray(record.chemical_management)) {
    record.chemical_management.forEach((chem, idx) => {
      const blocked = isBlockedActiveIngredient(chem?.active_ingredient);
      if (blocked) {
        errors.push(`chemical_management[${idx}] contains blocked active ingredient: ${chem.active_ingredient}`);
      }
      if (!chem?.source_url || !/^https?:\/\//i.test(chem.source_url)) {
        errors.push(`chemical_management[${idx}] missing valid source_url`);
      }
      if (chem?.verification_status && !VALID_VERIFICATION_STATUSES.has(chem.verification_status)) {
        errors.push(`chemical_management[${idx}] has invalid verification_status: ${chem.verification_status}`);
      }
    });
  }

  if (typeof record.expert_review_required !== "boolean") {
    errors.push("expert_review_required must be a boolean");
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Filter chemical entries strictly based on verification status, confidence,
 * category, blocked actives, and source URL presence.
 */
export function filterSafeChemicals({ record, confidence, isUnknown = false }) {
  const blockedReasons = [];
  const rawChemicals = Array.isArray(record?.chemical_management) ? record.chemical_management : [];

  if (isUnknown || record?.disease_id === "UNKNOWN_OR_UNCERTAIN") {
    return {
      allowed: false,
      chemicals: [],
      blockedMessage: UNVERIFIED_CHEMICAL_MESSAGE,
      blockedReasons: ["Prediction is unknown or uncertain; expert diagnosis is required before any chemical use."],
    };
  }

  if (record?.category === "Healthy") {
    return {
      allowed: false,
      chemicals: [],
      blockedMessage: null,
      blockedReasons: ["Crop appears healthy; no chemical treatment is needed."],
    };
  }

  if (record?.verification_status === "NO_CHEMICAL_CURE" || record?.category === "Viral Disease") {
    return {
      allowed: false,
      chemicals: [],
      blockedMessage:
        "There is no curative chemical pesticide for an infected plant. Focus on sanitation, prevention, and vector management only.",
      blockedReasons: ["Viral or incurable systemic disease — no curative chemical spray exists."],
    };
  }

  if (typeof confidence === "number" && confidence < CONFIDENCE_THRESHOLD) {
    return {
      allowed: false,
      chemicals: [],
      blockedMessage: UNVERIFIED_CHEMICAL_MESSAGE,
      blockedReasons: [
        `Model confidence (${Math.round(confidence * 100)}%) is below the ${Math.round(CONFIDENCE_THRESHOLD * 100)}% reliability threshold. Confirm diagnosis before applying any pesticide.`,
      ],
    };
  }

  if (
    record?.verification_status === "DIAGNOSIS_REQUIRED" ||
    record?.category === "Insect Pest" ||
    record?.category === "Mite Pest" ||
    record?.category === "Pest Damage Symptoms"
  ) {
    return {
      allowed: false,
      chemicals: [],
      blockedMessage: UNVERIFIED_CHEMICAL_MESSAGE,
      blockedReasons: [
        "Insect/mite pest or symptom-only detection requires physical field scouting and Economic Threshold Level (ETL) confirmation before any chemical spray.",
      ],
    };
  }

  if (!CHEMICAL_ALLOWED_STATUSES.has(record?.verification_status) || record?.chemical_verified_for_display === false) {
    return {
      allowed: false,
      chemicals: [],
      blockedMessage: UNVERIFIED_CHEMICAL_MESSAGE,
      blockedReasons: [
        `Chemical entries are gated because verification status is '${record?.verification_status || "NOT_VERIFIED"}'.`,
      ],
    };
  }

  const safeChemicals = [];
  for (const chem of rawChemicals) {
    const blocked = isBlockedActiveIngredient(chem?.active_ingredient);
    if (blocked) {
      blockedReasons.push(`Blocked restricted active '${chem.active_ingredient}': ${blocked.reason}`);
      continue;
    }
    if (!CHEMICAL_ALLOWED_STATUSES.has(chem?.verification_status)) {
      blockedReasons.push(
        `Withheld '${chem?.active_ingredient}' due to verification status '${chem?.verification_status}'.`
      );
      continue;
    }
    if (!chem?.source_url || !/^https?:\/\//i.test(chem.source_url)) {
      blockedReasons.push(`Withheld '${chem?.active_ingredient}' because source URL is missing.`);
      continue;
    }
    safeChemicals.push({
      active_ingredient: chem.active_ingredient,
      formulation: chem.formulation || null,
      dose: chem.dose && String(chem.dose).trim() ? String(chem.dose).trim() : "",
      application_method: chem.application_method || null,
      application_timing: chem.application_timing || null,
      phi_days: chem.phi_days ?? null,
      safety_precautions: chem.safety_precautions || null,
      regulatory_note: chem.regulatory_note || null,
      source_institution: chem.source_institution,
      source_url: chem.source_url,
      publication_or_revision_date: chem.publication_or_revision_date ?? null,
      verification_status: chem.verification_status,
    });
  }

  if (safeChemicals.length === 0) {
    return {
      allowed: false,
      chemicals: [],
      blockedMessage: UNVERIFIED_CHEMICAL_MESSAGE,
      blockedReasons: blockedReasons.length > 0 ? blockedReasons : ["No verified chemical entries available for this crop and disease."],
    };
  }

  return {
    allowed: true,
    chemicals: safeChemicals,
    blockedMessage: null,
    blockedReasons,
  };
}

export function validateRecommendRequest(body) {
  const errors = [];
  if (!body || typeof body !== "object") {
    return { valid: false, errors: ["Request body must be a JSON object"] };
  }

  const predicted = body.predicted_disease ?? body.disease ?? body.disease_id;
  if (!predicted || typeof predicted !== "string" || !predicted.trim()) {
    errors.push("predicted_disease (string) is required");
  }

  if (body.confidence !== undefined && body.confidence !== null) {
    const conf = Number(body.confidence);
    if (Number.isNaN(conf) || conf < 0 || conf > 1) {
      errors.push("confidence must be a number between 0 and 1");
    }
  }

  if (body.crop !== undefined && typeof body.crop !== "string") {
    errors.push("crop must be a string");
  }

  if (body.location !== undefined && typeof body.location !== "string") {
    errors.push("location must be a string");
  }

  if (body.crop_stage !== undefined && typeof body.crop_stage !== "string") {
    errors.push("crop_stage must be a string");
  }

  return { valid: errors.length === 0, errors };
}

export function validateFeedbackRequest(body) {
  const errors = [];
  if (!body || typeof body !== "object") {
    return { valid: false, errors: ["Request body must be a JSON object"] };
  }
  if (!body.disease_id || typeof body.disease_id !== "string") {
    errors.push("disease_id is required");
  }
  if (body.helpful !== undefined && typeof body.helpful !== "boolean") {
    errors.push("helpful must be a boolean");
  }
  if (body.rating !== undefined) {
    const r = Number(body.rating);
    if (Number.isNaN(r) || r < 1 || r > 5) {
      errors.push("rating must be between 1 and 5");
    }
  }
  if (body.comments !== undefined && typeof body.comments !== "string") {
    errors.push("comments must be a string");
  }
  return { valid: errors.length === 0, errors };
}
