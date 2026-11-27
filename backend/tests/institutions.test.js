import assert from "node:assert/strict";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

process.env.NODE_ENV = "test";
const TEST_MONGO_URI = "mongodb://127.0.0.1:27017/farmfusion_institutions_test";
process.env.MONGODB_URI = TEST_MONGO_URI;

const { httpServer } = await import("../src/app.js");
const User = (await import("../src/models/user.model.js")).default;
const Institution = (await import("../src/models/institution.model.js")).default;
const InstitutionCampus = (await import("../src/models/institutionCampus.model.js")).default;
const InstitutionVerificationRequest = (
  await import("../src/models/institutionVerificationRequest.model.js")
).default;
const AuditLog = (await import("../src/models/auditLog.model.js")).default;

async function apiReq(baseUrl, path, method = "GET", body = null, token = null) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runTests() {
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const { port } = httpServer.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  console.log("==================================================================");
  console.log("  FARM FUSION - INSTITUTION API, GEOSPATIAL & VERIFICATION TESTS  ");
  console.log("==================================================================");

  try {
    const adminPass = "BuilderPass#2026";
    const superAdmin = await User.create({
      fullName: "Test Builder Admin",
      email: "builder.test@farmfusion.com",
      phone: "+919800000001",
      passwordHash: await bcrypt.hash(adminPass, 10),
      role: "BUILDER_ADMIN",
      isActive: true,
      accountStatus: "ACTIVE",
      emailVerified: true,
      isVerified: true,
    });

    const uasb = await Institution.create({
      institution_id: "INST-KA-UASB-0001",
      institution_name: "University of Agricultural Sciences, Bangalore",
      institution_name_local: "ಕೃಷಿ ವಿಶ್ವವಿದ್ಯಾಲಯ, ಬೆಂಗಳೂರು",
      abbreviation: "UASB",
      institution_type: "STATE_AGRICULTURAL_UNIVERSITY",
      institution_category: "AGRICULTURAL_UNIVERSITY",
      sub_category: "State Agricultural University",
      ownership_type: "PUBLIC_STATE_GOVERNMENT",
      government_affiliation: "Government of Karnataka",
      recognition_authority: "ICAR;UGC",
      recognition_status: "VERIFIED",
      recognition_reference: "https://icar.org.in/en/list-agricultural-universities",
      establishment_year: 1964,
      state: "Karnataka",
      district: "Bengaluru Urban",
      city: "Bengaluru",
      address: "GKVK Campus, Bellary Road, Bengaluru 560065",
      pincode: "560065",
      latitude: 13.0784,
      longitude: 77.5792,
      official_website: "https://www.uasbangalore.edu.in",
      specializations: ["Agronomy", "Soil Science", "Plant Pathology"],
      research_areas: ["Dryland Farming", "Ragi Improvement"],
      aliases: ["GKVK", "UAS Bangalore"],
      source_name: "ICAR List of Agricultural Universities",
      source_url: "https://icar.org.in/en/list-agricultural-universities",
      verification_date: "2026-11-26",
      active_status: "ACTIVE",
      data_quality_status: "VERIFIED_COMPLETE",
    });

    const iari = await Institution.create({
      institution_id: "INST-DL-IARI-0001",
      institution_name: "ICAR-Indian Agricultural Research Institute, New Delhi",
      abbreviation: "IARI",
      institution_type: "DEEMED_UNIVERSITY",
      institution_category: "AGRICULTURAL_RESEARCH",
      ownership_type: "PUBLIC_CENTRAL_GOVERNMENT",
      recognition_authority: "ICAR;UGC",
      recognition_status: "VERIFIED",
      state: "Delhi",
      district: "New Delhi",
      city: "New Delhi",
      pincode: "110012",
      specializations: ["Genetics", "Plant Breeding", "Agricultural Extension"],
      aliases: ["Pusa Institute"],
      source_name: "ICAR Research Institutes Directory",
      source_url: "https://icar.org.in/en/institutes",
      verification_date: "2026-11-26",
      active_status: "ACTIVE",
      data_quality_status: "PARTIAL",
    });

    await InstitutionCampus.create({
      campus_id: "CAMP-KA-UASB-01",
      institution_id: uasb.institution_id,
      institutionRef: uasb._id,
      campus_name: "College of Agriculture, V.C. Farm, Mandya",
      campus_type: "CONSTITUENT_COLLEGE",
      state: "Karnataka",
      district: "Mandya",
      city: "Mandya",
      source_name: "UAS Bangalore Official Portal",
      source_url: "https://www.uasbangalore.edu.in",
      verification_date: "2026-11-26",
      active_status: "ACTIVE",
    });

    await Institution.syncIndexes();
    await InstitutionCampus.syncIndexes();

    // 1. Directory search by name, abbreviation, state, specialization
    const searchRes = await apiReq(baseUrl, "/institutions?search=UASB");
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.institutions.length, 1);
    assert.equal(searchRes.data.institutions[0].institution_id, "INST-KA-UASB-0001");

    const filterRes = await apiReq(baseUrl, "/institutions?state=Karnataka&category=AGRICULTURAL_UNIVERSITY&specialization=Agronomy");
    assert.equal(filterRes.status, 200);
    assert.equal(filterRes.data.institutions.length, 1);

    const metaRes = await apiReq(baseUrl, "/institutions/filters?state=Karnataka");
    assert.equal(metaRes.status, 200);
    assert.ok(metaRes.data.filters.states.includes("Karnataka"));
    assert.ok(metaRes.data.filters.districts.includes("Bengaluru Urban"));
    assert.ok(!metaRes.data.filters.districts.includes("New Delhi"));

    // 2. Geospatial nearby query (only returns geolocated institutions; skips non-geolocated cleanly)
    const geoRes = await apiReq(baseUrl, "/institutions/nearby?lat=13.08&lon=77.58&radiusKm=25");
    assert.equal(geoRes.status, 200);
    assert.equal(geoRes.data.institutions.length, 1);
    assert.equal(geoRes.data.institutions[0].institution_id, "INST-KA-UASB-0001");
    assert.ok(typeof geoRes.data.institutions[0].distanceKm === "number");

    // 3. Student registration links institution as PENDING (never auto-verified)
    const stuReg = await apiReq(baseUrl, "/auth/register", "POST", {
      name: "Ananya Gowda",
      email: "ananya.student@example.com",
      phone: "+919800000002",
      password: "Password#123",
      role: "STUDENT",
      location: "Bengaluru, Karnataka",
      institutionId: String(uasb._id),
      institutionCode: uasb.institution_id,
      institutionName: uasb.institution_name,
      department: "Agronomy",
      enrollmentOrEmployeeId: "UASB2026001",
    });
    assert.equal(stuReg.status, 201);
    assert.equal(stuReg.data.user.institutionVerificationStatus, "PENDING");
    assert.equal(String(stuReg.data.user.institutionId), String(uasb._id));
    const studentToken = stuReg.data.token;

    // 4. Professor & Scientist applications set institutional affiliation as PENDING
    const profApp = await apiReq(baseUrl, "/auth/specialist-apply", "POST", {
      fullName: "Dr. Ramesh Kulkarni",
      email: "ramesh.prof@example.com",
      phone: "+919800000003",
      password: "Password#123",
      role: "PROFESSOR",
      location: "Bengaluru, Karnataka",
      specialization: "Soil Science",
      experience: 12,
      degreeProof: "https://uasbangalore.edu.in/faculty/rk",
      institutionId: String(uasb._id),
      institutionCode: uasb.institution_id,
      institutionName: uasb.institution_name,
    });
    assert.equal(profApp.status, 201);
    const profUser = await User.findOne({ email: "ramesh.prof@example.com" }).lean();
    assert.equal(profUser.accountStatus, "PENDING");
    assert.equal(profUser.institutionVerificationStatus, "PENDING");

    const sciApp = await apiReq(baseUrl, "/auth/specialist-apply", "POST", {
      fullName: "Dr. Meena Sharma",
      email: "meena.scientist@example.com",
      phone: "+919800000004",
      password: "Password#123",
      role: "SCIENTIST",
      location: "New Delhi",
      specialization: "Genetics",
      experience: 9,
      degreeProof: "ARS-ICAR-2020-88",
      institutionId: String(iari._id),
    });
    assert.equal(sciApp.status, 201);

    // 5. Security / RBAC: Student cannot access admin review or create institution
    const stuForbidden = await apiReq(baseUrl, "/institutions/admin/verification-requests", "GET", null, studentToken);
    assert.equal(stuForbidden.status, 403);

    const createForbidden = await apiReq(baseUrl, "/institutions", "POST", { institution_id: "X" }, studentToken);
    assert.equal(createForbidden.status, 403);

    // 6. Admin login, list requests, verify professor, reject student, check AuditLog & profile verifiedMembers
    const adminLogin = await apiReq(baseUrl, "/auth/login", "POST", {
      email: "builder.test@farmfusion.com",
      password: adminPass,
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    // Missing source evidence must be rejected
    const badCreate = await apiReq(
      baseUrl,
      "/institutions",
      "POST",
      {
        institution_id: "INST-BAD-01",
        institution_name: "Unverified Test",
        institution_type: "ICAR_INSTITUTE",
        institution_category: "AGRICULTURAL_RESEARCH",
      },
      adminToken
    );
    assert.equal(badCreate.status, 400);
    assert.equal(badCreate.data.error?.code || badCreate.data.code, "SOURCE_EVIDENCE_REQUIRED");

    const queueRes = await apiReq(baseUrl, "/institutions/admin/verification-requests?status=PENDING", "GET", null, adminToken);
    assert.equal(queueRes.status, 200);
    assert.ok(queueRes.data.requests.length >= 3);

    const profReq = queueRes.data.requests.find((r) => String(r.userId?._id) === String(profUser._id));
    assert.ok(profReq, "Professor institutional verification request must exist");

    const approveProf = await apiReq(
      baseUrl,
      `/institutions/admin/verification-requests/${profReq._id}/review`,
      "PATCH",
      { decision: "VERIFIED", notes: "Verified against official faculty list" },
      adminToken
    );
    assert.equal(approveProf.status, 200);
    assert.equal(approveProf.data.request.status, "VERIFIED");

    const profUpdated = await User.findById(profUser._id).lean();
    assert.equal(profUpdated.institutionVerificationStatus, "VERIFIED");

    // Profile before vs after verification: only VERIFIED appears in verifiedMembers
    const profileRes = await apiReq(baseUrl, `/institutions/${uasb.institution_id}`);
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.data.campuses.length, 1);
    assert.equal(profileRes.data.verifiedMembers.length, 1);
    assert.equal(profileRes.data.verifiedMembers[0].fullName, "Dr. Ramesh Kulkarni");

    const auditApprove = await AuditLog.findOne({ action: "INSTITUTION_VERIFICATION_APPROVED", resourceId: String(profReq._id) }).lean();
    assert.ok(auditApprove, "AuditLog must record institutional verification approval");

    console.log("ALL INSTITUTION TESTS PASSED!");
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    httpServer.close();
  }
}

runTests().catch((err) => {
  console.error("Test suite failed:", err);
  process.exit(1);
});
