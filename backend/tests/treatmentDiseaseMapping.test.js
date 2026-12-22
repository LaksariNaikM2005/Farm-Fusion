import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadTreatmentStore,
  resolveDiseaseRecord,
  listDiseases,
  getDiseasesByCrop,
} from "../src/services/treatment.service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const store = loadTreatmentStore();

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test("All 54 dataset classes exist in master database", () => {
  assert.equal(store.classes.length, 54, "Expected 54 dataset classes");
  for (const cls of store.classes) {
    assert.ok(store.byId.has(cls.disease_id), `Missing master record for ${cls.disease_id}`);
  }
});

test("Every dataset class resolves by exact dataset_class_name", () => {
  for (const cls of store.classes) {
    const res = resolveDiseaseRecord(cls.dataset_class_name);
    assert.equal(res.record.disease_id, cls.disease_id, `Failed mapping ${cls.dataset_class_name}`);
    assert.notEqual(res.matchedBy, "fallback_unmatched");
  }
});

test("Hidden nested Apple___Apple_scab and aliases resolve accurately", () => {
  const cases = [
    ["Apple___Cedar_apple_rust/Apple___Apple_scab", "APPLE_APPLE_SCAB"],
    ["AppleScab", "APPLE_APPLE_SCAB"],
    ["Orange___Healthy", "ORANGE_HEALTHY"],
    ["Orange__Healthy", "ORANGE_HEALTHY"],
    ["Orange___Huanglongbing_(Citrus_greening)", "ORANGE_HUANGLONGBING"],
    ["Maize/Disease/02_turcicum_leaf_blight", "CORN_TURCICUM_LEAF_BLIGHT"],
    ["Rice/Insect-pests/08_Yellow_stem_borer", "RICE_YELLOW_STEM_BORER"],
    ["Tomato Early Blight", "TOMATO_EARLY_BLIGHT"],
    ["TYLCV", "TOMATO_YELLOW_LEAF_CURL_VIRUS"],
    ["MODEL_OFFLINE_QUEUED_FOR_EXPERT", "UNKNOWN_OR_UNCERTAIN"],
  ];
  for (const [input, expected] of cases) {
    const res = resolveDiseaseRecord(input);
    assert.equal(res.record.disease_id, expected, `Alias '${input}' -> ${res.record.disease_id}, expected ${expected}`);
  }
});

test("Related/ambiguous classes stay distinct (not silently merged)", () => {
  const nlb = resolveDiseaseRecord("Corn_(maize)___Northern_Leaf_Blight").record.disease_id;
  const tlb = resolveDiseaseRecord("Corn_(maize)___Turcicum_leaf_blight").record.disease_id;
  assert.notEqual(nlb, tlb);

  const faw = resolveDiseaseRecord("Corn_(maize)___Fall_armyworm").record.disease_id;
  const fawSym = resolveDiseaseRecord("Corn_(maize)___Fall_armyworm_symptoms").record.disease_id;
  assert.notEqual(faw, fawSym);

  const wsb = resolveDiseaseRecord("Rice___White_stem_borer").record.disease_id;
  const ysb = resolveDiseaseRecord("Rice___Yellow_stem_borer").record.disease_id;
  assert.notEqual(wsb, ysb);
});

test("Unknown and empty disease strings fall back safely to UNKNOWN_OR_UNCERTAIN", () => {
  assert.equal(resolveDiseaseRecord("NonExistentAlienLeafVirus").record.disease_id, "UNKNOWN_OR_UNCERTAIN");
  assert.equal(resolveDiseaseRecord("").record.disease_id, "UNKNOWN_OR_UNCERTAIN");
  assert.equal(resolveDiseaseRecord(null).record.disease_id, "UNKNOWN_OR_UNCERTAIN");
});

test("Crop lookup returns expected Tomato and Maize/Corn classes", () => {
  const tomato = getDiseasesByCrop("Tomato");
  assert.equal(tomato.length, 10, `Expected 10 tomato classes, got ${tomato.length}`);
  const maize = getDiseasesByCrop("Maize");
  assert.ok(maize.length >= 10, `Expected >= 10 maize/corn classes, got ${maize.length}`);
});

test("Cross-crop mismatch is detected (tomato vs bell pepper, peach vs cherry)", () => {
  const r1 = resolveDiseaseRecord("Tomato Early Blight", "Bell Pepper");
  assert.equal(r1.cropMismatch, true);
  const r2 = resolveDiseaseRecord("Peach___Bacterial_spot", "Cherry");
  assert.equal(r2.cropMismatch, true);
  const r3 = resolveDiseaseRecord("Corn_(maize)___Common_rust_", "Maize");
  assert.equal(r3.cropMismatch, false);
});

test("listDiseases filter options work cleanly", () => {
  const all = listDiseases();
  assert.equal(all.length, 55);
  const excl = listDiseases({ includeUnknown: false });
  assert.equal(excl.length, 54);
  const viral = listDiseases({ status: "NO_CHEMICAL_CURE" });
  assert.equal(viral.length, 3);
});

test("Dataset CSV exists and matches master JSON disease_id set", () => {
  const csvPath = path.resolve(__dirname, "../../ai-service/data/solution/master/DISEASE_TREATMENT_MASTER.csv");
  const lines = fs.readFileSync(csvPath, "utf-8").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  assert.ok(lines.length >= 56, "CSV should contain header + 55 records");
  for (const rec of store.records) {
    assert.ok(
      lines.some((line) => line.startsWith(`${rec.disease_id},`) || line.startsWith(`"${rec.disease_id}",`)),
      `Missing ${rec.disease_id} in CSV`
    );
  }
});

console.log(`\nALL ${passed} DISEASE MAPPING TESTS PASSED`);
