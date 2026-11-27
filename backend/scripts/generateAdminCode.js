#!/usr/bin/env node
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { User, ROLES } from "../src/models/user.model.js";
import Organization, { ORGANIZATION_TYPES } from "../src/models/organization.model.js";
import Invitation from "../src/models/invitation.model.js";
import AuditLog from "../src/models/auditLog.model.js";
import { generateUniqueCode, isAdminRole, resolveExpiryLimit } from "../src/utils/adminCode.js";
import { normalizePhone } from "../src/utils/phone.js";
import { createPromptSession } from "./cliPrompt.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const eqIdx = token.indexOf("=");
    if (eqIdx !== -1) {
      args[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
      args[token.slice(2)] = argv[++i];
    } else {
      args[token.slice(2)] = "true";
    }
  }
  return args;
}

async function authenticateSuperAdmin(promptInput, presetEmail) {
  const hasSuperAdmin = await User.exists({ role: ROLES.BUILDER_ADMIN, isActive: true });
  if (!hasSuperAdmin) {
    throw new Error("No active BUILDER_ADMIN (Super Admin) exists. Run 'npm run admin:create-super' first.");
  }

  const rawIdentifier = presetEmail || (await promptInput("Super Admin Email or Phone: "));
  const cleanIdentifier = String(rawIdentifier || "").trim();
  const superPassword = await promptInput("Super Admin Password: ", true);

  if (!cleanIdentifier || !superPassword) {
    throw new Error("Super Admin email (or phone) and password are required.");
  }

  let actor = null;
  if (cleanIdentifier.includes("@")) {
    actor = await User.findOne({ email: cleanIdentifier.toLowerCase() }).select("+passwordHash");
  } else {
    const normalizedPhone = normalizePhone(cleanIdentifier);
    const digitsOnly = normalizedPhone.replace(/^\+/, "");
    if (!/^\d{10,15}$/.test(digitsOnly)) {
      await AuditLog.create({
        action: "ADMIN_CODE_GENERATION_BLOCKED",
        userEmail: cleanIdentifier.toLowerCase(),
        resourceType: "Invitation",
        status: "BLOCKED",
        metadata: { source: "TERMINAL_CLI", reason: "INVALID_IDENTIFIER_FORMAT" },
      });
      throw new Error("Please enter your Super Admin email address (e.g. name@example.com) or phone number, not your full name.");
    }
    actor = await User.findOne({
      $or: [
        { phone: normalizedPhone },
        { phone: digitsOnly },
        { phone: `+${digitsOnly}` },
      ],
    }).select("+passwordHash");
  }

  const passwordValid = actor && actor.passwordHash ? await bcrypt.compare(superPassword, actor.passwordHash) : false;

  if (!actor || !passwordValid) {
    await AuditLog.create({
      action: "ADMIN_CODE_GENERATION_BLOCKED",
      userEmail: cleanIdentifier.toLowerCase(),
      resourceType: "Invitation",
      status: "BLOCKED",
      metadata: { source: "TERMINAL_CLI", reason: "INVALID_CREDENTIALS" },
    });
    throw new Error("SECURITY BLOCK: Invalid Super Admin credentials.");
  }

  if (String(actor.role).toUpperCase() !== ROLES.BUILDER_ADMIN) {
    await AuditLog.create({
      action: "ADMIN_CODE_GENERATION_BLOCKED",
      actorUserId: actor._id,
      userId: actor._id,
      userEmail: actor.email,
      userRole: actor.role,
      resourceType: "Invitation",
      status: "BLOCKED",
      metadata: { source: "TERMINAL_CLI", reason: "NOT_SUPER_ADMIN" },
    });
    throw new Error(
      `SECURITY BLOCK: Account '${actor.email}' has role '${actor.role}'. Only a Super Admin (BUILDER_ADMIN) can generate admin codes.`
    );
  }

  if (!actor.isActive || actor.accountStatus === "SUSPENDED" || actor.accountStatus === "REJECTED") {
    throw new Error("SECURITY BLOCK: Super Admin account is inactive or suspended.");
  }

  return actor;
}

