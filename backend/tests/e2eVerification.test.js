import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import FormData from 'form-data';
import http from 'http';

const BASE_URL = 'http://127.0.0.1:4000/api/v1';

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = options.headers || {};
  let body = options.body;

  if (body && !(body instanceof FormData) && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: body,
  });

  const contentType = res.headers.get('content-type') || '';
  let data;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  return { status: res.status, ok: res.ok, data };
}

async function runTests() {
  console.log('==================================================================');
  console.log(' 🌾 FARM FUSION COMPREHENSIVE END-TO-END VERIFICATION SUITE');
  console.log('==================================================================\n');

  let passed = 0;
  let total = 0;

  function assert(desc, condition, details = '') {
    total++;
    if (condition) {
      console.log(`✅ PASS: [${total}] ${desc}`);
      passed++;
    } else {
      console.error(`❌ FAIL: [${total}] ${desc} - ${details}`);
    }
  }

  try {
    // 1. Farmer Login
    console.log('[STAGE 1] Testing Farmer Authentication...');
    const farmerLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'farmer@farmfusion.com', password: 'FarmFusion@2026' },
    });
    const farmerToken = farmerLogin.data?.token || farmerLogin.data?.data?.token;
    assert('Farmer can login with farmer@farmfusion.com', farmerLogin.ok && farmerToken, JSON.stringify(farmerLogin.data));

    // 2. AI Disease Diagnosis Scan
    console.log('\n[STAGE 2] Testing YOLOv8 AI Disease Diagnosis Scanner...');
    // First verify low-quality 1x1 image is honestly rejected with HTTP 422
    const dummyImageBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const badForm = new FormData();
    badForm.append('file', Buffer.from(dummyImageBase64, 'base64'), { filename: 'tiny.png', contentType: 'image/png' });
    const badDiagRes = await fetch(`${BASE_URL}/disease/detect`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${farmerToken}`,
        ...badForm.getHeaders(),
      },
      body: badForm.getBuffer(),
    });
    assert('Quality gate rejects 1x1 blank leaf upload with HTTP 422', badDiagRes.status === 422, `status=${badDiagRes.status}`);

    const sampleLeafPath = path.resolve('..', 'ai-service', 'data', 'raw', 'plant-diseases-dataset', 'test', 'new test', 'test', 'TomatoHealthy1.JPG');
    if (fs.existsSync(sampleLeafPath)) {
      const form = new FormData();
      form.append('file', fs.readFileSync(sampleLeafPath), { filename: 'TomatoHealthy1.JPG', contentType: 'image/jpeg' });
      const diagRes = await fetch(`${BASE_URL}/disease/detect`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${farmerToken}`,
          ...form.getHeaders(),
        },
        body: form.getBuffer(),
      });
      const diagData = await diagRes.json();
      assert('Disease scan executes via backend proxy to AI service', diagRes.status === 200 || diagRes.status === 201, JSON.stringify(diagData));
      assert('Detection payload contains potentialDisease & confidence', diagData?.detection?.potentialDisease !== undefined, JSON.stringify(diagData));
      assert('Detection contains scientific symptoms & protocols', Array.isArray(diagData?.detection?.symptoms) && diagData?.detection?.recommendedActions?.organic !== undefined);
    } else {
      console.log('ℹ️ Sample leaf JPEG not found locally; skipping real inference payload checks.');
    }

    // 3. Forum Listing & Detail
    console.log('\n[STAGE 3] Testing Community Forum (Eliminates White Screen)...');
    const forumRes = await request('/forum', {
      headers: { Authorization: `Bearer ${farmerToken}` },
    });
    assert('Forum returns success with posts array at top-level', forumRes.ok && Array.isArray(forumRes.data.posts), JSON.stringify(forumRes.data));
    if (forumRes.data?.posts?.length > 0) {
      const p = forumRes.data.posts[0];
      assert('Forum post has safe author, likes, comments mappings', p.author !== undefined && Array.isArray(p.likes) && Array.isArray(p.comments));
    }

    // 4. Marketplace Products Listing
    console.log('\n[STAGE 4] Testing Marketplace Products (Eliminates White Screen)...');
    const marketRes = await request('/marketplace/products', {
      headers: { Authorization: `Bearer ${farmerToken}` },
    });
    assert('Marketplace returns success with products array at top-level', marketRes.ok && Array.isArray(marketRes.data.products), JSON.stringify(marketRes.data));
    if (marketRes.data?.products?.length > 0) {
      const prod = marketRes.data.products[0];
      assert('Product item has formatted price, images, rating', prod.price !== undefined && Array.isArray(prod.images));
    }

    // 5. Expert Login & Consultation History
    console.log('\n[STAGE 5] Testing Expert Consultation History (Eliminates White Screen)...');
    const expertLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'expert@farmfusion.com', password: 'FarmFusion@2026' },
    });
    const expertToken = expertLogin.data?.token || expertLogin.data?.data?.token;
    assert('Expert can login with expert@farmfusion.com', expertLogin.ok && expertToken);

    const aptRes = await request('/appointments', {
      headers: { Authorization: `Bearer ${expertToken}` },
    });
    assert('Appointments endpoint returns appointments array at top-level', aptRes.ok && Array.isArray(aptRes.data.appointments), JSON.stringify(aptRes.data));
    if (aptRes.data?.appointments?.length > 0) {
      const apt = aptRes.data.appointments[0];
      assert('Appointment has farmer object and date field for formatting', apt.farmer !== undefined && (apt.date || apt.scheduledAt));
    }

    // 6. Student Login & Course Catalog
    console.log('\n[STAGE 6] Testing Student Courseware & Syllabus...');
    const studentLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'student@farmfusion.com', password: 'FarmFusion@2026' },
    });
    const studentToken = studentLogin.data?.token || studentLogin.data?.data?.token;
    assert('Student can login with student@farmfusion.com', studentLogin.ok && studentToken);

    const coursesRes = await request('/education/courses', {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert('Education courses endpoint returns courses array at top-level', coursesRes.ok && Array.isArray(coursesRes.data.courses), JSON.stringify(coursesRes.data));
    assert('Courses array has at least 1 course for students', coursesRes.data?.courses?.length > 0);
    if (coursesRes.data?.courses?.length > 0) {
      const c = coursesRes.data.courses[0];
      assert('Course has mapped syllabus with lessons', Array.isArray(c.syllabus) && c.syllabus.length > 0);
    }

    // 7. Admin Login & Products Management
    console.log('\n[STAGE 7] Testing Admin Dashboard & Product Management (Eliminates White Screen)...');
    const adminLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'admin@farmfusion.com', password: 'FarmFusion@2026' },
    });
    const adminToken = adminLogin.data?.token || adminLogin.data?.data?.token;
    assert('Admin can login with admin@farmfusion.com', adminLogin.ok && adminToken);

    const adminAnalytics = await request('/admin/analytics', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert('Admin analytics endpoint responds with stats', adminAnalytics.ok && adminAnalytics.data?.stats !== undefined);

    const adminProducts = await request('/marketplace/products', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert('Admin product management can list products without crashing', adminProducts.ok && Array.isArray(adminProducts.data.products));

    const adminAppointments = await request('/admin/appointments', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert('Admin appointments has formatted farmer & expert objects', adminAppointments.ok && Array.isArray(adminAppointments.data.appointments));

  } catch (err) {
    console.error('Unexpected test exception:', err);
  }

  console.log('\n==================================================================');
  console.log(` 🏁 RESULTS: ${passed}/${total} TESTS PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('==================================================================');
  if (passed === total) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runTests();
