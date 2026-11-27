import mongoose from "mongoose";
import { login } from "../src/controllers/login.controller.js";
import { env } from "../src/config/env.js";

async function runTests() {
  await mongoose.connect(env.mongoUri);
  console.log("Connected to MongoDB:", env.mongoUri);

  async function testLogin(email, password) {
    let result = null;
    let error = null;
    let statusCode = 200;
    const req = { body: { email, password } };
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      json: (data) => {
        result = data;
        return res;
      },
    };

    try {
      await login(req, res, (err) => {
        if (err) {
          error = err;
          statusCode = err.statusCode || 500;
        }
      });
    } catch (err) {
      error = err;
      statusCode = err.statusCode || 500;
    }

    return { result, error, status: statusCode };
  }

  console.log("\n==============================================");
  console.log(" 🧪 AUTHENTICATION LOGIN TESTS");
  console.log("==============================================");

  // 1. Legacy demo account rejection
  const t1 = await testLogin("farmer@demo.com", "password123");
  console.log("Test 1: farmer@demo.com rejected with 401:", t1.status === 401 ? "PASS ✅" : "FAIL ❌");

  // 2. Wrong password rejection
  const t2 = await testLogin("farmer@farmfusion.com", "invalid-pass-999");
  console.log("Test 2: Wrong password rejected with 401:", t2.status === 401 ? "PASS ✅" : "FAIL ❌");

  // 3. Unknown email rejection
  const t3 = await testLogin("unknown-hacker@attacker.org", "password123");
  console.log("Test 3: Unknown email rejected with 401:", t3.status === 401 ? "PASS ✅" : "FAIL ❌");

  console.log("==============================================\n");

  await mongoose.disconnect();
}

runTests().catch((e) => {
  console.error("Test failure:", e);
  process.exit(1);
});
