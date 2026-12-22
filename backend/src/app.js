import http from "http";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import morgan from "morgan";
import mongoose from "mongoose";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { initSocketServer } from "./socket.js";

import authRoutes from "./routes/auth.routes.js";
import healthRoutes from "./routes/health.routes.js";
import farmRoutes from "./routes/farm.routes.js";
import equipmentRoutes from "./routes/equipment.routes.js";
import consultationRoutes from "./routes/consultation.routes.js";
import externalRoutes from "./routes/external.routes.js";
import marketplaceRoutes from "./routes/marketplace.routes.js";
import farmerProfileRoutes from "./routes/farmerProfile.routes.js";
import soilTestRoutes from "./routes/soilTest.routes.js";
import cropCycleRoutes from "./routes/cropCycle.routes.js";
import farmFinanceRoutes from "./routes/farmFinance.routes.js";
import diseaseDiagnosisRoutes from "./routes/diseaseDiagnosis.routes.js";
import livestockRoutes from "./routes/livestock.routes.js";
import educationRoutes from "./routes/education.routes.js";
import forumRoutes from "./routes/forum.routes.js";
import notificationRoutes from "./routes/notification.routes.js";

// Migrated & Integrated 2.0 Ecosystem Routes
import adminRoutes from "./routes/admin.routes.js";
import orderRoutes from "./routes/order.routes.js";
import reviewRoutes from "./routes/review.routes.js";
import schemeRoutes from "./routes/scheme.routes.js";
import caseStudyRoutes from "./routes/caseStudy.routes.js";
import knowledgeRoutes from "./routes/knowledge.routes.js";
import chatRoutes from "./routes/chat.routes.js";
import analyticsRoutes from "./routes/analytics.routes.js";
import aiRoutes from "./routes/ai.routes.js";
import institutionRoutes from "./routes/institution.routes.js";
import monitoringRoutes from "./routes/monitoring.routes.js";
import createTreatmentRouter from "./routes/treatment.routes.js";
import { requireAuthentication, optionalAuthentication, requireRole } from "./middleware/rbac.middleware.js";
import { startRealTimeMonitoringLoop } from "./services/monitoringEngine.service.js";
import { startLifecycleSmsScheduler } from "./services/sms.service.js";

const app = express();
const httpServer = http.createServer(app);

// Initialize real-time Socket.IO server with authenticated handshake
const io = initSocketServer(httpServer);

// Global security middlewares
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow local development and env origin
      callback(null, true);
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));
app.use(morgan("dev"));

// Rate limiting
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(globalLimiter);

const authLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 60,
  message: "Too many auth attempts, try later.",
});
app.use("/api/v1/auth", authLimiter);

// Core route registration
app.use(healthRoutes);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/farms", farmRoutes);
app.use("/api/v1/soil-tests", soilTestRoutes);
app.use("/api/v1/crop-cycles", cropCycleRoutes);
app.use("/api/v1/finance", farmFinanceRoutes);
app.use("/api/v1/disease-diagnoses", diseaseDiagnosisRoutes);
app.use("/api/v1/disease", diseaseDiagnosisRoutes); // Alias
app.use("/api/v1/livestock", livestockRoutes);
app.use("/api/v1/veterinary", livestockRoutes); // Alias
app.use("/api/v1/education", educationRoutes);
app.use("/api/v1/student", educationRoutes); // Alias
app.use("/api/v1/forum", forumRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/equipment", equipmentRoutes);
app.use("/api/v1/consultations", consultationRoutes);
app.use("/api/v1/appointments", consultationRoutes); // Alias
app.use("/api/v1/external", externalRoutes);
app.use("/api/v1/marketplace", marketplaceRoutes);
app.use("/api/v1/products", marketplaceRoutes); // Alias
app.use("/api/v1/farmer-profile", farmerProfileRoutes);
app.use("/api/v1/crops", soilTestRoutes); // Alias for crop suitability/soil
app.use("/api/v1/lifecycle", cropCycleRoutes); // Alias
app.use("/api/v1/expenses", farmFinanceRoutes); // Alias

// Integrated Farm Fusion Intelligence Modules
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/reviews", reviewRoutes);
app.use("/api/v1/schemes", schemeRoutes);
app.use("/api/v1/cases", caseStudyRoutes);
app.use("/api/v1/knowledge", knowledgeRoutes);
app.use("/api/v1/chat", chatRoutes);
app.use("/api/v1/analytics", analyticsRoutes);
app.use("/api/v1/ai", aiRoutes);
app.use("/api/v1/institutions", institutionRoutes);
app.use("/api/v1/monitoring", monitoringRoutes);
app.use("/api/v1/automation", monitoringRoutes);

// Verified Plant Disease Treatment Solution Module
const treatmentRoutes = createTreatmentRouter({
  requireAuthentication,
  optionalAuthentication,
  requireRole,
});
app.use("/api/treatments", treatmentRoutes);
app.use("/api/v1/treatments", treatmentRoutes);

// Central error handling
app.use(errorHandler);

// Prevent unhandled promise rejections or exceptions from crashing the server
process.on("unhandledRejection", (reason, promise) => {
  console.error("⚠️ [UNHANDLED_REJECTION]", reason);
});

process.on("uncaughtException", (err) => {
  console.error("⚠️ [UNCAUGHT_EXCEPTION]", err);
  if (err?.code === "EADDRINUSE") {
    process.exit(1);
  }
});

// Connect DB and start HTTP + Socket.IO server
if (process.env.NODE_ENV !== "test") {
  httpServer.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`❌ Port ${env.port} is already in use. Stop the existing process on port ${env.port} or set PORT in backend/.env.`);
      process.exit(1);
    }
    console.error("❌ HTTP server error:", err);
  });

  mongoose
    .connect(env.mongoUri)
    .then(() => {
      console.info("✅ Connected to MongoDB");
      httpServer.listen(env.port, () => {
        console.info(`🚀 Farm Fusion Backend & Socket.IO server listening on port ${env.port}`);
        startRealTimeMonitoringLoop(45000);
        startLifecycleSmsScheduler(60000);
      });
    })
    .catch((e) => {
      console.error("❌ MongoDB connection error:", e);
      process.exit(1);
    });
}

export { app, httpServer, io };
export default app;
