import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import User from "../models/user.model.js";

export const requireAuthentication = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    const err = new Error("Authentication token missing");
    err.statusCode = 401;
    err.code = "UNAUTHENTICATED";
    throw err;
  }
  const token = authHeader.split(" ")[1];
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const userId = payload.sub || payload.id || payload.userId;
    const user = await User.findById(userId).lean();
    if (!user || !user.isActive) {
      const err = new Error("User not found or account deactivated");
      err.statusCode = 401;
      err.code = "UNAUTHENTICATED";
      throw err;
    }
    req.user = user;
    next();
  } catch (e) {
    const err = new Error("Invalid or expired token");
    err.statusCode = 401;
    err.code = "UNAUTHENTICATED";
    throw err;
  }
});

// Alias for protect
export const protect = requireAuthentication;

export const optionalAuthentication = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return next();
  const token = authHeader.split(" ")[1];
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const userId = payload.sub || payload.id || payload.userId;
    const user = await User.findById(userId).lean();
    if (user && user.isActive) req.user = user;
  } catch {
    // Ignore invalid/expired token for optional auth
  }
  next();
};

export const requireRole = (...allowed) =>
  asyncHandler((req, res, next) => {
    const userRole = (req.user?.role || "").toUpperCase();
    const normalizedAllowed = allowed.map((r) => r.toUpperCase());

    // Admin alias mapping
    if (
      normalizedAllowed.includes("ADMIN") &&
      (userRole === "BUILDER_ADMIN" || userRole === "CLIENT_ADMIN" || userRole === "ADMIN")
    ) {
      return next();
    }
    // Expert alias mapping
    if (
      normalizedAllowed.includes("EXPERT") &&
      (userRole === "EXPERT" || userRole === "PROFESSOR" || userRole === "SCIENTIST")
    ) {
      return next();
    }

    if (!normalizedAllowed.includes(userRole)) {
      const err = new Error(`Access forbidden. Required role(s): ${allowed.join(", ")}`);
      err.statusCode = 403;
      err.code = "FORBIDDEN";
      throw err;
    }
    next();
  });

export const requireVerifiedSpecialist = asyncHandler((req, res, next) => {
  const userRole = (req.user?.role || "").toUpperCase();
  if (["BUILDER_ADMIN", "CLIENT_ADMIN", "ADMIN"].includes(userRole)) {
    return next();
  }
  if (["EXPERT", "PROFESSOR", "SCIENTIST"].includes(userRole)) {
    const status = req.user.expertVerificationStatus;
    if (status === "PENDING" || status === "REJECTED") {
      const err = new Error(
        `Specialist account verification status is '${status}'. Administrator approval is required before performing this action.`
      );
      err.statusCode = 403;
      err.code = "SPECIALIST_NOT_VERIFIED";
      throw err;
    }
  }
  next();
});

export const requireOrganizationScope = (orgIdParam = "organizationId") =>
  asyncHandler((req, res, next) => {
    const userRole = (req.user.role || "").toUpperCase();
    if (userRole === "BUILDER_ADMIN" || userRole === "ADMIN") {
      return next(); // Platform super-admin bypasses single-tenant org boundaries
    }
    const targetOrgId = req.params[orgIdParam] || req.body[orgIdParam];
    if (targetOrgId && req.user.organizationId?.toString() !== targetOrgId.toString()) {
      const err = new Error("Access forbidden outside organizational tenancy scope");
      err.statusCode = 403;
      err.code = "TENANCY_BREACH";
      throw err;
    }
    next();
  });
