import assert from "node:assert/strict";
import http from "node:http";
import express from "express";

import { createTreatmentRouter } from "../src/routes/treatment.routes.js";

function mockAuth(req, res, next) {
  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, error: { code: "UNAUTHENTICATED" } });
  }
  const role = auth.slice(7).trim().toUpperCase();
  req.user = { _id: `user-${role.toLowerCase()}`, role };
  next();
}

function mockOptionalAuth(req, res, next) {
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) {
    const role = auth.slice(7).trim().toUpperCase();
    req.user = { _id: `user-${role.toLowerCase()}`, role };
  }
  next();
}

function mockRequireRole(...allowed) {
  return (req, res, next) => {
    const role = String(req.user?.role || "").toUpperCase();
    if (!allowed.map((r) => r.toUpperCase()).includes(role)) {
      return res.status(403).json({ success: false, error: { code: "FORBIDDEN" } });
    }
    next();
  };
}

async function runTests() {
  const app = express();
  app.use(express.json());
  app.use(
    "/api/treatments",
    createTreatmentRouter({
      requireAuthentication: mockAuth,
      optionalAuthentication: mockOptionalAuth,
      requireRole: mockRequireRole,
    })
  );

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/treatments`;

  let passed = 0;
  async function test(name, fn) {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  }

  try {
    await test("GET /diseases returns 55 records", async () => {
      const res = await fetch(`${baseUrl}/diseases`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.equal(body.count, 55);
    });

    await test("GET /diseases?status=NO_CHEMICAL_CURE filters accurately", async () => {
      const res = await fetch(`${baseUrl}/diseases?status=NO_CHEMICAL_CURE`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.count, 3);
    });

    await test("GET /disease/:disease_id resolves IDs & aliases and 404s unknown", async () => {
      const r1 = await fetch(`${baseUrl}/disease/TOMATO_EARLY_BLIGHT`);
      assert.equal(r1.status, 200);
      const b1 = await r1.json();
      assert.equal(b1.disease.crop, "Tomato");

      const r2 = await fetch(`${baseUrl}/disease/${encodeURIComponent("Orange__Healthy")}`);
      assert.equal(r2.status, 200);
      const b2 = await r2.json();
      assert.equal(b2.disease.disease_id, "ORANGE_HEALTHY");

      const r3 = await fetch(`${baseUrl}/disease/NOT_A_REAL_DISEASE`);
      assert.equal(r3.status, 404);
    });

    await test("GET /crop/:crop_name returns crop records", async () => {
      const res = await fetch(`${baseUrl}/crop/Tomato`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.count, 10);
    });

    await test("POST /recommend validates invalid payload with 400", async () => {
      const r1 = await fetch(`${baseUrl}/recommend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ crop: "Tomato" }),
      });
      assert.equal(r1.status, 400);

      const r2 = await fetch(`${baseUrl}/recommend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ predicted_disease: "Tomato Early Blight", confidence: 1.5 }),
      });
      assert.equal(r2.status, 400);
    });

    await test("POST /recommend returns safe, audited recommendation for Tomato Early Blight", async () => {
      const res = await fetch(`${baseUrl}/recommend`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer FARMER" },
        body: JSON.stringify({
          crop: "Tomato",
          predicted_disease: "Tomato Early Blight",
          confidence: 0.94,
          location: "Karnataka",
          crop_stage: "Vegetative",
        }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.recommendation.disease_id, "TOMATO_EARLY_BLIGHT");
      assert.ok(body.recommendation.audit_id);
      assert.equal(body.recommendation.chemical_allowed, true);
    });

    await test("POST /feedback requires authentication and persists valid payload", async () => {
      const unauth = await fetch(`${baseUrl}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disease_id: "TOMATO_EARLY_BLIGHT", helpful: true }),
      });
      assert.equal(unauth.status, 401);

      const ok = await fetch(`${baseUrl}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer FARMER" },
        body: JSON.stringify({ disease_id: "TOMATO_EARLY_BLIGHT", helpful: true, rating: 5, comments: "Clear advice" }),
      });
      assert.equal(ok.status, 201);
      const body = await ok.json();
      assert.ok(body.feedback.feedback_id);
    });

    await test("GET /audit enforces Admin/Expert RBAC", async () => {
      const unauth = await fetch(`${baseUrl}/audit`);
      assert.equal(unauth.status, 401);

      const farmer = await fetch(`${baseUrl}/audit`, {
        headers: { Authorization: "Bearer FARMER" },
      });
      assert.equal(farmer.status, 403);

      const expert = await fetch(`${baseUrl}/audit`, {
        headers: { Authorization: "Bearer EXPERT" },
      });
      assert.equal(expert.status, 200);
      const body = await expert.json();
      assert.ok(body.count >= 1);
    });
  } finally {
    server.close();
  }

  console.log(`\nALL ${passed} API TESTS PASSED`);
}

runTests().catch((err) => {
  console.error("API TEST FAILED:", err);
  process.exit(1);
});
