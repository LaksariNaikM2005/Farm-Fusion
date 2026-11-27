#!/usr/bin/env node
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import readline from "readline";
import { Writable } from "stream";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { User, ROLES } from "../src/models/user.model.js";
import { AuditLog } from "../src/models/auditLog.model.js";
import { validatePassword } from "../src/utils/passwordPolicy.js";
import { isValidPhone, normalizePhone } from "../src/utils/phone.js";

// Load backend/.env regardless of working directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

let muted = false;
const mutableStdout = new Writable({
  write(chunk, encoding, callback) {
    if (!muted) {
      process.stdout.write(chunk, encoding);
    }
    callback();
  },
});

const isInteractive = Boolean(process.stdin.isTTY);
const rl = readline.createInterface({
  input: process.stdin,
  output: mutableStdout,
  terminal: isInteractive,
});

function promptInput(questionText, mask = false) {
  return new Promise((resolve, reject) => {
    const onClose = () => reject(new Error("Input stream closed before completing prompt"));
    rl.once("close", onClose);

    muted = false;
    process.stdout.write(questionText);
    if (mask && isInteractive) muted = true;

    rl.question("", (answer) => {
      rl.removeListener("close", onClose);
      if (mask && isInteractive) {
        muted = false;
        process.stdout.write("\n");
      }
      resolve(answer);
    });
  });
}

async function createSuperAdmin() {
  let exitCode = 0;
  try {
    const mongoUri = process.env.MONGODB_URI || "mongodb://localhost:27017/farm_fusion";
    await mongoose.connect(mongoUri);
    console.log("Connected to MongoDB:", mongoUri);

    // 1. Security Check: Refuse if a BUILDER_ADMIN (Super Admin) already exists
    const existingSuperAdmin = await User.findOne({ role: ROLES.BUILDER_ADMIN }).lean();
    if (existingSuperAdmin) {
      console.error(
        `\n❌ [SECURITY BLOCK]: A Super Admin (${existingSuperAdmin.email}) already exists.\nAdditional admins must be invited via the Admin Dashboard using a cryptographic invitation code.`
      );
      await AuditLog.create({
        action: "BUILDER_ADMIN_BOOTSTRAP_ATTEMPT",
        status: "BLOCKED",
        details: { reason: "BUILDER_ADMIN already exists", existingEmail: existingSuperAdmin.email },
      });
      exitCode = 1;
      return;
    }

    console.log("\n====================================================");
    console.log("   FARM FUSION — SUPER ADMIN (BUILDER) BOOTSTRAP    ");
    console.log("====================================================\n");

    const fullName = (await promptInput("Full Name: ")).trim();
    const email = (await promptInput("Email Address: ")).trim().toLowerCase();
    const phoneInput = (await promptInput("Phone Number (10-15 digits): ")).trim();
    const password = await promptInput(
      "Password (>=12 chars w/ upper, lower, digit, symbol OR >=15 char passphrase): ",
      true
    );
    const confirmPassword = await promptInput("Confirm Password: ", true);

    // 2. Validate Inputs
    if (!fullName || fullName.length < 2) {
      console.error("\nVALIDATION ERROR: Full name must be at least 2 characters.");
      exitCode = 1;
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      console.error("\nVALIDATION ERROR: Please provide a valid email address.");
      exitCode = 1;
      return;
    }

    const cleanPhone = normalizePhone(phoneInput);
    if (!isValidPhone(cleanPhone)) {
      console.error("\nVALIDATION ERROR: Please provide a valid phone number (10-15 digits).");
      exitCode = 1;
      return;
    }

    if (password !== confirmPassword) {
      console.error("\nVALIDATION ERROR: Passwords do not match.");
      exitCode = 1;
      return;
    }

    const pwCheck = validatePassword(password, { isBuilderAdmin: true });
    if (!pwCheck.valid) {
      console.error(`\nVALIDATION ERROR: ${pwCheck.message}`);
      exitCode = 1;
      return;
    }

    // 3. Prevent duplicate email/phone collision
    const duplicate = await User.findOne({ $or: [{ email }, { phone: cleanPhone }] }).lean();
    if (duplicate) {
      console.error("\nCONFLICT ERROR: An account with this email or phone number already exists.");
      exitCode = 1;
      return;
    }

    // 4. Hash Password & Create Super Admin
    console.log("\nHashing password with bcryptjs (12 rounds)...");
    const passwordHash = await bcrypt.hash(password, 12);

    const superAdmin = await User.create({
      fullName,
      email,
      phone: cleanPhone,
      passwordHash,
      role: ROLES.BUILDER_ADMIN,
      isActive: true,
      accountStatus: "ACTIVE",
      emailVerified: true,
    });

    // 5. Write Immutable Audit Log
    await AuditLog.create({
      actorUserId: superAdmin._id,
      targetUserId: superAdmin._id,
      userId: superAdmin._id,
      userEmail: superAdmin.email,
      userRole: ROLES.BUILDER_ADMIN,
      action: "BUILDER_ADMIN_BOOTSTRAPPED",
      resourceType: "User",
      resourceId: String(superAdmin._id),
      status: "SUCCESS",
      metadata: { source: "TERMINAL_CLI", role: ROLES.BUILDER_ADMIN },
    });

    console.log("\n====================================================");
    console.log(`✅ BUILDER_ADMIN BOOTSTRAP SUCCESSFUL for ${superAdmin.email}`);
    console.log(`   User ID : ${superAdmin._id}`);
    console.log(`   Role    : ${superAdmin.role}`);
    console.log("====================================================\n");
  } catch (error) {
    console.error("\n❌ BOOTSTRAP FAILED:", error.message);
    exitCode = 1;
  } finally {
    rl.close();
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    process.exit(exitCode);
  }
}

createSuperAdmin();
