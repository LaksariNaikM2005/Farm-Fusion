import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

process.env.NODE_ENV = "test";
const TEST_MONGO_URI = "mongodb://127.0.0.1:27017/farmfusion_admin_code_test";
process.env.MONGODB_URI = TEST_MONGO_URI;

const { httpServer } = await import("../src/app.js");
const User = (await import("../src/models/user.model.js")).default;
const Organization = (await import("../src/models/organization.model.js")).default;
const Invitation = (await import("../src/models/invitation.model.js")).default;
const AuditLog = (await import("../src/models/auditLog.model.js")).default;

function runCliScript(scriptPath, args, stdinLines) {
  return new Promise((resolve) => {
    const child = spawn("node", [scriptPath, ...args], {
      cwd: process.cwd(),
      env: { ...process.env, MONGODB_URI: TEST_MONGO_URI },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.stdin.write(stdinLines.join("\n") + "\n");
    child.stdin.end();
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

async function req(baseUrl, path, method = "GET", body = null, token = null, headersExtra = {}) {
  const headers = { "Content-Type": "application/json", ...headersExtra };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runSuite() {
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const { port } = httpServer.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  console.log("==================================================================");
  console.log(" 🔐 SUPER ADMIN INVITE & PASSWORD RESET CODE VERIFICATION SUITE");
  console.log("==================================================================");

  try {
    const superPass = "SuperAdminPass#2026";
    const clientPass = "ClientAdminPass#2026";

    const superAdmin = await User.create({
      fullName: "Primary Super Admin",
      email: "super@farmfusion.com",
      phone: "+919111111111",
      passwordHash: await bcrypt.hash(superPass, 10),
      role: "BUILDER_ADMIN",
      isActive: true,
      accountStatus: "ACTIVE",
      emailVerified: true,
    });

    const org = await Organization.create({
      name: "Karnataka Agri Board",
      type: "FPO",
      status: "ACTIVE",
      allowClientAdminInvites: true,
      createdBy: superAdmin._id,
    });

    const clientAdmin = await User.create({
      fullName: "Org Client Admin",
      email: "clientadmin@farmfusion.com",
      phone: "+919222222222",
      passwordHash: await bcrypt.hash(clientPass, 10),
      role: "CLIENT_ADMIN",
      organizationId: org._id,
      isActive: true,
      accountStatus: "ACTIVE",
      emailVerified: true,
    });

    // 1. CLI: Non-Super-Admin (CLIENT_ADMIN) MUST be blocked
    const nonSuperCli = await runCliScript(
      "scripts/generateAdminCode.js",
      ["--mode", "invite", "--email", "rogue@farmfusion.com", "--role", "BUILDER_ADMIN", "--ttl", "1h"],
      [clientAdmin.email, clientPass]
    );
    assert.notEqual(nonSuperCli.code, 0, "CLIENT_ADMIN CLI execution must be blocked");
    assert.match(nonSuperCli.stderr, /SECURITY BLOCK/);

    const blockedAudit = await AuditLog.findOne({ action: "ADMIN_CODE_GENERATION_BLOCKED" }).lean();
    assert.ok(blockedAudit, "Blocked CLI attempt must be logged to AuditLog");
    console.log("✅ 1. CLI strictly rejects non-Super-Admin (CLIENT_ADMIN)");

    // 2. CLI: Wrong Super Admin password MUST be blocked
    const wrongPassCli = await runCliScript(
      "scripts/generateAdminCode.js",
      ["--mode", "invite", "--email", "newadmin@farmfusion.com", "--role", "BUILDER_ADMIN", "--ttl", "1h"],
      [superAdmin.email, "WrongPassword#999"]
    );
    assert.notEqual(wrongPassCli.code, 0, "Wrong Super Admin password must fail");
    assert.match(wrongPassCli.stderr, /SECURITY BLOCK/);
    console.log("✅ 2. CLI rejects invalid Super Admin password");

    // 3. CLI: Super Admin generates unique time-limited invite codes for BUILDER_ADMIN and CLIENT_ADMIN
    const cliInviteBuilder = await runCliScript(
      "scripts/generateAdminCode.js",
      ["--mode", "invite", "--email", "newbuilder@farmfusion.com", "--role", "BUILDER_ADMIN", "--ttl", "2h"],
      [superAdmin.email, superPass]
    );
    assert.equal(cliInviteBuilder.code, 0, `CLI invite failed: ${cliInviteBuilder.stderr}\n${cliInviteBuilder.stdout}`);
    const matchCode1 = cliInviteBuilder.stdout.match(/Invite Code\s*:\s*(FF-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2})/);
    assert.ok(matchCode1, `Expected FF-XXXX-XXXX-XX invite code in stdout:\n${cliInviteBuilder.stdout}`);
    const builderInviteCode = matchCode1[1];

    const cliInviteClient = await runCliScript(
      "scripts/generateAdminCode.js",
      ["--mode", "invite", "--email", "newclient@farmfusion.com", "--role", "CLIENT_ADMIN", "--org", String(org._id), "--ttl", "30m"],
      [superAdmin.email, superPass]
    );
    assert.equal(cliInviteClient.code, 0, `CLI client invite failed: ${cliInviteClient.stderr}`);
    const matchCode2 = cliInviteClient.stdout.match(/Invite Code\s*:\s*(FF-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2})/);
    assert.ok(matchCode2);
    const clientInviteCode = matchCode2[1];
    assert.notEqual(builderInviteCode, clientInviteCode, "Generated invite codes must be unique");

    const clientInvDoc = await Invitation.findOne({ invitedEmail: "newclient@farmfusion.com" }).lean();
    assert.equal(clientInvDoc.expiresInMinutes, 30, "Time limit of 30m must be recorded");

    // Redeem BUILDER_ADMIN invite before expiry
    const newBuilderPass = "NewBuilderPass#2026";
    const redeemBuilder = await req(baseUrl, "/auth/invitations/accept", "POST", {
      code: builderInviteCode,
      email: "newbuilder@farmfusion.com",
      phone: "+919333333333",
      fullName: "Invited Super Admin",
      password: newBuilderPass,
    });
    assert.equal(redeemBuilder.status, 201);
    assert.equal(redeemBuilder.data.user.role, "BUILDER_ADMIN");

    // Expired invite code MUST be rejected
    await Invitation.updateOne(
      { invitedEmail: "newclient@farmfusion.com" },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const expiredRedeem = await req(baseUrl, "/auth/invitations/accept", "POST", {
      code: clientInviteCode,
      email: "newclient@farmfusion.com",
      phone: "+919444444444",
      fullName: "Late Client Admin",
      password: "ClientPassword#2026",
    });
    assert.equal(expiredRedeem.status, 400, "Expired invite code must be rejected");
    console.log("✅ 3. Unique CLI invite codes, redemption, and time-limit expiration passed");

    // 4. API RBAC: CLIENT_ADMIN cannot invite CLIENT_ADMIN or BUILDER_ADMIN or generate reset codes
    const caLogin = await req(baseUrl, "/auth/login", "POST", {
      email: clientAdmin.email,
      password: clientPass,
    });
    assert.equal(caLogin.status, 200);
    const caToken = caLogin.data.token;

    const caInviteAdmin = await req(
      baseUrl,
      "/auth/invitations/generate",
      "POST",
      { invitedEmail: "anotherca@farmfusion.com", invitedRole: "CLIENT_ADMIN", organizationId: String(org._id), expiresIn: "1h" },
      caToken
    );
    assert.equal(caInviteAdmin.status, 403, "CLIENT_ADMIN must not be allowed to invite CLIENT_ADMIN");

    const caResetReq = await req(
      baseUrl,
      "/auth/admin/password-reset/generate",
      "POST",
      { targetEmail: superAdmin.email, expiresIn: "15m" },
      caToken
    );
    assert.equal(caResetReq.status, 403, "CLIENT_ADMIN must not be allowed to generate admin password reset code");
    console.log("✅ 4. API strictly restricts admin invites and password reset codes to BUILDER_ADMIN");

    // 5. CLI: Super Admin generates unique time-limited Admin Password Reset Code & confirm via API
    const cliReset = await runCliScript(
      "scripts/generateAdminCode.js",
      ["--mode", "reset", "--email", clientAdmin.email, "--ttl", "15m"],
      [superAdmin.email, superPass]
    );
    assert.equal(cliReset.code, 0, `CLI reset code failed: ${cliReset.stderr}\n${cliReset.stdout}`);
    const resetMatch = cliReset.stdout.match(/Reset Code\s*:\s*(FFR-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2})/);
    assert.ok(resetMatch, `Expected FFR-XXXX-XXXX-XX reset code in stdout:\n${cliReset.stdout}`);
    const resetCode1 = resetMatch[1];

    // Confirm reset via API
    const newClientPass = "ResetClientPass#2026";
    const confirmReset = await req(baseUrl, "/auth/admin/password-reset/confirm", "POST", {
      code: resetCode1,
      email: clientAdmin.email,
      newPassword: newClientPass,
    });
    assert.equal(confirmReset.status, 200);

    // Old password rejected, new password succeeds, replay rejected
    const oldLogin = await req(baseUrl, "/auth/login", "POST", { email: clientAdmin.email, password: clientPass });
    assert.equal(oldLogin.status, 401);
    const newLogin = await req(baseUrl, "/auth/login", "POST", { email: clientAdmin.email, password: newClientPass });
    assert.equal(newLogin.status, 200);
    const replayReset = await req(baseUrl, "/auth/admin/password-reset/confirm", "POST", {
      code: resetCode1,
      email: clientAdmin.email,
      newPassword: "AnotherPassword#2026",
    });
    assert.equal(replayReset.status, 400);
    console.log("✅ 5. CLI password reset code generation, API confirmation, and replay protection passed");

    // 6. API: Super Admin generates reset code -> expired reset rejected -> CLI resetAdminPassword.js succeeds
    const baLogin = await req(baseUrl, "/auth/login", "POST", { email: superAdmin.email, password: superPass });
    const baToken = baLogin.data.token;

    const apiResetGen1 = await req(
      baseUrl,
      "/auth/admin/password-reset/generate",
      "POST",
      { targetEmail: "newbuilder@farmfusion.com", expiresIn: "10m" },
      baToken
    );
    assert.equal(apiResetGen1.status, 201);
    const apiResetCode1 = apiResetGen1.data.data.code;
    assert.notEqual(apiResetCode1, resetCode1);

    // Expire it and verify rejection
    await Invitation.updateOne(
      { _id: apiResetGen1.data.data.resetCodeId },
      { $set: { expiresAt: new Date(Date.now() - 5000) } }
    );
    const expiredResetConfirm = await req(baseUrl, "/auth/admin/password-reset/confirm", "POST", {
      code: apiResetCode1,
      email: "newbuilder@farmfusion.com",
      newPassword: "FreshBuilderPass#2026",
    });
    assert.equal(expiredResetConfirm.status, 400);

    // Generate a fresh reset code via API and redeem via CLI `scripts/resetAdminPassword.js`
    const apiResetGen2 = await req(
      baseUrl,
      "/auth/admin/password-reset/generate",
      "POST",
      { targetEmail: "newbuilder@farmfusion.com", expiresIn: "15m" },
      baToken
    );
    assert.equal(apiResetGen2.status, 201);
    const apiResetCode2 = apiResetGen2.data.data.code;

    const cliRedeemReset = await runCliScript(
      "scripts/resetAdminPassword.js",
      [],
      [apiResetCode2, "newbuilder@farmfusion.com", "FreshBuilderPass#2026", "FreshBuilderPass#2026"]
    );
    assert.equal(cliRedeemReset.code, 0, `CLI redeem reset failed: ${cliRedeemReset.stderr}\n${cliRedeemReset.stdout}`);

    const loginAfterCliReset = await req(baseUrl, "/auth/login", "POST", {
      email: "newbuilder@farmfusion.com",
      password: "FreshBuilderPass#2026",
    });
    assert.equal(loginAfterCliReset.status, 200);
    console.log("✅ 6. Expired reset rejection + CLI resetAdminPassword.js verification passed");

    // 7. Brute-force 5-attempt lockout auto-revokes reset code
    const apiResetGen3 = await req(
      baseUrl,
      "/auth/admin/password-reset/generate",
      "POST",
      { targetEmail: "newbuilder@farmfusion.com", expiresIn: "15m" },
      baToken
    );
    assert.equal(apiResetGen3.status, 201);

    for (let i = 1; i <= 5; i++) {
      const badGuess = await req(
        baseUrl,
        "/auth/admin/password-reset/confirm",
        "POST",
        {
          code: "FFR-2222-3333-44",
          email: "newbuilder@farmfusion.com",
          newPassword: "ValidStrongPass#2026",
        },
        null,
        { "x-forwarded-for": `10.0.1.${i}` }
      );
      assert.equal(badGuess.status, 400);
    }

    const revokedReset = await Invitation.findById(apiResetGen3.data.data.resetCodeId).lean();
    assert.equal(revokedReset.status, "REVOKED", "5 failed guesses must auto-revoke reset code");
    console.log("✅ 7. Brute-force 5-guess auto-revocation for reset code passed");

    console.log("\n🎉 ALL SUPER ADMIN INVITE & PASSWORD RESET CODE VERIFICATIONS PASSED!");
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await new Promise((resolve) => httpServer.close(resolve));
  }
}

runSuite().catch((err) => {
  console.error("❌ Admin code verification failed:", err);
  process.exit(1);
});
