import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import {
  CONFIDENCE_THRESHOLD,
  UNVERIFIED_CHEMICAL_MESSAGE,
  filterSafeChemicals,
} from "./treatmentValidator.service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../../..");
const SOLUTION_DIR = process.env.TREATMENT_DATA_DIR
  ? path.resolve(process.env.TREATMENT_DATA_DIR)
  : path.join(REPO_ROOT, "ai-service", "data", "solution");
const LOG_DIR = process.env.TREATMENT_LOG_DIR
  ? path.resolve(process.env.TREATMENT_LOG_DIR)
  : path.join(REPO_ROOT, "data", "logs");

const MASTER_PATH = path.join(SOLUTION_DIR, "master", "DISEASE_TREATMENT_MASTER.json");
const ALIASES_PATH = path.join(SOLUTION_DIR, "reference", "disease_aliases.json");
const CLASSES_PATH = path.join(SOLUTION_DIR, "reference", "disease_classes.json");
const PESTICIDE_VERIF_PATH = path.join(SOLUTION_DIR, "reference", "pesticide_verification.json");
const AUDIT_LOG_PATH = path.join(LOG_DIR, "recommendation_audit.jsonl");
const FEEDBACK_LOG_PATH = path.join(LOG_DIR, "treatment_feedback.jsonl");

let cachedStore = null;
const memoryAuditLog = [];
const memoryFeedbackLog = [];

function normalizeKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\\/g, "/")
    .replace(/___+/g, " ")
    .replace(/__+/g, " ")
    .replace(/[_-]+/g, " ")
    .replace(/[(),]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function loadTreatmentStore() {
  if (cachedStore) return cachedStore;

  const master = JSON.parse(fs.readFileSync(MASTER_PATH, "utf-8"));
  const aliasesDoc = JSON.parse(fs.readFileSync(ALIASES_PATH, "utf-8"));
  const classesDoc = JSON.parse(fs.readFileSync(CLASSES_PATH, "utf-8"));
  const pesticideDoc = JSON.parse(fs.readFileSync(PESTICIDE_VERIF_PATH, "utf-8"));

  const records = master.records || [];
  const byId = new Map();
  const lookup = new Map();

  for (const rec of records) {
    byId.set(rec.disease_id, rec);
    lookup.set(normalizeKey(rec.disease_id), rec.disease_id);
    if (rec.dataset_class_name) {
      lookup.set(normalizeKey(rec.dataset_class_name), rec.disease_id);
    }
    lookup.set(normalizeKey(rec.disease_name), rec.disease_id);
    // Also index stripped crop prefix variant e.g. "Tomato Early Blight"
    if (rec.crop && rec.disease_name) {
      lookup.set(normalizeKey(`${rec.crop} ${rec.disease_name}`), rec.disease_id);
    }
  }

  for (const [alias, targetId] of Object.entries(aliasesDoc.aliases || {})) {
    if (byId.has(targetId)) {
      lookup.set(normalizeKey(alias), targetId);
    }
  }

  const statsByDiseaseId = new Map();
  for (const cls of classesDoc) {
    statsByDiseaseId.set(cls.disease_id, cls);
  }

  cachedStore = {
    schemaVersion: master.schema_version,
    generatedDate: master.generated_date,
    datasetClassCount: master.dataset_class_count,
    records,
    byId,
    lookup,
    aliases: aliasesDoc.aliases || {},
    relatedGroups: aliasesDoc.related_groups || [],
    classes: classesDoc,
    statsByDiseaseId,
    pesticideVerification: pesticideDoc,
  };

  return cachedStore;
}

export function resolveDiseaseRecord(identifier, cropHint = "") {
  const store = loadTreatmentStore();
  const raw = String(identifier || "").trim();
  if (!raw) {
    return {
      record: store.byId.get("UNKNOWN_OR_UNCERTAIN"),
      matchedBy: "fallback_empty",
      cropMismatch: false,
    };
  }

  // Direct ID check
  if (store.byId.has(raw)) {
    const rec = store.byId.get(raw);
    return {
      record: rec,
      matchedBy: "exact_id",
      cropMismatch: hasCropMismatch(rec, cropHint),
    };
  }

  // Direct alias check
  const directAliasTarget = store.aliases[raw];
  if (directAliasTarget && store.byId.has(directAliasTarget)) {
    const rec = store.byId.get(directAliasTarget);
    return {
      record: rec,
      matchedBy: "exact_alias",
      cropMismatch: hasCropMismatch(rec, cropHint),
    };
  }

  // Normalized key lookup
  const norm = normalizeKey(raw);
  const directHit = store.lookup.get(norm);
  if (directHit && store.byId.has(directHit)) {
    const rec = store.byId.get(directHit);
    return {
      record: rec,
      matchedBy: "normalized_lookup",
      cropMismatch: hasCropMismatch(rec, cropHint),
    };
  }

  // Try combining crop hint + prediction (e.g. crop="Tomato", predicted="Early Blight")
  if (cropHint) {
    const comboHit = store.lookup.get(normalizeKey(`${cropHint} ${raw}`));
    if (comboHit && store.byId.has(comboHit)) {
      const rec = store.byId.get(comboHit);
      return {
        record: rec,
        matchedBy: "crop_plus_name",
        cropMismatch: false,
      };
    }
  }

  return {
    record: store.byId.get("UNKNOWN_OR_UNCERTAIN"),
    matchedBy: "fallback_unmatched",
    cropMismatch: false,
  };
}

function hasCropMismatch(record, cropHint) {
  if (!cropHint || !record || record.disease_id === "UNKNOWN_OR_UNCERTAIN") return false;
  const normHint = normalizeKey(cropHint);
  const normRecCrop = normalizeKey(record.crop);
  if (!normHint || !normRecCrop) return false;
  // Allow common equivalents like corn <-> maize, rice <-> paddy, orange <-> citrus
  const synonyms = [
    ["corn", "maize"],
    ["rice", "paddy"],
    ["orange", "citrus"],
    ["pepper", "capsicum", "bell"],
  ];
  for (const group of synonyms) {
    if (group.some((t) => normHint.includes(t)) && group.some((t) => normRecCrop.includes(t))) {
      return false;
    }
  }
  return !normRecCrop.includes(normHint) && !normHint.includes(normRecCrop);
}

export function listDiseases({ crop, category, status, search, includeUnknown = true } = {}) {
  const store = loadTreatmentStore();
  let items = store.records;

  if (!includeUnknown) {
    items = items.filter((r) => r.disease_id !== "UNKNOWN_OR_UNCERTAIN");
  }

  if (crop) {
    const q = normalizeKey(crop);
    items = items.filter((r) => normalizeKey(r.crop).includes(q));
  }
  if (category) {
    const q = normalizeKey(category);
    items = items.filter((r) => normalizeKey(r.category).includes(q));
  }
  if (status) {
    const q = String(status).trim().toUpperCase();
    items = items.filter((r) => r.verification_status === q);
  }
  if (search) {
    const q = normalizeKey(search);
    items = items.filter(
      (r) =>
        normalizeKey(r.disease_name).includes(q) ||
        normalizeKey(r.crop).includes(q) ||
        normalizeKey(r.scientific_name || "").includes(q) ||
        normalizeKey(r.disease_id).includes(q) ||
        normalizeKey(r.dataset_class_name || "").includes(q)
    );
  }

  return items.map((r) => ({
    disease_id: r.disease_id,
    dataset_class_name: r.dataset_class_name,
    crop: r.crop,
    disease_name: r.disease_name,
    scientific_name: r.scientific_name,
    category: r.category,
    verification_status: r.verification_status,
    expert_review_required: r.expert_review_required,
    chemical_verified_for_display: Boolean(r.chemical_verified_for_display),
    has_sources: Array.isArray(r.sources) && r.sources.length > 0,
  }));
}

export function getDiseaseById(identifier) {
  const store = loadTreatmentStore();
  const { record, matchedBy } = resolveDiseaseRecord(identifier);
  if (matchedBy === "fallback_empty" || matchedBy === "fallback_unmatched") {
    return null;
  }
  const classMeta = store.statsByDiseaseId.get(record.disease_id) || null;
  const relatedGroups = store.relatedGroups.filter((g) => g.disease_ids.includes(record.disease_id));
  return {
    ...record,
    matched_by: matchedBy,
    dataset_meta: classMeta,
    related_groups: relatedGroups,
  };
}

export function getDiseasesByCrop(cropName) {
  const store = loadTreatmentStore();
  const norm = normalizeKey(cropName);
  if (!norm) return [];

  return store.records.filter((r) => {
    if (r.disease_id === "UNKNOWN_OR_UNCERTAIN") return false;
    const recCrop = normalizeKey(r.crop);
    if (recCrop.includes(norm) || norm.includes(recCrop)) return true;
    return !hasCropMismatch(r, cropName);
  });
}

function appendJsonl(filePath, entry, fallbackArray) {
  fallbackArray.unshift(entry);
  if (fallbackArray.length > 500) fallbackArray.length = 500;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.appendFileSync(filePath, JSON.stringify(entry) + "\n", "utf-8");
  } catch {
    // Non-fatal in read-only environments; still retained in memory
  }
}