async function resolveOrganizationForClientAdmin(promptInput, superAdmin, presetOrgId) {
  if (presetOrgId) {
    const org = await Organization.findById(presetOrgId).lean();
    if (!org || org.status !== "ACTIVE") {
      throw new Error(`Organization '${presetOrgId}' does not exist or is not ACTIVE.`);
    }
    return org._id;
  }

  const activeOrgs = await Organization.find({ status: "ACTIVE" }).sort({ createdAt: -1 }).lean();
  if (activeOrgs.length > 0) {
    console.log("\nActive Organizations:");
    activeOrgs.forEach((org, idx) => {
      console.log(`  [${idx + 1}] ${org.name} (${org.type}) — ID: ${org._id}`);
    });
    console.log("  [N] Create a new organization");
    const selection = (await promptInput("Select organization number or 'N' to create one: ")).trim();
    if (selection.toUpperCase() !== "N") {
      const idx = Number(selection) - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < activeOrgs.length) {
        return activeOrgs[idx]._id;
      }
      throw new Error("Invalid organization selection.");
    }
  } else {
    console.log("\nNo active organizations found. Creating one is required for CLIENT_ADMIN.");
  }

  const orgName = (await promptInput("New Organization Name: ")).trim();
  const orgTypeRaw = (
    await promptInput(`Organization Type (${ORGANIZATION_TYPES.join(" / ")}) [FPO]: `)
  ).trim();
  const orgType = (orgTypeRaw || "FPO").toUpperCase();
  if (!orgName || !ORGANIZATION_TYPES.includes(orgType)) {
    throw new Error(`Valid organization name and type (${ORGANIZATION_TYPES.join(", ")}) are required.`);
  }

  const created = await Organization.create({
    name: orgName,
    type: orgType,
    status: "ACTIVE",
    createdBy: superAdmin._id,
  });
  console.log(`Created Organization '${created.name}' (${created._id})`);
  return created._id;
}

async function runInviteFlow(promptInput, superAdmin, cliArgs) {
  const emailRaw = cliArgs.email || (await promptInput("New Admin Email Address: "));
  const invitedEmail = String(emailRaw || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedEmail)) {
    throw new Error("Please provide a valid email address for the new admin.");
  }

  const existingUser = await User.findOne({ email: invitedEmail }).lean();
  if (existingUser) {
    throw new Error(
      `Account '${invitedEmail}' already exists (role: ${existingUser.role}). Use '--mode reset' to generate a password reset code instead.`
    );
  }

  const roleRaw =
    cliArgs.role ||
    (await promptInput("New Admin Role (BUILDER_ADMIN / CLIENT_ADMIN) [BUILDER_ADMIN]: "));
  const invitedRole = String(roleRaw || "BUILDER_ADMIN").trim().toUpperCase();
  if (![ROLES.BUILDER_ADMIN, ROLES.CLIENT_ADMIN].includes(invitedRole)) {
    throw new Error("Admin invitation role must be BUILDER_ADMIN or CLIENT_ADMIN.");
  }

  let organizationId;
  if (invitedRole === ROLES.CLIENT_ADMIN) {
    organizationId = await resolveOrganizationForClientAdmin(promptInput, superAdmin, cliArgs.org);
  }

  const ttlRaw =
    cliArgs.ttl ||
    (await promptInput("Time limit to join (e.g. 15m, 2h, 24h, 7d) [24h]: "));
  const { expiresAt, expiresInMinutes } = resolveExpiryLimit(
    { expiresIn: String(ttlRaw || "").trim() || "24h" },
    24 * 60 * 60 * 1000
  );

  // Revoke any older pending invite for the same email so only the newest unique code is valid
  await Invitation.updateMany(
    { invitedEmail, purpose: "INVITE", status: "PENDING" },
    { $set: { status: "REVOKED", revokedAt: new Date() } }
  );

  const { code, codeHash } = await generateUniqueCode("FF");
  const invitation = await Invitation.create({
    codeHash,
    purpose: "INVITE",
    invitedEmail,
    invitedRole,
    organizationId,
    invitedBy: superAdmin._id,
    expiresAt,
    expiresInMinutes,
    status: "PENDING",
  });

  await AuditLog.create({
    action: "INVITATION_CREATED",
    actorUserId: superAdmin._id,
    userId: superAdmin._id,
    userEmail: superAdmin.email,
    userRole: superAdmin.role,
    organizationId,
    resourceType: "Invitation",
    resourceId: String(invitation._id),
    status: "SUCCESS",
    details: {
      invitationId: invitation._id,
      invitedEmail,
      invitedRole,
      expiresAt,
      expiresInMinutes,
      source: "TERMINAL_CLI",
    },
  });

  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:8098";
  console.log("\n====================================================");
  console.log("  ✅ UNIQUE ADMIN INVITATION CODE GENERATED");
  console.log("====================================================");
  console.log(`  Invite Code   : ${code}`);
  console.log(`  Invited Email : ${invitedEmail}`);
  console.log(`  Admin Role    : ${invitedRole}`);
  if (organizationId) console.log(`  Organization  : ${organizationId}`);
  console.log(`  Time Limit    : ${expiresInMinutes} minute(s)`);
  console.log(`  Expires At    : ${expiresAt.toISOString()} (${expiresAt.toLocaleString()})`);
  console.log(`  Generated By  : ${superAdmin.email} (${superAdmin.role})`);
  console.log(`  Join URL      : ${frontendUrl}/invite`);
  console.log("====================================================\n");
}

