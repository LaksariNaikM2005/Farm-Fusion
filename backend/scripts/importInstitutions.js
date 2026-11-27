import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(BACKEND_ROOT, "..");

dotenv.config({ path: path.join(BACKEND_ROOT, ".env") });

import Institution from "../src/models/institution.model.js";
import InstitutionCampus from "../src/models/institutionCampus.model.js";

function parseCsvLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function readCsvFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const lines = [];
  let buffer = "";
  let inQuotes = false;
  for (const rawLine of raw.split(/\r?\n/)) {
    buffer = buffer ? `${buffer}\n${rawLine}` : rawLine;
    const quoteCount = (buffer.match(/"/g) || []).length;
    inQuotes = quoteCount % 2 === 1;
    if (!inQuotes && buffer.trim()) {
      lines.push(buffer);
      buffer = "";
    }
  }
  if (buffer.trim()) lines.push(buffer);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] !== undefined ? cols[idx].trim() : "";
    });
    rows.push(row);
  }
  return rows;
}

function toArray(val) {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (!val) return [];
  return String(val)
    .split(/[;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function toValidNumber(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function buildLocation(lat, lon) {
  if (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  ) {
    return { type: "Point", coordinates: [lon, lat] };
  }
  return null;
}

export async function importInstitutions({ mongoUri } = {}) {
  const datasetDir = path.join(REPO_ROOT, "datasets", "institutions");
  const masterPath = path.join(datasetDir, "institution_master.json");
  const aliasesPath = path.join(datasetDir, "institution_aliases.csv");
  const campusesPath = path.join(datasetDir, "institution_campuses.csv");

  if (!fs.existsSync(masterPath)) {
    throw new Error(`Missing dataset file: ${masterPath}`);
  }

  const records = JSON.parse(fs.readFileSync(masterPath, "utf8"));
  const aliasRows = readCsvFile(aliasesPath);
  const campusRows = readCsvFile(campusesPath);

  const aliasesById = new Map();
  for (const row of aliasRows) {
    const instId = row.institution_id;
    const alias = row.alias || row.alias_name || "";
    if (!instId || !alias) continue;
    if (!aliasesById.has(instId)) aliasesById.set(instId, new Set());
    aliasesById.get(instId).add(alias);
  }

  const campusCountById = new Map();
  for (const row of campusRows) {
    const instId = row.institution_id;
    if (!instId) continue;
    campusCountById.set(instId, (campusCountById.get(instId) || 0) + 1);
  }

  const shouldDisconnect = mongoose.connection.readyState === 0;
  if (shouldDisconnect) {
    const uri = mongoUri || process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/farm_fusion";
    await mongoose.connect(uri);
  }

  try {
    const ops = [];
    for (const r of records) {
      if (!r.institution_id || !r.institution_name) continue;
      const lat = toValidNumber(r.latitude);
      const lon = toValidNumber(r.longitude);
      const location = buildLocation(lat, lon);
      const aliasList = Array.from(
        new Set([
          ...toArray(r.aliases),
          ...(aliasesById.get(r.institution_id) ? Array.from(aliasesById.get(r.institution_id)) : []),
        ])
      );

      const doc = {
        institution_id: String(r.institution_id).trim(),
        institution_name: String(r.institution_name).trim(),
        institution_name_local: String(r.institution_name_local || "").trim(),
        abbreviation: String(r.abbreviation || "").trim().toUpperCase(),
        institution_type: String(r.institution_type || "OTHER_ALLIED_INSTITUTE").trim(),
        institution_category: String(r.institution_category || "ALLIED_INSTITUTION").trim(),
        sub_category: String(r.sub_category || "").trim(),
        ownership_type: String(r.ownership_type || "").trim(),
        government_affiliation: String(r.government_affiliation || "").trim(),
        recognition_authority: String(r.recognition_authority || "").trim(),
        recognition_status: String(r.recognition_status || "REQUIRES_VERIFICATION").trim(),
        recognition_reference: String(r.recognition_reference || "").trim(),
        establishment_year: toValidNumber(r.establishment_year),
        state: String(r.state || "").trim(),
        district: String(r.district || "").trim(),
        city: String(r.city || "").trim(),
        address: String(r.address || "").trim(),
        pincode: String(r.pincode || "").trim(),
        latitude: lat,
        longitude: lon,
        official_website: String(r.official_website || "").trim(),
        official_email: String(r.official_email || "").trim().toLowerCase(),
        official_phone: String(r.official_phone || "").trim(),
        departments: toArray(r.departments),
        courses: toArray(r.courses),
        specializations: toArray(r.specializations),
        research_areas: toArray(r.research_areas),
        facilities: toArray(r.facilities),
        affiliated_university: String(r.affiliated_university || "").trim(),
        parent_organization: String(r.parent_organization || "").trim(),
        aliases: aliasList,
        source_name: String(r.source_name || "").trim(),
        source_url: String(r.source_url || "").trim(),
        verification_date: String(r.verification_date || "").trim(),
        active_status: String(r.active_status || "ACTIVE").trim(),
        data_quality_status: String(r.data_quality_status || "PARTIAL").trim(),
        campusCount: Math.max(1, campusCountById.get(r.institution_id) || 0),
      };

      const update = { $set: doc };
      if (location) {
        doc.location = location;
      } else {
        update.$unset = { location: 1 };
      }

      ops.push({
        updateOne: {
          filter: { institution_id: doc.institution_id },
          update,
          upsert: true,
        },
      });
    }

    let instBulkRes = { upsertedCount: 0, modifiedCount: 0, matchedCount: 0 };
    if (ops.length > 0) {
      instBulkRes = await Institution.bulkWrite(ops, { ordered: false });
    }

    const instDocs = await Institution.find({}, { _id: 1, institution_id: 1 }).lean();
    const idToObjectId = new Map(instDocs.map((d) => [d.institution_id, d._id]));

    const campusOps = [];
    for (const c of campusRows) {
      if (!c.campus_id || !c.institution_id || !c.campus_name) continue;
      const lat = toValidNumber(c.latitude);
      const lon = toValidNumber(c.longitude);
      const location = buildLocation(lat, lon);
      const campusDoc = {
        campus_id: c.campus_id,
        institution_id: c.institution_id,
        institutionRef: idToObjectId.get(c.institution_id) || undefined,
        campus_name: c.campus_name,
        campus_type: c.campus_type || "MAIN_CAMPUS",
        state: c.state || "",
        district: c.district || "",
        city: c.city || "",
        address: c.address || "",
        pincode: c.pincode || "",
        latitude: lat,
        longitude: lon,
        official_website: c.official_website || "",
        official_email: c.official_email || "",
        official_phone: c.official_phone || "",
        source_name: c.source_name || "",
        source_url: c.source_url || "",
        verification_date: c.verification_date || "",
        active_status: c.active_status || "ACTIVE",
      };
      const update = { $set: campusDoc };
      if (location) {
        campusDoc.location = location;
      } else {
        update.$unset = { location: 1 };
      }
      campusOps.push({
        updateOne: {
          filter: { campus_id: campusDoc.campus_id },
          update,
          upsert: true,
        },
      });
    }

    let campusBulkRes = { upsertedCount: 0, modifiedCount: 0, matchedCount: 0 };
    if (campusOps.length > 0) {
      campusBulkRes = await InstitutionCampus.bulkWrite(campusOps, { ordered: false });
    }

    await Institution.syncIndexes();
    await InstitutionCampus.syncIndexes();

    const totalInstitutions = await Institution.countDocuments({});
    const totalCampuses = await InstitutionCampus.countDocuments({});
    const summary = {
      sourceRecords: records.length,
      campusRows: campusRows.length,
      institutionsUpserted: instBulkRes.upsertedCount || 0,
      institutionsModified: instBulkRes.modifiedCount || 0,
      campusesUpserted: campusBulkRes.upsertedCount || 0,
      campusesModified: campusBulkRes.modifiedCount || 0,
      totalInstitutionsInDb: totalInstitutions,
      totalCampusesInDb: totalCampuses,
    };
    console.log("Institution import complete:", JSON.stringify(summary, null, 2));
    return summary;
  } finally {
    if (shouldDisconnect) {
      await mongoose.disconnect();
    }
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  importInstitutions()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Institution import failed:", err);
      process.exit(1);
    });
}
