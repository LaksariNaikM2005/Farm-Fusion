import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import Scheme from "../src/models/scheme.model.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_PATH = path.resolve(__dirname, "../../ai-service/data/datasets/schemes/farmer_schemes_india.json");

async function main() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  await mongoose.connect(env.mongoUri);
  let inserted = 0;
  let updated = 0;

  for (const item of raw) {
    const res = await Scheme.findOneAndUpdate(
      { title: item.title },
      { $set: { ...item, isActive: true, lastVerifiedDate: new Date() } },
      { upsert: true, new: true, rawResult: true }
    );
    if (res?.lastErrorObject?.updatedExisting) updated += 1;
    else inserted += 1;
  }

  console.log(`✅ Schemes import complete: ${inserted} inserted, ${updated} updated (total in dataset: ${raw.length}).`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("❌ Failed to import schemes:", err);
  process.exit(1);
});
