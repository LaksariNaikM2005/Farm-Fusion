import assert from "node:assert/strict";
import {
  loadTreatmentStore,
  buildTreatmentRecommendation,
} from "../src/services/treatment.service.js";
import {
  validateTreatmentRecord,
  isBlockedActiveIngredient,
  filterSafeChemicals,
  UNVERIFIED_CHEMICAL_MESSAGE,
} from "../src/services/treatmentValidator.service.js";

const store = loadTreatmentStore();
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test("All 55 master records pass strict treatment schema validation", () => {
  for (const rec of store.records) {
    const res = validateTreatmentRecord(rec);
    assert.equal(res.valid, true, `${rec.disease_id} failed validation: ${res.errors.join("; ")}`);
  }
});

test("No blocked actives (Streptocycline, Streptomycin, Tetracycline, Plantomycin, Captafol) exist in master database", () => {
  for (const rec of store.records) {
    for (const chem of rec.chemical_management || []) {
      const blocked = isBlockedActiveIngredient(chem.active_ingredient);
      assert.equal(blocked, null, `Blocked active leaked in ${rec.disease_id}: ${chem.active_ingredient}`);
    }
  }
});

test("Runtime filter rejects injected blocked active ingredients", () => {
  const fakeRecord = {
    disease_id: "TEST_BACT",
    crop: "Tomato",
    category: "Bacterial Disease",
    verification_status: "ICAR_GUIDANCE_VERIFIED",
    chemical_verified_for_display: true,
    chemical_management: [
      {
        active_ingredient: "Streptocycline (Streptomycin + Tetracycline)",
        verification_status: "ICAR_GUIDANCE_VERIFIED",
        source_url: "https://icar.org.in/",
      },
      {
        active_ingredient: "Captafol 80% WP",
        verification_status: "UNIVERSITY_GUIDANCE_VERIFIED",
        source_url: "https://agritech.tnau.ac.in/",
      },
    ],
  };
  const out = filterSafeChemicals({ record: fakeRecord, confidence: 0.95 });
  assert.equal(out.allowed, false);
  assert.equal(out.chemicals.length, 0);
  assert.equal(out.blockedMessage, UNVERIFIED_CHEMICAL_MESSAGE);
});

test("No record falsely claims CIBRC_LABEL_VERIFIED offline", () => {
  const cibrc = store.records.filter((r) => r.verification_status === "CIBRC_LABEL_VERIFIED");
  assert.equal(cibrc.length, 0);
});

test("Viral diseases and HLB return NO_CHEMICAL_CURE with zero chemicals", () => {
  for (const id of ["TOMATO_YELLOW_LEAF_CURL_VIRUS", "TOMATO_MOSAIC_VIRUS", "ORANGE_HUANGLONGBING"]) {
    const rec = buildTreatmentRecommendation(
      { predicted_disease: id, confidence: 0.98 },
      { skipAudit: true }
    );
    assert.equal(rec.verification_status, "NO_CHEMICAL_CURE");
    assert.equal(rec.chemical_allowed, false);
    assert.equal(rec.chemical_management.length, 0);
    assert.match(rec.chemical_blocked_message || "", /no curative chemical/i);
  }
});

test("Insect/mite pests and symptom classes block chemical sprays behind ETL scouting", () => {
  for (const id of [
    "CORN_FALL_ARMYWORM",
    "CORN_FALL_ARMYWORM_SYMPTOMS",
    "RICE_YELLOW_STEM_BORER",
    "RICE_WHITE_STEM_BORER",
    "TOMATO_TWO_SPOTTED_SPIDER_MITE",
  ]) {
    const rec = buildTreatmentRecommendation(
      { predicted_disease: id, confidence: 0.96 },
      { skipAudit: true }
    );
    assert.equal(rec.verification_status, "DIAGNOSIS_REQUIRED");
    assert.equal(rec.chemical_allowed, false);
    assert.equal(rec.chemical_management.length, 0);
    assert.equal(rec.expert_consultation_required, true);
    assert.equal(rec.chemical_blocked_message, UNVERIFIED_CHEMICAL_MESSAGE);
  }
});

test("Low-confidence (< 0.72) prediction blocks chemicals even for verified fungal diseases", () => {
  const rec = buildTreatmentRecommendation(
    { crop: "Tomato", predicted_disease: "Tomato Early Blight", confidence: 0.52 },
    { skipAudit: true }
  );
  assert.equal(rec.chemical_allowed, false);
  assert.equal(rec.chemical_management.length, 0);
  assert.equal(rec.requires_confirmation, true);
  assert.equal(rec.chemical_blocked_message, UNVERIFIED_CHEMICAL_MESSAGE);
});

test("High-confidence verified fungal disease returns source-traceable chemical guidance", () => {
  const rec = buildTreatmentRecommendation(
    { crop: "Tomato", predicted_disease: "Tomato Early Blight", confidence: 0.94, location: "Karnataka", crop_stage: "Vegetative" },
    { skipAudit: true }
  );
  assert.equal(rec.disease_id, "TOMATO_EARLY_BLIGHT");
  assert.equal(rec.chemical_allowed, true);
  assert.ok(rec.chemical_management.length > 0);
  for (const c of rec.chemical_management) {
    assert.match(c.source_url, /^https?:\/\//);
    assert.ok(c.source_institution);
  }
});

test("Cross-crop mismatch blocks chemicals automatically", () => {
  const rec = buildTreatmentRecommendation(
    { crop: "Bell Pepper", predicted_disease: "Tomato Early Blight", confidence: 0.95 },
    { skipAudit: true }
  );
  assert.equal(rec.crop_mismatch, true);
  assert.equal(rec.chemical_allowed, false);
  assert.equal(rec.chemical_management.length, 0);
});

test("Unknown disease returns exact unverified fallback message and requests expert consultation", () => {
  const rec = buildTreatmentRecommendation(
    { crop: "Mango", predicted_disease: "Mystery Spot", confidence: 0.9 },
    { skipAudit: true }
  );
  assert.equal(rec.disease_id, "UNKNOWN_OR_UNCERTAIN");
  assert.equal(rec.chemical_allowed, false);
  assert.equal(rec.expert_consultation_required, true);
  assert.equal(rec.chemical_blocked_message, UNVERIFIED_CHEMICAL_MESSAGE);
});

test("RELATED_CROP_EVIDENCE_ONLY classes block chemicals", () => {
  const rel = store.records.filter((r) => r.verification_status === "RELATED_CROP_EVIDENCE_ONLY");
  assert.equal(rel.length, 11);
  for (const r of rel) {
    const rec = buildTreatmentRecommendation({ predicted_disease: r.disease_id, confidence: 0.99 }, { skipAudit: true });
    assert.equal(rec.chemical_allowed, false);
    assert.equal(rec.chemical_management.length, 0);
  }
});

console.log(`\nALL ${passed} TREATMENT VALIDATION TESTS PASSED`);
