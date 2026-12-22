import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import Equipment from "../src/models/equipment.model.js";
import User from "../src/models/user.model.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_PATH = path.resolve(__dirname, "../../ai-service/data/datasets/equipment/agricultural_equipment.json");

async function main() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  await mongoose.connect(env.mongoUri);

  let owner =
    (await User.findOne({ role: { $in: ["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN", "FARMER"] } }).lean());
  if (!owner) {
    throw new Error("No owner user found in DB. Run `npm run seed:demo` first or create an admin user.");
  }

  let inserted = 0;
  let updated = 0;

  for (const item of raw) {
    const res = await Equipment.findOneAndUpdate(
      { name: item.name },
      { $set: { ...item, ownerId: owner._id, isActive: true, isAvailable: true } },
      { upsert: true, new: true, rawResult: true }
    );
    if (res?.lastErrorObject?.updatedExisting) updated += 1;
    else inserted += 1;
  }

  console.log(`✅ Equipment import complete: ${inserted} inserted, ${updated} updated (total in dataset: ${raw.length}).`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("❌ Failed to import equipment:", err);
  process.exit(1);
});
