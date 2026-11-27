#!/usr/bin/env node
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { User, ROLES } from "../src/models/user.model.js";
import Invitation from "../src/models/invitation.model.js";
import AuditLog from "../src/models/auditLog.model.js";
import { validatePassword } from "../src/utils/passwordPolicy.js";
import { hashCode, isAdminRole } from "../src/utils/adminCode.js";
import { createPromptSession } from "./cliPrompt.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

async function resetAdminPassword() {
  const { promptInput, close } = createPromptSession();
  let exitCode = 0;

  try {
    const mongoUri = process.env.MONGODB_URI || "mongodb://localhost:27017/farm_fusion";
    await mongoose.connect(mongoUri);

    console.log("\n====================================================");
    console.log("  FARM FUSION — ADMIN PASSWORD RESET (CLI)");
    console.log("====================================================\n");

    const code = (await promptInput("Reset Code (FFR-XXXX-XXXX-XX): ")).trim();
    const email = (await promptInput("Admin Email Address: ")).trim().toLowerCase();
    const newPassword = await promptInput("New Password: ", true);
    const confirmPassword = await promptInput("Confirm New Password: ", true);

    if (!code || !email || !newPassword) {
      throw new Error("Reset code, email, and new password are required.");
    }
    if (newPassword !== confirmPassword) {
      throw new Error("Passwords do not match.");
    }

    const codeHash = hashCode(code);
    const resetRecord = await Invitation.findOneAndUpdate(
      {
        codeHash,
        invitedEmail: email,
        purpose: "ADMIN_PASSWORD_RESET",
        status: "PENDING",
        expiresAt: { $gt: new Date() },
      },
      { $set: { status: "ACCEPTED", acceptedAt: new Date() } },
      { new: true }
    );

    if (!resetRecord) {
      const matched = await Invitation.findOneAndUpdate(
        {
          $or: [{ invitedEmail: email }, { codeHash }],
          purpose: "ADMIN_PASSWORD_RESET",
          status: "PENDING",
        },
        { $inc: { failedAttempts: 1 } },
        { new: true }
      );
      if (matched && matched.failedAttempts >= 5) {
        await Invitation.updateOne(
          { _id: matched._id, status: "PENDING" },
          { $set: { status: "REVOKED", revokedAt: new Date() } }
        );
      }
      throw new Error("Invalid, expired, or already-used admin password reset code.");
    }

    const targetAdmin = await User.findById(resetRecord.targetUserId).select("+passwordHash");
    if (!targetAdmin || !isAdminRole(targetAdmin.role) || !targetAdmin.isActive) {
      throw new Error("Target active admin account not found.");
    }

    const pwCheck = validatePassword(newPassword, {
      isBuilderAdmin: String(targetAdmin.role).toUpperCase() === ROLES.BUILDER_ADMIN,
    });
    if (!pwCheck.valid) {
      await Invitation.updateOne(
        { _id: resetRecord._id },
        { $set: { status: "PENDING" }, $unset: { acceptedAt: 1 } }
      );
      throw new Error(pwCheck.message);
    }

    targetAdmin.passwordHash = await bcrypt.hash(newPassword, 12);
    await targetAdmin.save();

    await AuditLog.create({
      action: "ADMIN_PASSWORD_RESET_COMPLETED",
      actorUserId: resetRecord.invitedBy || targetAdmin._id,
      targetUserId: targetAdmin._id,
      userId: targetAdmin._id,
      userEmail: targetAdmin.email,
      userRole: targetAdmin.role,
      organizationId: targetAdmin.organizationId,
      resourceType: "Invitation",
      resourceId: String(resetRecord._id),
      status: "SUCCESS",
      metadata: { source: "TERMINAL_CLI", targetEmail: targetAdmin.email },
    });

    console.log(`\n✅ Password reset successfully for ${targetAdmin.email} (${targetAdmin.role}).\n`);
  } catch (err) {
    console.error(`\n❌ ${err.message}`);
    exitCode = 1;
  } finally {
    close();
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    process.exit(exitCode);
  }
}

resetAdminPassword();
