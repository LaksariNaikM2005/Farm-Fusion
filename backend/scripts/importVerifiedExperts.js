import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { env } from "../src/config/env.js";
import User from "../src/models/user.model.js";
import Institution from "../src/models/institution.model.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_PATH = path.resolve(__dirname, "../../ai-service/data/datasets/experts/verified_govt_experts_100.json");

async function main() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  await mongoose.connect(env.mongoUri);

  // Random strong non-guessable password hash for public institutional advisory desk entries
  const placeholderHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);

  let inserted = 0;
  let updated = 0;

  for (const item of raw) {
    const inst = item.institutionCode
      ? await Institution.findOne({ institution_id: item.institutionCode }).select("_id").lean()
      : null;

    // Avoid E11000 phone collisions across shared desk numbers
    const existingPhoneOwner = item.phone
      ? await User.findOne({ phone: item.phone, email: { $ne: item.email } }).select("_id").lean()
      : null;

    const updateDoc = {
      fullName: item.fullName,
      role: "EXPERT",
      specialization: item.specialization,
      experience: item.experience,
      location: item.location,
      bio: item.bio,
      institutionName: item.institutionName,
      institutionCode: item.institutionCode || "",
      institutionId: inst?._id || undefined,
      institutionVerificationStatus: "VERIFIED",
      expertVerificationStatus: "VERIFIED",
      isVerified: true,
      isAvailable: true,
      isActive: true,
      accountStatus: "ACTIVE",
      consultationFee: 0,
      emailVerified: true,
    };
    if (item.phone && !existingPhoneOwner) {
      updateDoc.phone = item.phone;
    }

    const res = await User.findOneAndUpdate(
      { email: item.email },
      { $set: updateDoc, $setOnInsert: { passwordHash: placeholderHash } },
      { upsert: true, new: true, rawResult: true }
    );
    if (res?.lastErrorObject?.updatedExisting) updated += 1;
    else inserted += 1;
  }

  console.log(`✅ Verified govt experts (ICAR-KVK advisory desks) import complete: ${inserted} inserted, ${updated} updated (total: ${raw.length}).`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("❌ Failed to import verified experts:", err);
  process.exit(1);
});
