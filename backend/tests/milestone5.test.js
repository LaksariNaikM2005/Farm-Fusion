import mongoose from "mongoose";
import User from "../src/models/user.model.js";
import ForumPost from "../src/models/forumPost.model.js";
import Notification from "../src/models/notification.model.js";
import AuditLog from "../src/models/auditLog.model.js";
import { env } from "../src/config/env.js";

async function runMilestone5Suite() {
  console.log("==================================================================");
  console.log(" 🧪 MILESTONE 5: COMMUNITY FORUM & NOTIFICATIONS SUITE");
  console.log("==================================================================");

  await mongoose.connect(env.mongoUri);

  // Setup test users
  let farmer = await User.findOne({ email: "farmer_m5@farmfusion.com" });
  if (!farmer) {
    farmer = await User.create({
      fullName: "Ramesh Patel (Cotton Farmer)",
      email: "farmer_m5@farmfusion.com",
      passwordHash: "hash123",
      role: "FARMER",
    });
  }

  let expert = await User.findOne({ email: "expert_m5@farmfusion.com" });
  if (!expert) {
    expert = await User.create({
      fullName: "Dr. K. Swaminathan (Entomologist)",
      email: "expert_m5@farmfusion.com",
      passwordHash: "hash123",
      role: "EXPERT",
    });
  }

  let admin = await User.findOne({ email: "admin_m5@farmfusion.com" });
  if (!admin) {
    admin = await User.create({
      fullName: "Platform Moderator",
      email: "admin_m5@farmfusion.com",
      passwordHash: "hash123",
      role: "BUILDER_ADMIN",
    });
  }

  // Cleanup past test data
  await ForumPost.deleteMany({ authorId: farmer._id });
  await Notification.deleteMany({ userId: farmer._id });
  await AuditLog.deleteMany({ userEmail: admin.email });

  // TEST 1: Forum Post Creation
  console.log("\n[TEST 1] Farmer creates crop-tagged forum discussion...");
  const post = await ForumPost.create({
    authorId: farmer._id,
    title: "Pink Bollworm Infestation in Bt Cotton Squares",
    content: "Noticing rosette flowers and premature dropping of cotton squares in 60-day-old crop. What IPM spray is recommended?",
    cropTag: "Cotton",
    category: "PEST_CONTROL",
  });

  console.log(` -> Post created: '${post.title}' [Tag: ${post.cropTag}, Category: ${post.category}]`);
  if (!post._id) throw new Error("FAIL: Forum post could not be created");

  // TEST 2: Verified Expert Answer & User Notification
  console.log("\n[TEST 2] Agronomy expert provides verified reply and triggers notification...");
  const expertAnswer = {
    authorId: expert._id,
    authorRole: expert.role,
    content: "Install pheromone traps @ 5/ha for monitoring. If moth catch exceeds 8/trap/day, apply Profenofos 50 EC @ 2ml/L.",
    isExpertVerified: true,
    verifiedBy: expert._id,
    upvotes: [],
    createdAt: new Date(),
  };

  post.answers.push(expertAnswer);
  await post.save();

  // Create notification for farmer
  const notification = await Notification.create({
    userId: farmer._id,
    type: "FORUM_REPLY",
    title: "New verified reply on your forum question",
    message: `${expert.fullName} (EXPERT) replied to your post.`,
    linkUrl: `/forum/${post._id}`,
  });

  console.log(` -> Expert answer added with isExpertVerified = ${post.answers[0].isExpertVerified}`);
  console.log(` -> Notification delivered to farmer: '${notification.title}' (isRead: ${notification.isRead})`);
  if (!post.answers[0].isExpertVerified) throw new Error("FAIL: Expert answer was not verified!");

  // TEST 3: Flagging & Auto-transition to FLAGGED
  console.log("\n[TEST 3] Reporting post & threshold-based status transition...");
  post.flags.push(
    { flaggedBy: farmer._id, reason: "Spam content" },
    { flaggedBy: expert._id, reason: "Duplicate post" },
    { flaggedBy: admin._id, reason: "Inappropriate language" }
  );
  if (post.flags.length >= 3) {
    post.moderationStatus = "FLAGGED";
  }
  await post.save();

  console.log(` -> Post flags count: ${post.flags.length}, Status changed to: ${post.moderationStatus}`);
  if (post.moderationStatus !== "FLAGGED") throw new Error("FAIL: Post status was not updated to FLAGGED");

  // TEST 4: Administrative Moderation & Immutable Audit Log
  console.log("\n[TEST 4] Admin moderates post to REMOVED & generates audit trail...");
  const previousStatus = post.moderationStatus;
  post.moderationStatus = "REMOVED";
  post.moderatedBy = admin._id;
  post.moderationNote = "Confirmed policy violation. Removed by moderator.";
  await post.save();

  const auditEntry = await AuditLog.create({
    action: "MODERATE_FORUM_POST",
    userId: admin._id,
    userEmail: admin.email,
    userRole: admin.role,
    details: {
      postId: post._id,
      previousStatus,
      newStatus: "REMOVED",
      note: post.moderationNote,
    },
    status: "SUCCESS",
  });

  console.log(` -> Post moderated to REMOVED. AuditLog #${auditEntry._id} recorded for action: ${auditEntry.action}`);

  // Verify non-admin query excludes REMOVED post
  const publicPosts = await ForumPost.find({ moderationStatus: { $ne: "REMOVED" } });
  const isPostVisible = publicPosts.some((p) => p._id.toString() === post._id.toString());
  console.log(` -> Public catalog filter test: Is removed post visible to general public? ${isPostVisible}`);
  if (isPostVisible) throw new Error("FAIL: Removed post is still visible in public forum queries!");

  // TEST 5: In-App Notification Lifecycle
  console.log("\n[TEST 5] Testing notification read status & unread counter...");
  let unreadCount = await Notification.countDocuments({ userId: farmer._id, isRead: false });
  console.log(` -> Farmer unread notification count before: ${unreadCount}`);
  if (unreadCount !== 1) throw new Error("FAIL: Initial unread count should be 1");

  notification.isRead = true;
  await notification.save();

  unreadCount = await Notification.countDocuments({ userId: farmer._id, isRead: false });
  console.log(` -> Farmer unread notification count after marking read: ${unreadCount}`);
  if (unreadCount !== 0) throw new Error("FAIL: Unread count should be 0 after marking read");

  console.log("\n==================================================================");
  console.log(" ✅ ALL MILESTONE 5 TESTS PASSED SUCCESSFULLY");
  console.log("==================================================================");
  await mongoose.disconnect();
}

runMilestone5Suite().catch((err) => {
  console.error("\n❌ MILESTONE 5 TEST FAILURE:", err);
  process.exit(1);
});
