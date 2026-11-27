import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import mongoose from "mongoose";

process.env.NODE_ENV = "test";
const TEST_MONGO_URI = "mongodb://localhost:27017/farmfusion_onboarding_sec_test";
process.env.MONGODB_URI = TEST_MONGO_URI;

const { httpServer } = await import("../src/app.js");
const User = (await import("../src/models/user.model.js")).default;
const Invitation = (await import("../src/models/invitation.model.js")).default;
const AuditLog = (await import("../src/models/auditLog.model.js")).default;

function runCliBootstrap(inputs, scriptPath = "scripts/createSuperAdmin.js") {
  return new Promise((resolve) => {
    const child = spawn("node", [scriptPath], {
      cwd: process.cwd(),
      env: { ...process.env, MONGODB_URI: TEST_MONGO_URI },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let idx = 0;
    const prompts = [
      "Full Name:",
      "Email Address:",
      "Phone Number",
      "Password (",
      "Confirm Password:",
    ];
    child.stdout.on("data", (d) => {
      const chunk = d.toString();
      stdout += chunk;
      while (idx < inputs.length && stdout.includes(prompts[idx])) {
        child.stdin.write(inputs[idx] + "\n");
        idx += 1;
        if (idx === inputs.length) {
          child.stdin.end();
        }
      }
    });
    child.stderr.on("data", (d) => (stderr += d.toString()));
    if (inputs.length === 0) {
      child.stdin.end();
    }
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
  console.log(" 🔐 7-ROLE ONBOARDING & OWASP ACCESS CONTROL VERIFICATION SUITE");
  console.log("==================================================================");

  try {
    // 1. CLI Builder Admin bootstrap (`createSuperAdmin.js`) & 2nd execution SECURITY BLOCK (`createBuilderAdmin.js`)
    const cli1 = await runCliBootstrap(
      [
        "Primary Builder Admin",
        "builder1@farmfusion.com",
        "+919000000001",
        "BuilderStrongPass#2026",
        "BuilderStrongPass#2026",
      ],
      "scripts/createSuperAdmin.js"
    );
    assert.equal(cli1.code, 0, `CLI #1 failed: ${cli1.stderr}\n${cli1.stdout}`);
    assert.match(cli1.stdout, /BUILDER_ADMIN BOOTSTRAP SUCCESSFUL/);

    const cli2 = await runCliBootstrap([], "scripts/createBuilderAdmin.js");
    assert.notEqual(cli2.code, 0, "2nd CLI execution must fail");
    assert.match(cli2.stderr, /SECURITY BLOCK/);

    const baAudit = await AuditLog.findOne({ action: "BUILDER_ADMIN_BOOTSTRAPPED" }).lean();
    assert.ok(baAudit, "BUILDER_ADMIN_BOOTSTRAPPED audit log must exist");
    console.log("✅ 1. Builder Admin CLI bootstrap + 2nd-run SECURITY BLOCK passed");

    // Verify passwordHash is never returned by default query
    const hiddenCheck = await User.findOne({ email: "builder1@farmfusion.com" }).lean();
    assert.equal(hiddenCheck.passwordHash, undefined, "passwordHash must have select: false");

    // Login as Builder Admin #1
    const baLogin = await req(baseUrl, "/auth/login", "POST", {
      email: "builder1@farmfusion.com",
      password: "BuilderStrongPass#2026",
    });
    assert.equal(baLogin.status, 200);
    assert.equal(baLogin.data.user.passwordHash, undefined);
    const baToken = baLogin.data.token;

    // 2. 2nd Builder Admin via cryptographic invite (FF-XXXX-XXXX-XX)
    const ba2Invite = await req(
      baseUrl,
      "/auth/invitations/generate",
      "POST",
      { invitedEmail: "builder2@farmfusion.com", invitedRole: "BUILDER_ADMIN" },
      baToken
    );
    assert.equal(ba2Invite.status, 201);
    const ba2Code = ba2Invite.data.data.code;
    assert.match(ba2Code, /^FF-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2}$/);

    // Verify raw code is not stored in MongoDB
    const invDoc = await Invitation.findById(ba2Invite.data.data.invitationId).lean();
    assert.ok(invDoc.codeHash && invDoc.codeHash !== ba2Code);

    const ba2Accept = await req(baseUrl, "/auth/invitations/accept", "POST", {
      code: ba2Code,
      email: "builder2@farmfusion.com",
      phone: "+919000000002",
      fullName: "Secondary Builder Admin",
      password: "SecondBuilder#2026!",
      role: "FARMER", // Attempt frontend role override; must be ignored
    });
    assert.equal(ba2Accept.status, 201);
    assert.equal(ba2Accept.data.user.role, "BUILDER_ADMIN");

    // Single-use replay check (rejected as already accepted / account exists)
    const replayAttempt = await req(baseUrl, "/auth/invitations/accept", "POST", {
      code: ba2Code,
      email: "builder2@farmfusion.com",
      phone: "+919000000002",
      password: "SecondBuilder#2026!",
    });
    assert.ok([400, 409].includes(replayAttempt.status), `Expected 400 or 409 on replay, got ${replayAttempt.status}`);
    const replayFreshEmail = await req(baseUrl, "/auth/invitations/accept", "POST", {
      code: ba2Code,
      email: "builder2_alt@farmfusion.com",
      phone: "+919000000099",
      password: "SecondBuilder#2026!",
    });
    assert.equal(replayFreshEmail.status, 400);
    console.log("✅ 2. 2nd Builder Admin FF-XXXX-XXXX-XX invite + single-use replay protection passed");

    // 3. Organizations & Client Admin binding + 403 elevation block
    const orgARes = await req(
      baseUrl,
      "/admin/organizations",
      "POST",
      { name: "Mandya Agri FPO", type: "FPO" },
      baToken
    );
    assert.equal(orgARes.status, 201);
    const orgAId = orgARes.data.organization._id;

    const orgBRes = await req(
      baseUrl,
      "/admin/organizations",
      "POST",
      { name: "UAS University", type: "UNIVERSITY" },
      baToken
    );
    assert.equal(orgBRes.status, 201);
    const orgBId = orgBRes.data.organization._id;

    // CLIENT_ADMIN invite without organizationId must fail
    const caNoOrg = await req(
      baseUrl,
      "/auth/invitations/generate",
      "POST",
      { invitedEmail: "ca-noorg@fpo.org", invitedRole: "CLIENT_ADMIN" },
      baToken
    );
    assert.equal(caNoOrg.status, 400);

    // CLIENT_ADMIN invite bound to Org A succeeds
    const caInvite = await req(
      baseUrl,
      "/auth/invitations/generate",
      "POST",
      { invitedEmail: "ca1@fpo.org", invitedRole: "CLIENT_ADMIN", organizationId: orgAId },
      baToken
    );
    assert.equal(caInvite.status, 201);

    const caAccept = await req(baseUrl, "/auth/invitations/accept", "POST", {
      code: caInvite.data.data.code,
      email: "ca1@fpo.org",
      phone: "+919000000003",
      fullName: "FPO Client Admin",
      password: "ClientAdmin#2026",
    });
    assert.equal(caAccept.status, 201);
    assert.equal(caAccept.data.user.role, "CLIENT_ADMIN");
    assert.equal(String(caAccept.data.user.organizationId), String(orgAId));
    const caToken = caAccept.data.token;

    // CLIENT_ADMIN trying to invite BUILDER_ADMIN -> 403
    const caEscalate = await req(
      baseUrl,
      "/auth/invitations/generate",
      "POST",
      { invitedEmail: "rogue@evil.com", invitedRole: "BUILDER_ADMIN" },
      caToken
    );
    assert.equal(caEscalate.status, 403);
    console.log("✅ 3. Client Admin org binding + BUILDER_ADMIN escalation block (403) passed");

    // 4. Public Registration:
    // - FARMER: no invite required, phone required, email optional (can also login with phone)
    // - STUDENT: both email and phone required
    // - Privileged role -> 403 + AuditLog
    const weakPwReg = await req(baseUrl, "/auth/register", "POST", {
      fullName: "Weak Pass Farmer",
      phone: "+919000000010",
      password: "password123",
      role: "FARMER",
    });
    assert.equal(weakPwReg.status, 400);

    // Farmer missing phone must fail
    const farmerNoPhone = await req(baseUrl, "/auth/register", "POST", {
      fullName: "No Phone Farmer",
      email: "nophone@farm.com",
      password: "GreenHarvestPassphrase#26",
      role: "FARMER",
    });
    assert.equal(farmerNoPhone.status, 400);

    // Two Farmers without email (phone-only) both succeed and can login by phone
    const farmerPhoneOnly1 = await req(baseUrl, "/auth/register", "POST", {
      fullName: "Phone Only Farmer 1",
      phone: "+91 98450 11111",
      password: "GreenHarvestPassphrase#26",
      role: "FARMER",
    });
    assert.equal(farmerPhoneOnly1.status, 201);
    assert.equal(farmerPhoneOnly1.data.user.role, "FARMER");
    assert.equal(farmerPhoneOnly1.data.user.email, "");
    const farmerToken = farmerPhoneOnly1.data.token;

    const farmerPhoneOnly2 = await req(baseUrl, "/auth/register", "POST", {
      fullName: "Phone Only Farmer 2",
      phone: "9845022222",
      password: "GreenHarvestPassphrase#26",
      role: "FARMER",
    });
    assert.equal(farmerPhoneOnly2.status, 201);

    const farmerPhoneLogin = await req(baseUrl, "/auth/login", "POST", {
      identifier: "+919845011111",
      password: "GreenHarvestPassphrase#26",
    });
    assert.equal(farmerPhoneLogin.status, 200);
    assert.equal(farmerPhoneLogin.data.user.role, "FARMER");

    // Student missing phone or missing email must fail; both present succeeds
    const studentNoPhone = await req(baseUrl, "/auth/register", "POST", {
      fullName: "Student Missing Phone",
      email: "student.nophone@uas.edu",
      password: "GreenHarvestPassphrase#26",
      role: "STUDENT",
    });
    assert.equal(studentNoPhone.status, 400);

    const studentNoEmail = await req(baseUrl, "/auth/register", "POST", {
      fullName: "Student Missing Email",
      phone: "9845033333",
      password: "GreenHarvestPassphrase#26",
      role: "STUDENT",
    });
    assert.equal(studentNoEmail.status, 400);

    const studentBoth = await req(baseUrl, "/auth/register", "POST", {
      fullName: "Student Valid",
      email: "student.valid@uas.edu",
      phone: "9845044444",
      password: "GreenHarvestPassphrase#26",
      role: "STUDENT",
    });
    assert.equal(studentBoth.status, 201);

    const privAttempt = await req(baseUrl, "/auth/register", "POST", {
      fullName: "Fake Admin",
      email: "fakeadmin@farm.com",
      phone: "9845055555",
      password: "GreenHarvestPassphrase#26",
      role: "CLIENT_ADMIN",
    });
    assert.equal(privAttempt.status, 403);
    const blockedAudit = await AuditLog.findOne({
      action: "BLOCKED_PRIVILEGED_PUBLIC_REGISTRATION",
      userEmail: "fakeadmin@farm.com",
    }).lean();
    assert.ok(blockedAudit, "BLOCKED_PRIVILEGED_PUBLIC_REGISTRATION audit log must exist");
    console.log("✅ 4. Farmer phone-only / Student email+phone / password policy / 403 audit alert passed");

    // 5. Specialist Application (Path B) -> PENDING lock -> Admin Verify -> Unlocked + Org Isolation
    const expertMissingPhone = await req(baseUrl, "/auth/specialist-apply", "POST", {
      fullName: "Dr. No Phone",
      email: "nophone.expert@uas.edu",
      password: "ExpertCredential#2026",
      role: "EXPERT",
      specialization: "Plant Pathology",
      experience: 8,
      degreeProof: "ICAR-PATH-2026-990",
    });
    assert.equal(expertMissingPhone.status, 400);

    const expertApply = await req(baseUrl, "/auth/specialist-apply", "POST", {
      fullName: "Dr. Pending Specialist",
      email: "pending.expert@uas.edu",
      phone: "+919845066666",
      password: "ExpertCredential#2026",
      role: "EXPERT",
      specialization: "Plant Pathology",
      experience: 8,
      degreeProof: "ICAR-PATH-2026-991",
      organizationId: orgBId,
    });
    assert.equal(expertApply.status, 201);
    assert.equal(expertApply.data.user.expertVerificationStatus, "PENDING");
    const pendingExpertId = expertApply.data.user._id;

    // Booking PENDING expert must fail with 403
    const bookPending = await req(
      baseUrl,
      "/consultations/appointments",
      "POST",
      {
        expertId: pendingExpertId,
        title: "Tomato Leaf Blight Review",
        scheduledAt: new Date(Date.now() + 86400000).toISOString(),
      },
      farmerToken
    );
    assert.equal(bookPending.status, 403);

    // CLIENT_ADMIN from Org A trying to verify Org B specialist -> 403 ORG_BOUNDARY_VIOLATION
    const crossOrgVerify = await req(
      baseUrl,
      `/admin/users/${pendingExpertId}/verify`,
      "PATCH",
      { decision: "VERIFIED" },
      caToken
    );
    assert.equal(crossOrgVerify.status, 403);

    // BUILDER_ADMIN verifies specialist -> 200 & AuditLog EXPERT_VERIFIED
    const baVerify = await req(
      baseUrl,
      `/admin/users/${pendingExpertId}/verify`,
      "PATCH",
      { decision: "VERIFIED", notes: "Verified ICAR registration" },
      baToken
    );
    assert.equal(baVerify.status, 200);
    assert.equal(baVerify.data.data.status, "VERIFIED");

    const verifiedAudit = await AuditLog.findOne({
      action: "EXPERT_VERIFIED",
      targetUserId: pendingExpertId,
    }).lean();
    assert.ok(verifiedAudit, "EXPERT_VERIFIED audit log must exist");

    // Now booking the verified expert succeeds
    const bookVerified = await req(
      baseUrl,
      "/consultations/appointments",
      "POST",
      {
        expertId: pendingExpertId,
        title: "Tomato Leaf Blight Review",
        scheduledAt: new Date(Date.now() + 86400000).toISOString(),
      },
      farmerToken
    );
    assert.equal(bookVerified.status, 201);
    console.log("✅ 5. Specialist PENDING lock, org isolation (403), and admin /verify passed");

    // 6. Invite Revocation & Brute-force 5-attempt lockout
    const profInvite = await req(
      baseUrl,
      "/auth/invitations/generate",
      "POST",
      { invitedEmail: "prof1@uas.edu", invitedRole: "PROFESSOR", organizationId: orgBId },
      baToken
    );
    assert.equal(profInvite.status, 201);

    // Revoke via admin endpoint
    const revokeRes = await req(
      baseUrl,
      `/admin/invitations/${profInvite.data.data.invitationId}/revoke`,
      "PATCH",
      {},
      baToken
    );
    assert.equal(revokeRes.status, 200);
    const revokedAudit = await AuditLog.findOne({
      action: "INVITATION_REVOKED",
      resourceId: String(profInvite.data.data.invitationId),
    }).lean();
    assert.ok(revokedAudit);

    // Brute force 5 failed guesses revokes invitation automatically
    const sciInvite = await req(
      baseUrl,
      "/auth/invitations/generate",
      "POST",
      { invitedEmail: "sci1@uas.edu", invitedRole: "SCIENTIST", organizationId: orgBId },
      baToken
    );
    assert.equal(sciInvite.status, 201);

    for (let i = 1; i <= 5; i++) {
      const guessRes = await req(
        baseUrl,
        "/auth/invitations/accept",
        "POST",
        {
          code: "FF-2222-3333-44",
          email: "sci1@uas.edu",
          phone: "+919000000088",
          password: "ValidPassphrase#2026",
        },
        null,
        { "x-forwarded-for": `10.0.0.${i}` }
      );
      assert.equal(guessRes.status, 400);
    }

    const lockedInv = await Invitation.findById(sciInvite.data.data.invitationId).lean();
    assert.equal(lockedInv.status, "REVOKED", "5 failed attempts must auto-revoke invitation");
    console.log("✅ 6. Admin invite revocation & 5-guess brute-force auto-revocation passed");

    console.log("\n🎉 ALL 7-ROLE ONBOARDING & SECURITY VERIFICATIONS PASSED!");
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await new Promise((resolve) => httpServer.close(resolve));
  }
}

runSuite().catch((err) => {
  console.error("❌ Security verification failed:", err);
  process.exit(1);
});
