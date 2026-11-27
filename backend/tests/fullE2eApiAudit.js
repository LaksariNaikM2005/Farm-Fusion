import http from 'http';

const BASE_URL = 'http://localhost:4000/api/v1';
const AI_URL = 'http://localhost:8000';

async function apiRequest(path, method = 'GET', body = null, token = null) {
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

async function runFullAudit() {
  console.log('========================================================================');
  console.log('🚀 FARM FUSION 2.0 COMPREHENSIVE END-TO-END API & SECURITY AUDIT');
  console.log('========================================================================\n');

  const results = [];
  function record(module, scenario, status, expected, actual, details = '') {
    results.push({ module, scenario, status, expected, actual, details });
    const mark = status === 'PASS' ? '✅ PASS' : (status === 'FAIL' ? '❌ FAIL' : '⚠️ ' + status);
    console.log(`${mark} [${module}] ${scenario} | Expected: ${expected} | Got: ${actual}`);
    if (details) console.log(`   └─ Details: ${details}`);
  }

  // 1. Health Checks
  console.log('\n--- 1. SYSTEM HEALTH CHECKS ---');
  const backendHealth = await apiRequest('/health');
  record('Health', 'Backend API Health Endpoint', 
    backendHealth.status === 200 && backendHealth.data.status === 'healthy' ? 'PASS' : 'FAIL',
    'HTTP 200 + status: healthy', `HTTP ${backendHealth.status} + status: ${backendHealth.data?.status}`);

  try {
    const aiRes = await fetch(`${AI_URL}/health`);
    const aiData = await aiRes.json();
    record('Health', 'AI Microservice Health Endpoint',
      aiRes.status === 200 && aiData.status === 'healthy' ? 'PASS' : 'FAIL',
      'HTTP 200 + status: healthy', `HTTP ${aiRes.status} + disease_model_ready: ${aiData.disease_model_ready}`);
  } catch (err) {
    record('Health', 'AI Microservice Health Endpoint', 'FAIL', 'HTTP 200', err.message);
  }

  // 2. Authentication of All 7 Roles
  console.log('\n--- 2. ROLE AUTHENTICATION VERIFICATION (7 ROLES) ---');
  const roleAccounts = [
    { role: 'BUILDER_ADMIN', email: 'admin@farmfusion.com', pass: 'password123' },
    { role: 'CLIENT_ADMIN', email: 'clientadmin@farmfusion.com', pass: 'password123' },
    { role: 'FARMER', email: 'farmer@farmfusion.com', pass: 'password123' },
    { role: 'EXPERT', email: 'expert@farmfusion.com', pass: 'password123' },
    { role: 'STUDENT', email: 'student@farmfusion.com', pass: 'password123' },
    { role: 'PROFESSOR', email: 'professor@farmfusion.com', pass: 'password123' },
    { role: 'SCIENTIST', email: 'scientist@farmfusion.com', pass: 'password123' },
  ];

  const tokens = {};
  for (const acct of roleAccounts) {
    const res = await apiRequest('/auth/login', 'POST', { email: acct.email, password: acct.pass });
    const success = res.status === 200 && res.data.token && res.data.user?.role === acct.role;
    if (success) tokens[acct.role] = res.data.token;
    record('Auth', `Login as ${acct.role} (${acct.email})`,
      success ? 'PASS' : 'FAIL',
      'HTTP 200 + valid JWT token + matched role',
      `HTTP ${res.status} + Role: ${res.data.user?.role}`);
  }

  // Negative Login: Wrong Password
  const badLogin = await apiRequest('/auth/login', 'POST', { email: 'farmer@farmfusion.com', password: 'wrongpassword' });
  record('Auth', 'Login with Invalid Password',
    badLogin.status === 401 ? 'PASS' : 'FAIL',
    'HTTP 401 Unauthorized', `HTTP ${badLogin.status}`);

  // Negative Login: Missing credentials
  const emptyLogin = await apiRequest('/auth/login', 'POST', {});
  record('Auth', 'Login with Empty Payload',
    emptyLogin.status === 400 ? 'PASS' : 'FAIL',
    'HTTP 400 Bad Request', `HTTP ${emptyLogin.status}`);

  // 3. Cryptographic Invitation & RBAC Protection
  console.log('\n--- 3. INVITATION ENGINE & PRIVILEGE ELEVATION AUDIT ---');
  // Builder Admin generates invite for Client Admin
  const baInvite = await apiRequest('/auth/invitations/generate', 'POST', {
    invitedEmail: 'test.clientadmin@example.com',
    invitedRole: 'CLIENT_ADMIN',
    expiryDays: 7,
  }, tokens.BUILDER_ADMIN);
  record('Security', 'BUILDER_ADMIN generates CLIENT_ADMIN invite',
    baInvite.status === 201 && baInvite.data.data?.code ? 'PASS' : 'FAIL',
    'HTTP 201 + cryptographic code', `HTTP ${baInvite.status} + code: ${baInvite.data.data?.code}`);

  // Client Admin invites a Farmer
  const caInviteFarmer = await apiRequest('/auth/invitations/generate', 'POST', {
    invitedEmail: 'test.farmer@example.com',
    invitedRole: 'FARMER',
    expiryDays: 7,
  }, tokens.CLIENT_ADMIN);
  record('Security', 'CLIENT_ADMIN invites FARMER',
    caInviteFarmer.status === 201 ? 'PASS' : 'FAIL',
    'HTTP 201 Created', `HTTP ${caInviteFarmer.status}`);

  // Security Test: Client Admin attempts to create Builder Admin (Role Elevation)
  const caElevate = await apiRequest('/auth/invitations/generate', 'POST', {
    invitedEmail: 'hacker@example.com',
    invitedRole: 'BUILDER_ADMIN',
    expiryDays: 7,
  }, tokens.CLIENT_ADMIN);
  record('Security', 'CLIENT_ADMIN role elevation attempt (Invite BUILDER_ADMIN)',
    caElevate.status === 403 ? 'PASS' : 'FAIL',
    'HTTP 403 Forbidden (FORBIDDEN_ROLE_ELEVATION)', `HTTP ${caElevate.status} (${caElevate.data.error?.code || caElevate.data.code})`);

  // Security Test: Farmer attempts to generate an invite
  const farmerInvite = await apiRequest('/auth/invitations/generate', 'POST', {
    invitedEmail: 'anyone@example.com',
    invitedRole: 'EXPERT',
  }, tokens.FARMER);
  record('Security', 'FARMER unauthorized invite generation attempt',
    farmerInvite.status === 403 ? 'PASS' : 'FAIL',
    'HTTP 403 Forbidden', `HTTP ${farmerInvite.status}`);

  // 4. Cross-Role Access Control Tests (Negative Authorization)
  console.log('\n--- 4. CROSS-ROLE AUTHORIZATION SECURITY AUDIT ---');
  // Farmer attempts to access Admin User list
  const farmerAdminUsers = await apiRequest('/admin/users', 'GET', null, tokens.FARMER);
  record('Security', 'FARMER accesses /api/v1/admin/users',
    farmerAdminUsers.status === 403 ? 'PASS' : 'FAIL',
    'HTTP 403 Forbidden', `HTTP ${farmerAdminUsers.status}`);

  // Student attempts to access Admin Analytics
  const studentAdminAnalytics = await apiRequest('/admin/analytics', 'GET', null, tokens.STUDENT);
  record('Security', 'STUDENT accesses /api/v1/admin/analytics',
    studentAdminAnalytics.status === 403 ? 'PASS' : 'FAIL',
    'HTTP 403 Forbidden', `HTTP ${studentAdminAnalytics.status}`);

  // Expert attempts to access Admin Orders
  const expertAdminOrders = await apiRequest('/admin/orders', 'GET', null, tokens.EXPERT);
  record('Security', 'EXPERT accesses /api/v1/admin/orders',
    expertAdminOrders.status === 403 ? 'PASS' : 'FAIL',
    'HTTP 403 Forbidden', `HTTP ${expertAdminOrders.status}`);

  // Public/Unauthenticated access to protected route
  const anonFarms = await apiRequest('/farms', 'GET', null, null);
  record('Security', 'Unauthenticated visitor accesses /api/v1/farms',
    anonFarms.status === 401 ? 'PASS' : 'FAIL',
    'HTTP 401 Unauthorized', `HTTP ${anonFarms.status}`);

  // Security Test: CLIENT_ADMIN attempts to modify BUILDER_ADMIN
  const usersList = await apiRequest('/admin/users', 'GET', null, tokens.BUILDER_ADMIN);
  const builderUser = usersList.data?.users?.find(u => u.role === 'BUILDER_ADMIN');
  if (builderUser) {
    const caModifiesBa = await apiRequest(`/admin/users/${builderUser._id}`, 'PUT', { isActive: false }, tokens.CLIENT_ADMIN);
    record('Security', 'CLIENT_ADMIN attempts to deactivate BUILDER_ADMIN',
      caModifiesBa.status === 403 ? 'PASS' : 'FAIL',
      'HTTP 403 Forbidden', `HTTP ${caModifiesBa.status}`);
  }

  // 5. Farmer Domain Module Tests
  console.log('\n--- 5. FARMER CORE MODULES AUDIT ---');
  // Farms
  const farmsRes = await apiRequest('/farms', 'GET', null, tokens.FARMER);
  const farmsList = farmsRes.data.data || farmsRes.data.farms || farmsRes.data;
  record('Farmer', 'Fetch Farmer Farm List',
    farmsRes.status === 200 && Array.isArray(farmsList) ? 'PASS' : 'FAIL',
    'HTTP 200 + Array', `HTTP ${farmsRes.status} + count: ${farmsList?.length}`);

  // Soil Passport / Soil Tests
  const soilRes = await apiRequest('/soil-tests', 'GET', null, tokens.FARMER);
  const soilList = soilRes.data.data || soilRes.data.tests || soilRes.data;
  record('Farmer', 'Fetch Soil Passport Tests',
    soilRes.status === 200 && Array.isArray(soilList) ? 'PASS' : 'FAIL',
    'HTTP 200 + Array', `HTTP ${soilRes.status} + count: ${soilList?.length}`);

  // Crop Lifecycle
  const lifecycleRes = await apiRequest('/crop-cycles', 'GET', null, tokens.FARMER);
  record('Farmer', 'Fetch Crop Cycles (8-Stage Lifecycle)',
    lifecycleRes.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${lifecycleRes.status}`);

  // Crop ML Recommendation
  const cropRecRes = await apiRequest('/crops/recommend', 'POST', {
    soilType: 'Red',
    soilPh: 6.8,
    nitrogen: 180,
    phosphorus: 40,
    potassium: 200,
  }, tokens.FARMER);
  record('Farmer', 'Crop Suitability & Yield Recommendation',
    cropRecRes.status === 200 && cropRecRes.data.topRecommendations?.length > 0 ? 'PASS' : 'FAIL',
    'HTTP 200 + recommendations', `HTTP ${cropRecRes.status} + count: ${cropRecRes.data.topRecommendations?.length}`);

  // AI Farmer Copilot
  const copilotRes = await apiRequest('/ai/copilot', 'POST', {
    query: 'What is the recommended fertilizer schedule for tomato early blight in red soil?',
    language: 'en',
  }, tokens.FARMER);
  record('AI', 'Grounded AI Farmer Copilot with ICAR Citations',
    copilotRes.status === 200 && (copilotRes.data.answer || copilotRes.data.response?.answer) ? 'PASS' : 'FAIL',
    'HTTP 200 + grounded answer', `HTTP ${copilotRes.status} + Answer length: ${(copilotRes.data.answer || copilotRes.data.response?.answer || '').length}`);

  // Farm Finance / Expenses
  const financeRes = await apiRequest('/finance', 'GET', null, tokens.FARMER);
  record('Farmer', 'Fetch Farm Financial Expenses & Ledgers',
    financeRes.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${financeRes.status}`);

  // Marketplace Products
  const productsRes = await apiRequest('/marketplace', 'GET', null, tokens.FARMER);
  const productsList = productsRes.data.data?.products || productsRes.data.products || productsRes.data;
  record('Marketplace', 'Fetch Agri-Marketplace Catalog',
    productsRes.status === 200 && Array.isArray(productsList) ? 'PASS' : 'FAIL',
    'HTTP 200 + Array', `HTTP ${productsRes.status} + count: ${productsList?.length}`);

  // Equipment Rental
  const equipRes = await apiRequest('/equipment', 'GET', null, tokens.FARMER);
  record('Equipment', 'Fetch Equipment Rental Catalog',
    equipRes.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${equipRes.status}`);

  // Livestock & Animals
  const livestockRes = await apiRequest('/livestock', 'GET', null, tokens.FARMER);
  record('Livestock', 'Fetch Livestock & Animal Health Records',
    livestockRes.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${livestockRes.status}`);

  // Schemes
  const schemesRes = await apiRequest('/schemes', 'GET', null, tokens.FARMER);
  record('Schemes', 'Fetch Government Schemes Catalog',
    schemesRes.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${schemesRes.status}`);

  // Forum Discussions
  const forumRes = await apiRequest('/forum', 'GET', null, tokens.FARMER);
  record('Forum', 'Fetch Community Forum Discussions',
    forumRes.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${forumRes.status}`);

  // 6. Student & Professor Academic Modules
  console.log('\n--- 6. ACADEMIC & EDUCATION MODULES AUDIT ---');
  // Student Courses
  const studentCourses = await apiRequest('/education/courses', 'GET', null, tokens.STUDENT);
  record('Education', 'STUDENT fetches Course Curriculum',
    studentCourses.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${studentCourses.status}`);

  // Student Quizzes
  const studentQuizzes = await apiRequest('/education/quizzes', 'GET', null, tokens.STUDENT);
  record('Education', 'STUDENT fetches MCQ Quizzes',
    studentQuizzes.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${studentQuizzes.status}`);

  // Professor manages courses
  const profCourses = await apiRequest('/education/courses', 'GET', null, tokens.PROFESSOR);
  record('Education', 'PROFESSOR fetches Academic Courses',
    profCourses.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${profCourses.status}`);

  // Tripartite Field Case Studies
  const caseStudies = await apiRequest('/cases', 'GET', null, tokens.STUDENT);
  record('CaseStudies', 'Tripartite Field Case Studies Access',
    caseStudies.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${caseStudies.status}`);

  // 7. Expert & Scientist Practice Modules
  console.log('\n--- 7. EXPERT & SCIENTIST MODULES AUDIT ---');
  // Expert Appointments
  const expertApts = await apiRequest('/consultations', 'GET', null, tokens.EXPERT);
  record('Consultations', 'EXPERT fetches Consultation Sessions',
    expertApts.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${expertApts.status}`);

  // Scientist Knowledge Base
  const scientistKnowledge = await apiRequest('/knowledge', 'GET', null, tokens.SCIENTIST);
  record('Knowledge', 'SCIENTIST fetches Research Knowledge Base',
    scientistKnowledge.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${scientistKnowledge.status}`);

  // 8. Admin Management Modules
  console.log('\n--- 8. ADMIN PLATFORM AUDIT ---');
  // Admin Analytics
  const adminAnalytics = await apiRequest('/admin/analytics', 'GET', null, tokens.BUILDER_ADMIN);
  record('Admin', 'BUILDER_ADMIN Platform Analytics',
    adminAnalytics.status === 200 && adminAnalytics.data.stats ? 'PASS' : 'FAIL',
    'HTTP 200 + stats object', `HTTP ${adminAnalytics.status} + totalUsers: ${adminAnalytics.data.stats?.totalUsers}`);

  // Admin User Ecosystem
  const adminUsers = await apiRequest('/admin/users', 'GET', null, tokens.BUILDER_ADMIN);
  record('Admin', 'BUILDER_ADMIN User Ecosystem List',
    adminUsers.status === 200 && Array.isArray(adminUsers.data.users) ? 'PASS' : 'FAIL',
    'HTTP 200 + users array', `HTTP ${adminUsers.status} + count: ${adminUsers.data.users?.length}`);

  // Client Admin Analytics
  const caAnalytics = await apiRequest('/admin/analytics', 'GET', null, tokens.CLIENT_ADMIN);
  record('Admin', 'CLIENT_ADMIN Organization Analytics',
    caAnalytics.status === 200 ? 'PASS' : 'FAIL',
    'HTTP 200', `HTTP ${caAnalytics.status}`);

  console.log('\n========================================================================');
  const passCount = results.filter(r => r.status === 'PASS').length;
  const failCount = results.filter(r => r.status === 'FAIL').length;
  console.log(`📊 AUDIT SUMMARY: Total: ${results.length} | Passed: ${passCount} | Failed: ${failCount}`);
  console.log('========================================================================\n');

  return { passCount, failCount, results };
}

runFullAudit().then(({ failCount }) => {
  process.exit(failCount > 0 ? 1 : 0);
}).catch(err => {
  console.error('Fatal audit failure:', err);
  process.exit(1);
});