export function buildTreatmentRecommendation(input = {}, meta = {}) {
  const store = loadTreatmentStore();
  const cropInput = input.crop ? String(input.crop).trim() : "";
  const predictedDisease = String(input.predicted_disease ?? input.disease ?? input.disease_id ?? "").trim();
  const rawConfidence = input.confidence !== undefined && input.confidence !== null ? Number(input.confidence) : null;
  const confidence = rawConfidence !== null && !Number.isNaN(rawConfidence) ? rawConfidence : null;
  const location = input.location ? String(input.location).trim() : "Karnataka";
  const cropStage = input.crop_stage ? String(input.crop_stage).trim() : "Unspecified";
  const isUnknownInput = Boolean(input.is_unknown);

  const { record, matchedBy, cropMismatch } = resolveDiseaseRecord(predictedDisease, cropInput);
  const effectiveUnknown =
    isUnknownInput ||
    matchedBy === "fallback_unmatched" ||
    matchedBy === "fallback_empty" ||
    record.disease_id === "UNKNOWN_OR_UNCERTAIN";

  const lowConfidence = confidence !== null && confidence < CONFIDENCE_THRESHOLD;
  const requiresConfirmation =
    effectiveUnknown ||
    lowConfidence ||
    cropMismatch ||
    Boolean(record.expert_review_required) ||
    record.verification_status === "DIAGNOSIS_REQUIRED" ||
    record.verification_status === "RELATED_CROP_EVIDENCE_ONLY";

  const chemicalGate = filterSafeChemicals({
    record,
    confidence: cropMismatch ? 0 : confidence,
    isUnknown: effectiveUnknown || cropMismatch,
  });

  const safetyWarnings = [
    "A machine-learning prediction is a screening aid, not a confirmed clinical diagnosis.",
  ];

  if (confidence !== null) {
    safetyWarnings.push("Confidence scores reflect model certainty on training patterns — not guaranteed field accuracy.");
  }
  if (lowConfidence) {
    safetyWarnings.push(
      `Low prediction confidence (${Math.round(confidence * 100)}%). Capture a clearer photo in natural daylight and consult an agricultural expert before any treatment.`
    );
  }
  if (cropMismatch) {
    safetyWarnings.push(
      `Crop mismatch detected: supplied crop '${cropInput}' does not match matched record crop '${record.crop}'. Cross-crop pesticide transfers are blocked.`
    );
  }
  if (record.safety_warning) {
    safetyWarnings.push(record.safety_warning);
  }
  if (chemicalGate.blockedReasons.length > 0 && !effectiveUnknown && record.category !== "Healthy") {
    safetyWarnings.push(...chemicalGate.blockedReasons);
  }

  const immediateActions = [];
  if (effectiveUnknown || lowConfidence || cropMismatch) {
    immediateActions.push("Retake a well-lit, focused photo showing the affected leaf clearly.");
    immediateActions.push("Avoid spraying any pesticide until confirmed by a KVK or agricultural officer.");
    immediateActions.push("Isolate severely affected leaves or plants while awaiting expert advice.");
  } else if (record.category === "Healthy") {
    immediateActions.push("No treatment needed — continue regular scouting and balanced nutrition.");
  } else {
    if (record.prevention?.length) immediateActions.push(record.prevention[0]);
    if (record.cultural_management?.length) immediateActions.push(record.cultural_management[0]);
  }

  const relatedGroups = store.relatedGroups.filter((g) => g.disease_ids.includes(record.disease_id));
  const auditId = `TR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  const recommendation = {
    audit_id: auditId,
    timestamp: new Date().toISOString(),
    input: {
      crop: cropInput || record.crop,
      predicted_disease: predictedDisease || record.disease_name,
      confidence,
      location,
      crop_stage: cropStage,
    },
    disease_id: record.disease_id,
    dataset_class_name: record.dataset_class_name,
    crop: record.crop,
    predicted_disease: record.disease_name,
    scientific_name: record.scientific_name,
    category: record.category,
    matched_by: matchedBy,
    confidence,
    confidence_threshold: CONFIDENCE_THRESHOLD,
    requires_confirmation: requiresConfirmation,
    expert_consultation_required: requiresConfirmation,
    crop_mismatch: cropMismatch,
    symptoms: record.symptoms || [],
    causes: record.causes || [],
    immediate_actions: immediateActions,
    prevention: record.prevention || [],
    cultural_management: record.cultural_management || [],
    biological_management: record.biological_management || [],
    chemical_management: chemicalGate.chemicals,
    chemical_allowed: chemicalGate.allowed,
    chemical_blocked_message: chemicalGate.allowed
      ? null
      : chemicalGate.blockedMessage || (record.category === "Healthy" ? null : UNVERIFIED_CHEMICAL_MESSAGE),
    verification_status: effectiveUnknown ? "DIAGNOSIS_REQUIRED" : record.verification_status,
    sources: record.sources || [],
    safety_warnings: [...new Set(safetyWarnings)],
    economic_threshold_level: record.economic_threshold_level || null,
    special_notes: record.special_notes || [],
    related_groups: relatedGroups,
  };

  if (meta.skipAudit !== true) {
    appendJsonl(
      AUDIT_LOG_PATH,
      {
        audit_id: auditId,
        timestamp: recommendation.timestamp,
        user_id: meta.userId ? String(meta.userId) : null,
        input: recommendation.input,
        resolved_disease_id: recommendation.disease_id,
        matched_by: matchedBy,
        verification_status: recommendation.verification_status,
        chemical_allowed: recommendation.chemical_allowed,
        chemicals_returned: recommendation.chemical_management.map((c) => c.active_ingredient),
        expert_consultation_required: recommendation.expert_consultation_required,
      },
      memoryAuditLog
    );
  }

  return recommendation;
}

export function recordTreatmentFeedback(input, userId = null) {
  const entry = {
    feedback_id: `FB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    user_id: userId ? String(userId) : null,
    audit_id: input.audit_id || null,
    disease_id: String(input.disease_id).trim(),
    helpful: typeof input.helpful === "boolean" ? input.helpful : null,
    rating: input.rating !== undefined ? Number(input.rating) : null,
    comments: input.comments ? String(input.comments).trim().slice(0, 1000) : "",
    location: input.location ? String(input.location).trim() : null,
  };

  appendJsonl(FEEDBACK_LOG_PATH, entry, memoryFeedbackLog);
  return entry;
}

