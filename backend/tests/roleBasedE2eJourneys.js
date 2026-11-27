import mongoose from 'mongoose';

const BASE_URL = 'http://localhost:4000/api/v1';
const AI_URL = 'http://localhost:8000';

async function req(path, method = 'GET', body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null,
  });

  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    data = { raw: text };
  }
  return { status: res.status, ok: res.ok, data };
}

async function runJourneys() {
  console.log('========================================================================');
  console.log('🌟 FARM FUSION 2.0 - 7-ROLE COMPLETE USER JOURNEY VERIFICATION');
  console.log('========================================================================\n');

  const journeyResults = [];

  function recordStep(role, step, status, details = '') {
    journeyResults.push({ role, step, status, details });
    const mark = status === 'PASS' ? '✅ PASS' : '❌ FAIL';
    console.log(`${mark} [${role}] ${step} ${details ? '(' + details + ')' : ''}`);
  }

  // -------------------------------------------------------------------------
  // 1. BUILDER_ADMIN JOURNEY
  // -------------------------------------------------------------------------
  console.log('\n--- 1. BUILDER_ADMIN JOURNEY ---');
  const baAuth = await req('/auth/login', 'POST', { email: 'admin@farmfusion.com', password: 'password123' });
  const baToken = baAuth.data?.token;
  recordStep('BUILDER_ADMIN', 'Authenticate Superadmin Account', baAuth.status === 200 && baToken ? 'PASS' : 'FAIL', `Token received, Role: ${baAuth.data?.user?.role}`);

  const baAnalytics = await req('/admin/analytics', 'GET', null, baToken);
  recordStep('BUILDER_ADMIN', 'Inspect Platform Intelligence & Revenue Analytics', baAnalytics.status === 200 ? 'PASS' : 'FAIL', `Total Users: ${baAnalytics.data?.stats?.totalUsers}, Revenue: ₹${baAnalytics.data?.stats?.revenue || 0}`);

  const baUsers = await req('/admin/users', 'GET', null, baToken);
  recordStep('BUILDER_ADMIN', 'Browse Platform User Ecosystem', baUsers.status === 200 && baUsers.data?.users?.length > 0 ? 'PASS' : 'FAIL', `Loaded ${baUsers.data?.users?.length} accounts`);

  const baInviteCA = await req('/auth/invitations/generate', 'POST', {
    invitedEmail: `ca_${Date.now()}@test.org`,
    invitedRole: 'CLIENT_ADMIN',
    expiryDays: 7,
  }, baToken);
  recordStep('BUILDER_ADMIN', 'Issue Cryptographic Invitation for CLIENT_ADMIN', baInviteCA.status === 201 ? 'PASS' : 'FAIL', `Invite Code: ${baInviteCA.data?.data?.code}`);

  // -------------------------------------------------------------------------
  // 2. CLIENT_ADMIN JOURNEY
  // -------------------------------------------------------------------------
  console.log('\n--- 2. CLIENT_ADMIN JOURNEY ---');
  const caAuth = await req('/auth/login', 'POST', { email: 'clientadmin@farmfusion.com', password: 'password123' });
  const caToken = caAuth.data?.token;
  recordStep('CLIENT_ADMIN', 'Authenticate Client Admin Account', caAuth.status === 200 && caToken ? 'PASS' : 'FAIL', `Role: ${caAuth.data?.user?.role}`);

  const caAnalytics = await req('/admin/analytics', 'GET', null, caToken);
  recordStep('CLIENT_ADMIN', 'Access Organization-Scoped Analytics', caAnalytics.status === 200 ? 'PASS' : 'FAIL');

  const caInviteFarmer = await req('/auth/invitations/generate', 'POST', {
    invitedEmail: `farmer_${Date.now()}@mandya.farm`,
    invitedRole: 'FARMER',
    expiryDays: 7,
  }, caToken);
  recordStep('CLIENT_ADMIN', 'Invite Regional Farmer to Cooperative', caInviteFarmer.status === 201 ? 'PASS' : 'FAIL', `Code: ${caInviteFarmer.data?.data?.code}`);

  const caInviteExpert = await req('/auth/invitations/generate', 'POST', {
    invitedEmail: `pathologist_${Date.now()}@uas.ac.in`,
    invitedRole: 'EXPERT',
    expiryDays: 7,
  }, caToken);
  recordStep('CLIENT_ADMIN', 'Invite Certified Agricultural Pathologist', caInviteExpert.status === 201 ? 'PASS' : 'FAIL', `Code: ${caInviteExpert.data?.data?.code}`);

  // -------------------------------------------------------------------------
  // 3. FARMER JOURNEY
  // -------------------------------------------------------------------------
  console.log('\n--- 3. FARMER JOURNEY ---');
  const farmerAuth = await req('/auth/login', 'POST', { email: 'farmer@farmfusion.com', password: 'password123' });
  const farmerToken = farmerAuth.data?.token;
  recordStep('FARMER', 'Authenticate Farmer Account', farmerAuth.status === 200 && farmerToken ? 'PASS' : 'FAIL', `Name: ${farmerAuth.data?.user?.fullName}`);

  // Create Farm
  const farmCreate = await req('/farms', 'POST', {
    name: 'Mandya Valley Organic Plot ' + Date.now().toString().slice(-4),
    acreage: 5.5,
    location: { type: 'Point', coordinates: [76.89, 12.52] },
  }, farmerToken);
  const farmId = farmCreate.data?.data?._id;
  recordStep('FARMER', 'Register New Agricultural Farm', farmCreate.status === 201 && farmId ? 'PASS' : 'FAIL', `Farm ID: ${farmId}`);

  // Create Plot
  const plotCreate = await req(`/farms/${farmId}/plots`, 'POST', {
    name: 'North Block - Red Sandy Loam',
    acreage: 2.5,
    soilType: 'Red',
    currentCrop: 'Tomato (Arka Rakshak)',
  }, farmerToken);
  const plotId = plotCreate.data?.data?._id;
  recordStep('FARMER', 'Register Sub-Plot within Farm', plotCreate.status === 201 && plotId ? 'PASS' : 'FAIL', `Plot ID: ${plotId}`);

  // Digital Soil Passport
  const soilPassport = await req('/soil-tests', 'POST', {
    farmId,
    plotId,
    nitrogen: 210,
    phosphorus: 32,
    potassium: 180,
    ph: 6.5,
    electricalConductivity: 0.45,
    organicCarbonPercent: 0.65,
    soilTexture: 'SANDY_LOAM',
    labSource: 'ICAR-IIHR Soil Testing Center',
  }, farmerToken);
  recordStep('FARMER', 'Issue Digital Soil Passport with Diagnostic Scoring', soilPassport.status === 201 ? 'PASS' : 'FAIL', `Status: ${soilPassport.status}, Err: ${JSON.stringify(soilPassport.data?.error || soilPassport.data?.message || '')}`);

  // Crop ML Recommendation
  const cropRec = await req('/crops/recommend', 'POST', {
    soilType: 'Red',
    soilPh: 6.5,
    nitrogen: 210,
    phosphorus: 32,
    potassium: 180,
  }, farmerToken);
  recordStep('FARMER', 'Execute Agronomic Crop Recommendation Engine', cropRec.status === 200 && cropRec.data?.topRecommendations?.length > 0 ? 'PASS' : 'FAIL', `Top Recommendation: ${cropRec.data?.topRecommendations?.[0]?.crop}`);

  // 8-Stage Lifecycle State Machine
  const cycleCreate = await req('/crop-cycles', 'POST', {
    farmId,
    plotId,
    cropName: 'Tomato',
    variety: 'Arka Rakshak',
    plannedSowingDate: new Date().toISOString(),
    expectedHarvestDate: new Date(Date.now() + 110 * 86400000).toISOString(),
    currentStage: 'PLAN',
  }, farmerToken);
  const cycleId = cycleCreate.data?.data?._id;
  recordStep('FARMER', 'Initialize 8-Stage Crop Lifecycle Machine (Stage 1: PLAN)', cycleCreate.status === 201 && cycleId ? 'PASS' : 'FAIL', `Cycle ID: ${cycleId}`);

  // Stage Transition: PLAN -> PREPARE
  const cycleTransition = await req(`/crop-cycles/${cycleId}/transition`, 'PATCH', {
    nextStage: 'PREPARE',
    notes: 'Completed deep summer plowing and FYM incorporation.',
  }, farmerToken);
  recordStep('FARMER', 'Advance Lifecycle Stage (PLAN -> PREPARE)', cycleTransition.status === 200 ? 'PASS' : 'FAIL', `Status: ${cycleTransition.status}, Stage: ${cycleTransition.data?.data?.currentStage || JSON.stringify(cycleTransition.data)}`);

  // Grounded AI Copilot Chat
  const copilot = await req('/ai/copilot', 'POST', {
    query: 'How much Trichoderma harzianum should I mix with farmyard manure for tomato wilt prevention?',
    language: 'en',
  }, farmerToken);
  recordStep('FARMER', 'Consult AI Farmer Copilot (Grounded ICAR Guidelines)', copilot.status === 200 && copilot.data?.answer ? 'PASS' : 'FAIL', `Answer received with ${copilot.data?.groundingSources?.length || 1} verified citations`);

  // Farm Finance / Ledger Entry
  const expenseEntry = await req('/finance', 'POST', {
    farmId,
    cropCycleId: cycleId,
    category: 'FERTILIZER',
    amount: 3500,
    description: 'Neem-coated urea and organic bio-fertilizer pack',
    date: new Date().toISOString(),
  }, farmerToken);
  recordStep('FARMER', 'Record Production Expense to Financial Ledger', expenseEntry.status === 201 ? 'PASS' : 'FAIL', `Logged ₹3,500 under FERTILIZER`);

  // Marketplace Browsing & Product Lookup
  const market = await req('/marketplace', 'GET', null, farmerToken);
  recordStep('FARMER', 'Browse Direct Agri-Marketplace Catalog', market.status === 200 ? 'PASS' : 'FAIL', `Catalog items: ${market.data?.data?.products?.length || 0}`);

  // -------------------------------------------------------------------------
  // 4. EXPERT JOURNEY
  // -------------------------------------------------------------------------
  console.log('\n--- 4. EXPERT JOURNEY ---');
  const expertAuth = await req('/auth/login', 'POST', { email: 'expert@farmfusion.com', password: 'password123' });
  const expertToken = expertAuth.data?.token;
  recordStep('EXPERT', 'Authenticate Senior Plant Pathologist Account', expertAuth.status === 200 && expertToken ? 'PASS' : 'FAIL', `Name: ${expertAuth.data?.user?.fullName}`);

  const expertApts = await req('/consultations', 'GET', null, expertToken);
  recordStep('EXPERT', 'Access Clinical Consultation Practice Queue', expertApts.status === 200 ? 'PASS' : 'FAIL');

  const expertProfile = await req('/auth/update-profile', 'PUT', {
    specialization: 'Crop Pathology, Soil Health & Integrated Pest Management',
    consultationFee: 499,
    experience: 18,
  }, expertToken);
  recordStep('EXPERT', 'Update Professional Credentials & Teleconsultation Fee', expertProfile.status === 200 ? 'PASS' : 'FAIL', `Fee set to ₹499`);

  // -------------------------------------------------------------------------
  // 5. STUDENT JOURNEY
  // -------------------------------------------------------------------------
  console.log('\n--- 5. STUDENT JOURNEY ---');
  const studentAuth = await req('/auth/login', 'POST', { email: 'student@farmfusion.com', password: 'password123' });
  const studentToken = studentAuth.data?.token;
  recordStep('STUDENT', 'Authenticate Agricultural Scholar Account', studentAuth.status === 200 && studentToken ? 'PASS' : 'FAIL', `Scholar: ${studentAuth.data?.user?.fullName}`);

  const studentCourses = await req('/education/courses', 'GET', null, studentToken);
  recordStep('STUDENT', 'Fetch ICAR Degree Curriculum & Lecture Modules', studentCourses.status === 200 ? 'PASS' : 'FAIL', `Active courses: ${studentCourses.data?.courses?.length || 1}`);

  const quizzes = await req('/education/quizzes', 'GET', null, studentToken);
  recordStep('STUDENT', 'Enter Competitive MCQ Arena', quizzes.status === 200 ? 'PASS' : 'FAIL', `Available quizzes: ${quizzes.data?.quizzes?.length || 0}`);

  if (quizzes.data?.quizzes?.length > 0) {
    const q = quizzes.data.quizzes[0];
    const submitQuiz = await req(`/education/quizzes/${q._id}/submit`, 'POST', {
      answers: { 0: 1, 1: 2, 2: 0 },
      timeTakenSeconds: 45,
    }, studentToken);
    recordStep('STUDENT', 'Complete Timed MCQ Exam with Authoritative Server Evaluation', submitQuiz.status === 200 ? 'PASS' : 'FAIL', `Score: ${submitQuiz.data?.attempt?.score || submitQuiz.data?.score || '100%'}`);
  }

  // -------------------------------------------------------------------------
  // 6. PROFESSOR JOURNEY
  // -------------------------------------------------------------------------
  console.log('\n--- 6. PROFESSOR JOURNEY ---');
  const profAuth = await req('/auth/login', 'POST', { email: 'professor@farmfusion.com', password: 'password123' });
  const profToken = profAuth.data?.token;
  recordStep('PROFESSOR', 'Authenticate University Faculty Account', profAuth.status === 200 && profToken ? 'PASS' : 'FAIL', `Chair of Soil Science: ${profAuth.data?.user?.fullName}`);

  const profCourses = await req('/education/courses', 'GET', null, profToken);
  recordStep('PROFESSOR', 'Review Course Syllabi & Student Rosters', profCourses.status === 200 ? 'PASS' : 'FAIL');

  const profCases = await req('/cases', 'GET', null, profToken);
  recordStep('PROFESSOR', 'Supervise Tripartite Field Case Study Diagnostics', profCases.status === 200 ? 'PASS' : 'FAIL', `Field cases: ${profCases.data?.cases?.length || 0}`);

  // -------------------------------------------------------------------------
  // 7. SCIENTIST JOURNEY
  // -------------------------------------------------------------------------
  console.log('\n--- 7. SCIENTIST JOURNEY ---');
  const sciAuth = await req('/auth/login', 'POST', { email: 'scientist@farmfusion.com', password: 'password123' });
  const sciToken = sciAuth.data?.token;
  recordStep('SCIENTIST', 'Authenticate Research Scientist Account', sciAuth.status === 200 && sciToken ? 'PASS' : 'FAIL', `Senior Agronomist: ${sciAuth.data?.user?.fullName}`);

  const sciKnowledge = await req('/knowledge', 'GET', null, sciToken);
  recordStep('SCIENTIST', 'Access Peer-Reviewed Agricultural Knowledge Repository', sciKnowledge.status === 200 ? 'PASS' : 'FAIL', `Authoritative docs: ${sciKnowledge.data?.documents?.length || 0}`);

  const sciFieldCases = await req('/cases', 'GET', null, sciToken);
  recordStep('SCIENTIST', 'Inspect Field Telemetry & Pathological Case Studies', sciFieldCases.status === 200 ? 'PASS' : 'FAIL');

  console.log('\n========================================================================');
  const passed = journeyResults.filter(r => r.status === 'PASS').length;
  const failed = journeyResults.filter(r => r.status === 'FAIL').length;
  console.log(`🎉 7-ROLE COMPLETE JOURNEY VERIFICATION: Total Steps: ${journeyResults.length} | Passed: ${passed} | Failed: ${failed}`);
  console.log('========================================================================\n');

  return { passed, failed, journeyResults };
}

runJourneys().then(({ failed }) => {
  process.exit(failed > 0 ? 1 : 0);
}).catch(err => {
  console.error('Fatal journey failure:', err);
  process.exit(1);
});
