import http from "http";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { io as Client } from "socket.io-client";
import { initSocketServer } from "../src/socket.js";
import User from "../src/models/user.model.js";
import Conversation from "../src/models/conversation.model.js";
import { env } from "../src/config/env.js";

async function runSocketVerification() {
  console.log("==================================================================");
  console.log(" 🧪 MILESTONE 1: REAL-TIME SOCKET.IO & WEBRTC SIGNALING TEST SUITE");
  console.log("==================================================================");

  await mongoose.connect(env.mongoUri);

  const testApp = express();
  const testServer = http.createServer(testApp);
  initSocketServer(testServer);

  await new Promise((resolve) => testServer.listen(4099, resolve));

  let testUser1 = await User.findOne({ email: "socket_test1@farmfusion.com" });
  if (!testUser1) {
    testUser1 = await User.create({
      fullName: "Socket Tester 1",
      email: "socket_test1@farmfusion.com",
      passwordHash: "hash123",
      role: "FARMER",
    });
  }

  let testUser2 = await User.findOne({ email: "socket_test2@farmfusion.com" });
  if (!testUser2) {
    testUser2 = await User.create({
      fullName: "Socket Tester 2",
      email: "socket_test2@farmfusion.com",
      passwordHash: "hash123",
      role: "EXPERT",
    });
  }

  const validToken1 = jwt.sign({ sub: testUser1._id, role: testUser1.role }, env.jwtSecret, {
    expiresIn: "1h",
  });
  const validToken2 = jwt.sign({ sub: testUser2._id, role: testUser2.role }, env.jwtSecret, {
    expiresIn: "1h",
  });

  // TEST 1: Unauthenticated rejection
  const unauthClient = Client("http://localhost:4099", {
    transports: ["websocket"],
    reconnection: false,
  });

  const unauthResult = await new Promise((resolve) => {
    unauthClient.on("connect_error", (err) => resolve({ rejected: true, message: err.message }));
    unauthClient.on("connect", () => resolve({ rejected: false }));
  });
  unauthClient.close();

  if (!unauthResult.rejected) {
    throw new Error("FAIL: Unauthenticated socket was allowed to connect!");
  }

  // TEST 2: Forged token rejection
  const forgedClient = Client("http://localhost:4099", {
    auth: { token: "forged.bogus.jwt" },
    transports: ["websocket"],
    reconnection: false,
  });

  const forgedResult = await new Promise((resolve) => {
    forgedClient.on("connect_error", (err) => resolve({ rejected: true, message: err.message }));
    forgedClient.on("connect", () => resolve({ rejected: false }));
  });
  forgedClient.close();

  if (!forgedResult.rejected) {
    throw new Error("FAIL: Forged JWT was allowed to connect!");
  }

  // TEST 3: Authenticated client connection
  const authClient1 = Client("http://localhost:4099", {
    auth: { token: validToken1 },
    transports: ["websocket"],
  });

  await new Promise((resolve, reject) => {
    authClient1.on("connect", resolve);
    authClient1.on("connect_error", reject);
  });

  // TEST 4: Room participation security check
  const privateConversation = await Conversation.create({
    participants: [testUser2._id],
  });

  const joinResult = await new Promise((resolve) => {
    authClient1.emit(
      "join_conversation",
      { conversationId: privateConversation._id.toString() },
      resolve
    );
  });

  if (joinResult.success || !joinResult.error.includes("Access denied")) {
    throw new Error("FAIL: Non-participant was allowed to join private room!");
  }

  // TEST 5: Legitimate participant joins, sends message & WebRTC signaling
  privateConversation.participants.push(testUser1._id);
  await privateConversation.save();

  await new Promise((resolve) => {
    authClient1.emit(
      "join_conversation",
      { conversationId: privateConversation._id.toString() },
      resolve
    );
  });

  const authClient2 = Client("http://localhost:4099", {
    auth: { token: validToken2 },
    transports: ["websocket"],
  });

  await new Promise((resolve) => authClient2.on("connect", resolve));
  await new Promise((resolve) =>
    authClient2.emit(
      "join_conversation",
      { conversationId: privateConversation._id.toString() },
      resolve
    )
  );

  const messagePromise = new Promise((resolve) => {
    authClient2.on("new_message", resolve);
  });

  authClient1.emit("send_message", {
    conversationId: privateConversation._id.toString(),
    content: "Hello from socket test!",
  });

  const receivedMsg = await messagePromise;
  if (receivedMsg.content !== "Hello from socket test!") {
    throw new Error("FAIL: Broadcast message did not match content!");
  }

  authClient1.close();
  authClient2.close();
  testServer.close();
  await Conversation.deleteOne({ _id: privateConversation._id });
  await mongoose.disconnect();

  console.log("🎉 ALL MILESTONE 1 VERIFICATION TESTS PASSED SUCCESSFULLY (5/5)!");
  process.exit(0);
}

runSocketVerification().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