export function getAuditLogs(limit = 50) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  if (memoryAuditLog.length >= safeLimit) {
    return memoryAuditLog.slice(0, safeLimit);
  }
  try {
    if (fs.existsSync(AUDIT_LOG_PATH)) {
      const lines = fs
        .readFileSync(AUDIT_LOG_PATH, "utf-8")
        .split(/\r?\n/)
        .filter(Boolean)
        .reverse()
        .slice(0, safeLimit)
        .map((line) => JSON.parse(line));
      return lines;
    }
  } catch {
    // fallback to memory log
  }
  return memoryAuditLog.slice(0, safeLimit);
}

export function getCoverageSummary() {
  const store = loadTreatmentStore();
  const byStatus = {};
  const byCategory = {};
  for (const r of store.records) {
    byStatus[r.verification_status] = (byStatus[r.verification_status] || 0) + 1;
    byCategory[r.category] = (byCategory[r.category] || 0) + 1;
  }
  return {
    schema_version: store.schemaVersion,
    generated_date: store.generatedDate,
    dataset_class_count: store.datasetClassCount,
    total_records: store.records.length,
    by_verification_status: byStatus,
    by_category: byCategory,
    blocked_actives_count: store.pesticideVerification?.blocked_or_restricted_actives?.length || 0,
  };
}