async function runResetFlow(promptInput, superAdmin, cliArgs) {
  const emailRaw = cliArgs.email || (await promptInput("Target Admin Email to Reset Password: "));
  const targetEmail = String(emailRaw || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    throw new Error("Please provide a valid admin email address.");
  }

  const targetAdmin = await User.findOne({ email: targetEmail }).lean();
  if (!targetAdmin || !isAdminRole(targetAdmin.role)) {
    throw new Error(`No admin account found for '${targetEmail}'.`);
  }
  if (!targetAdmin.isActive || targetAdmin.accountStatus === "SUSPENDED" || targetAdmin.accountStatus === "REJECTED") {
    throw new Error(`Admin account '${targetEmail}' is suspended or inactive.`);
  }

  const ttlRaw =
    cliArgs.ttl ||
    (await promptInput("Time limit to reset password (e.g. 15m, 30m, 2h) [30m]: "));
  const { expiresAt, expiresInMinutes } = resolveExpiryLimit(
    { expiresIn: String(ttlRaw || "").trim() || "30m" },
    30 * 60 * 1000
  );

  // Supersede any previous pending password reset code for this admin
  await Invitation.updateMany(
    { invitedEmail: targetEmail, purpose: "ADMIN_PASSWORD_RESET", status: "PENDING" },
    { $set: { status: "REVOKED", revokedAt: new Date() } }
  );

  const { code, codeHash } = await generateUniqueCode("FFR");
  const resetRecord = await Invitation.create({
    codeHash,
    purpose: "ADMIN_PASSWORD_RESET",
    targetUserId: targetAdmin._id,
    invitedEmail: targetEmail,
    invitedRole: targetAdmin.role,
    organizationId: targetAdmin.organizationId,
    invitedBy: superAdmin._id,
    expiresAt,
    expiresInMinutes,
    status: "PENDING",
  });

  await AuditLog.create({
    action: "ADMIN_PASSWORD_RESET_CODE_CREATED",
    actorUserId: superAdmin._id,
    targetUserId: targetAdmin._id,
    userId: superAdmin._id,
    userEmail: superAdmin.email,
    userRole: superAdmin.role,
    organizationId: targetAdmin.organizationId,
    resourceType: "Invitation",
    resourceId: String(resetRecord._id),
    status: "SUCCESS",
    details: {
      resetCodeId: resetRecord._id,
      targetEmail,
      targetRole: targetAdmin.role,
      expiresAt,
      expiresInMinutes,
      source: "TERMINAL_CLI",
    },
  });

  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:8098";
  console.log("\n====================================================");
  console.log("  ✅ UNIQUE ADMIN PASSWORD RESET CODE GENERATED");
  console.log("====================================================");
  console.log(`  Reset Code    : ${code}`);
  console.log(`  Admin Email   : ${targetEmail}`);
  console.log(`  Admin Role    : ${targetAdmin.role}`);
  console.log(`  Time Limit    : ${expiresInMinutes} minute(s)`);
  console.log(`  Expires At    : ${expiresAt.toISOString()} (${expiresAt.toLocaleString()})`);
  console.log(`  Generated By  : ${superAdmin.email} (${superAdmin.role})`);
  console.log(`  Web Reset URL : ${frontendUrl}/reset-password`);
  console.log("  CLI Redeem    : npm run admin:reset-password");
  console.log("====================================================\n");
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2));
  const { promptInput, close } = createPromptSession();
  let exitCode = 0;

  try {
    const mongoUri = process.env.MONGODB_URI || "mongodb://localhost:27017/farm_fusion";
    await mongoose.connect(mongoUri);

    console.log("\n====================================================");
    console.log("  FARM FUSION — SUPER ADMIN CODE GENERATOR (CLI)");
    console.log("  Restricted strictly to BUILDER_ADMIN (Super Admin)");
    console.log("====================================================\n");

    const superAdmin = await authenticateSuperAdmin(promptInput, cliArgs["super-email"]);

    let mode = (cliArgs.mode || "").toLowerCase().trim();
    if (!mode) {
      console.log("\nSelect Action:");
      console.log("  [1] Invite New Admin (BUILDER_ADMIN / CLIENT_ADMIN)");
      console.log("  [2] Reset Existing Admin Password");
      const choice = (await promptInput("Choice [1/2]: ")).trim();
      mode = choice === "2" ? "reset" : choice === "1" ? "invite" : "";
    }

    if (mode === "invite") {
      await runInviteFlow(promptInput, superAdmin, cliArgs);
    } else if (mode === "reset") {
      await runResetFlow(promptInput, superAdmin, cliArgs);
    } else {
      throw new Error("Invalid mode. Choose 'invite' (1) or 'reset' (2).");
    }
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

main();
