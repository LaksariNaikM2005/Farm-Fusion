import express from "express";
import mongoose from "mongoose";

const router = express.Router();

router.get("/api/v1/health", async (req, res) => {
  const dbState = mongoose.connection.readyState;
  const statusLabels = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };

  res.json({
    service: "backend",
    status: dbState === 1 ? "healthy" : "degraded",
    database: {
      status: statusLabels[dbState] || "unknown",
      readyState: dbState,
    },
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

router.get("/health", (req, res) => {
  res.redirect("/api/v1/health");
});

export default router;
