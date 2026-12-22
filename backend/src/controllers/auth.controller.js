import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User, { ROLES } from "../models/user.model.js";
import Organization from "../models/organization.model.js";
import Institution from "../models/institution.model.js";
import InstitutionVerificationRequest from "../models/institutionVerificationRequest.model.js";
import Invitation from "../models/invitation.model.js";
import AuditLog from "../models/auditLog.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validatePassword } from "../utils/passwordPolicy.js";
import { isValidPhone, normalizePhone } from "../utils/phone.js";
import { generateUniqueCode, hashCode, isAdminRole, resolveExpiryLimit } from "../utils/adminCode.js";
import { env } from "../config/env.js";

const MAX_FAILED_INVITE_ATTEMPTS = 5;
const INVITE_LOCKOUT_MS = 15 * 60 * 1000;
const inviteIpAttempts = new Map();

function getClientIp(req) {
  return (
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.ip ||
    req.socket?.remoteAddress ||
    "unknown"
  );
}

function recordFailedIpAttempt(ip) {
  const now = Date.now();
  const entry = inviteIpAttempts.get(ip);
  if (!entry || now - entry.windowStart > INVITE_LOCKOUT_MS) {
    inviteIpAttempts.set(ip, { count: 1, windowStart: now });
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

function isIpLockedOut(ip) {
  const entry = inviteIpAttempts.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.windowStart > INVITE_LOCKOUT_MS) {
    inviteIpAttempts.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILED_INVITE_ATTEMPTS;
}

async function handleFailedCodeAttempt({ clientIp, cleanEmail, codeHash, purpose }) {
  recordFailedIpAttempt(clientIp);

  const purposeFilter = purpose === "ADMIN_PASSWORD_RESET" ? { purpose: "ADMIN_PASSWORD_RESET" } : { purpose: { $ne: "ADMIN_PASSWORD_RESET" } };
  const matchedPending = await Invitation.findOneAndUpdate(
    {
      $or: [{ invitedEmail: cleanEmail }, { codeHash }],
      ...purposeFilter,
      status: "PENDING",
    },
    { $inc: { failedAttempts: 1 } },
    { new: true }
  );

  if (matchedPending && matchedPending.failedAttempts >= MAX_FAILED_INVITE_ATTEMPTS) {
    await Invitation.updateOne(
      { _id: matchedPending._id, status: "PENDING" },
      { $set: { status: "REVOKED", revokedAt: new Date() } }
    );
    await AuditLog.create({
      action: purpose === "ADMIN_PASSWORD_RESET" ? "ADMIN_PASSWORD_RESET_REVOKED" : "INVITATION_REVOKED",
      organizationId: matchedPending.organizationId,
      resourceType: "Invitation",
      resourceId: String(matchedPending._id),
      userEmail: cleanEmail,
      ipAddress: clientIp,
      status: "BLOCKED",
      metadata: { reason: "BRUTE_FORCE_LOCKOUT", failedAttempts: matchedPending.failedAttempts, purpose },
    });
  }
}

function buildSafeUserPayload(user) {
  return {
    _id: user._id,
    id: user._id,
    name: user.fullName,
    fullName: user.fullName,
    email: user.email || "",
    phone: user.phone || "",
    role: user.role,
    organizationId: user.organizationId || null,
    institutionId: user.institutionId || null,
    institutionCode: user.institutionCode || "",
    institutionName: user.institutionName || "",
    institutionVerificationStatus: user.institutionVerificationStatus || "UNVERIFIED",
    accountStatus: user.accountStatus || "ACTIVE",
    emailVerified: Boolean(user.emailVerified),
    expertVerificationStatus: user.expertVerificationStatus || "NOT_REQUIRED",
    isVerified: Boolean(user.isVerified),
  };
}

async function resolveSubmittedInstitution({ institutionId, institutionCode, institutionName }) {
  let matchedInst = null;
  if (institutionId) {
    matchedInst = await Institution.findById(institutionId).lean().catch(() => null);
  }
  if (!matchedInst && institutionCode) {
    matchedInst = await Institution.findOne({ institution_id: String(institutionCode).trim() }).lean();
  }
  const resolvedName = matchedInst?.institution_name || (institutionName ? String(institutionName).trim() : "");
  return {
    institutionId: matchedInst?._id || undefined,
    institutionCode: matchedInst?.institution_id || "",
    institutionName: resolvedName,
    hasSubmission: Boolean(matchedInst || resolvedName),
  };
}

/**
 * Generate cryptographic single-use invitation code
 * POST /api/v1/auth/invitations/generate
 * Admin invitations (BUILDER_ADMIN / CLIENT_ADMIN) are strictly restricted to Super Admin (BUILDER_ADMIN) only.
 */
export const generateInvitation = asyncHandler(async (req, res) => {
  const {
    invitedEmail,
    invitedRole,
    organizationId,
    expiresIn,
    expiryMinutes,
    expiryHours,
    expiryDays,
  } = req.body;

  if (!invitedEmail || !invitedRole) {
    const err = new Error("invitedEmail and invitedRole are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const normalizedRole = String(invitedRole).toUpperCase().trim();
  const validInviteRoles = Object.values(ROLES);
  if (!validInviteRoles.includes(normalizedRole)) {
    const err = new Error(`Invalid invitedRole '${normalizedRole}'`);
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const requesterRole = (req.user.role || "").toUpperCase();
  let resolvedOrgId = organizationId || req.user.organizationId || undefined;

  // Super Admin ONLY gate for inviting any administrative role (BUILDER_ADMIN or CLIENT_ADMIN)
  if (requesterRole !== ROLES.BUILDER_ADMIN && isAdminRole(normalizedRole)) {
    const err = new Error("Only a Super Admin (BUILDER_ADMIN) can generate admin invitation codes");
    err.statusCode = 403;
    err.code = "FORBIDDEN_ROLE_ELEVATION";
    throw err;
  }

  // RBAC validation: CLIENT_ADMIN cannot cross organizations
  if (requesterRole === ROLES.CLIENT_ADMIN) {
    if (organizationId && String(organizationId) !== String(req.user.organizationId)) {
      const err = new Error("CLIENT_ADMIN cannot issue invitations for another organization");
      err.statusCode = 403;
      err.code = "ORG_BOUNDARY_VIOLATION";
      throw err;
    }
    resolvedOrgId = req.user.organizationId;
  }

  // CLIENT_ADMIN invitations MUST be linked to a valid, ACTIVE Organization
  if (normalizedRole === ROLES.CLIENT_ADMIN && !resolvedOrgId) {
    const err = new Error("CLIENT_ADMIN invitations must be bound to an ACTIVE organizationId");
    err.statusCode = 400;
    err.code = "ORGANIZATION_REQUIRED";
    throw err;
  }

  if (resolvedOrgId) {
    const org = await Organization.findById(resolvedOrgId).lean();
    if (!org || org.status !== "ACTIVE") {
      const err = new Error("Referenced organization does not exist or is not ACTIVE");
      err.statusCode = 400;
      err.code = "INVALID_ORGANIZATION";
      throw err;
    }
  }

  const { expiresAt, expiresInMinutes } = resolveExpiryLimit(
    { expiresIn, expiryMinutes, expiryHours, expiryDays },
    7 * 24 * 60 * 60 * 1000
  );
  const { code, codeHash } = await generateUniqueCode("FF");

  const invitation = await Invitation.create({
    codeHash,
    purpose: "INVITE",
    invitedEmail: invitedEmail.toLowerCase().trim(),
    invitedRole: normalizedRole,
    organizationId: resolvedOrgId,
    invitedBy: req.user._id,
    expiresAt,
    expiresInMinutes,
    status: "PENDING",
  });

  await AuditLog.create({
    action: "INVITATION_CREATED",
    actorUserId: req.user._id,
    userId: req.user._id,
    userEmail: req.user.email,
    userRole: req.user.role,
    organizationId: invitation.organizationId,
    resourceType: "Invitation",
    resourceId: String(invitation._id),
    ipAddress: getClientIp(req),
    status: "SUCCESS",
    details: {
      invitationId: invitation._id,
      invitedEmail: invitation.invitedEmail,
      invitedRole: invitation.invitedRole,
      expiresAt,
      expiresInMinutes,
    },
  });

  res.status(201).json({
    success: true,
    data: {
      invitationId: invitation._id,
      code, // Displayed once to admin to share
      purpose: invitation.purpose,
      invitedEmail: invitation.invitedEmail,
      invitedRole: invitation.invitedRole,
      organizationId: invitation.organizationId || null,
      expiresAt,
      expiresInMinutes,
    },
  });
});

/**
 * Super Admin ONLY: Generate a unique, time-limited code to reset an admin's password
 * POST /api/v1/auth/admin/password-reset/generate
 */
export const generateAdminPasswordResetCode = asyncHandler(async (req, res) => {
  const requesterRole = (req.user?.role || "").toUpperCase();
  if (requesterRole !== ROLES.BUILDER_ADMIN) {
    const err = new Error("Only a Super Admin (BUILDER_ADMIN) can generate admin password reset codes");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const rawEmail = req.body.targetEmail || req.body.email;
  if (!rawEmail || !String(rawEmail).trim()) {
    const err = new Error("targetEmail is required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const cleanEmail = String(rawEmail).toLowerCase().trim();
  const targetAdmin = await User.findOne({ email: cleanEmail }).lean();

  if (!targetAdmin || !isAdminRole(targetAdmin.role)) {
    const err = new Error("Target active admin account not found");
    err.statusCode = 404;
    err.code = "ADMIN_NOT_FOUND";
    throw err;
  }

  if (!targetAdmin.isActive || targetAdmin.accountStatus === "SUSPENDED" || targetAdmin.accountStatus === "REJECTED") {
    const err = new Error("Target admin account is suspended or inactive");
    err.statusCode = 400;
    err.code = "ACCOUNT_INACTIVE";
    throw err;
  }

  const { expiresAt, expiresInMinutes } = resolveExpiryLimit(
    {
      expiresIn: req.body.expiresIn,
      expiryMinutes: req.body.expiryMinutes,
      expiryHours: req.body.expiryHours,
      expiryDays: req.body.expiryDays,
    },
    30 * 60 * 1000 // Default 30-minute time limit for password reset
  );

  // Supersede any previously pending password reset code for this admin
  await Invitation.updateMany(
    {
      invitedEmail: cleanEmail,
      purpose: "ADMIN_PASSWORD_RESET",
      status: "PENDING",
    },
    { $set: { status: "REVOKED", revokedAt: new Date() } }
  );

  const { code, codeHash } = await generateUniqueCode("FFR");

  const resetRecord = await Invitation.create({
    codeHash,
    purpose: "ADMIN_PASSWORD_RESET",
    targetUserId: targetAdmin._id,
    invitedEmail: cleanEmail,
    invitedRole: targetAdmin.role,
    organizationId: targetAdmin.organizationId,
    invitedBy: req.user._id,
    expiresAt,
    expiresInMinutes,
    status: "PENDING",
  });

  await AuditLog.create({
    action: "ADMIN_PASSWORD_RESET_CODE_CREATED",
    actorUserId: req.user._id,
    targetUserId: targetAdmin._id,
    userId: req.user._id,
    userEmail: req.user.email,
    userRole: req.user.role,
    organizationId: targetAdmin.organizationId,
    resourceType: "Invitation",
    resourceId: String(resetRecord._id),
    ipAddress: getClientIp(req),
    status: "SUCCESS",
    details: {
      resetCodeId: resetRecord._id,
      targetEmail: cleanEmail,
      targetRole: targetAdmin.role,
      expiresAt,
      expiresInMinutes,
    },
  });

  res.status(201).json({
    success: true,
    data: {
      resetCodeId: resetRecord._id,
      code,
      purpose: resetRecord.purpose,
      targetEmail: cleanEmail,
      targetRole: targetAdmin.role,
      expiresAt,
      expiresInMinutes,
    },
  });
});

/**
 * Confirm Admin Password Reset using Super-Admin-generated unique, time-limited code
 * POST /api/v1/auth/admin/password-reset/confirm
 */
export const confirmAdminPasswordReset = asyncHandler(async (req, res) => {
  const { code, email } = req.body;
  const newPassword = req.body.newPassword || req.body.password;
  const clientIp = getClientIp(req);

  if (isIpLockedOut(clientIp)) {
    const err = new Error("Too many failed reset attempts from this IP. Try again later.");
    err.statusCode = 429;
    err.code = "RESET_RATE_LIMITED";
    throw err;
  }

  if (!code || !email || !newPassword) {
    const err = new Error("Code, email, and newPassword are required");
    err.statusCode = 400;
    err.code = "BAD_REQUEST";
    throw err;
  }

  const basePasswordCheck = validatePassword(newPassword);
  if (!basePasswordCheck.valid) {
    const err = new Error(basePasswordCheck.message);
    err.statusCode = 400;
    err.code = "WEAK_PASSWORD";
    throw err;
  }

  const cleanEmail = String(email).toLowerCase().trim();
  const codeHash = hashCode(code);

  const resetRecord = await Invitation.findOneAndUpdate(
    {
      codeHash,
      invitedEmail: cleanEmail,
      purpose: "ADMIN_PASSWORD_RESET",
      status: "PENDING",
      expiresAt: { $gt: new Date() },
    },
    { $set: { status: "ACCEPTED", acceptedAt: new Date() } },
    { new: true }
  );

  if (!resetRecord) {
    await handleFailedCodeAttempt({
      clientIp,
      cleanEmail,
      codeHash,
      purpose: "ADMIN_PASSWORD_RESET",
    });

    const err = new Error("Invalid, expired, or already-used admin password reset code");
    err.statusCode = 400;
    err.code = "RESET_CODE_INVALID";
    throw err;
  }

  const targetAdmin = await User.findById(resetRecord.targetUserId).select("+passwordHash");
  if (
    !targetAdmin ||
    !isAdminRole(targetAdmin.role) ||
    !targetAdmin.isActive ||
    targetAdmin.accountStatus === "SUSPENDED" ||
    targetAdmin.accountStatus === "REJECTED"
  ) {
    const err = new Error("Target admin account is not eligible for password reset");
    err.statusCode = 404;
    err.code = "ADMIN_NOT_FOUND";
    throw err;
  }

  if (String(targetAdmin.role).toUpperCase() === ROLES.BUILDER_ADMIN) {
    const adminPasswordCheck = validatePassword(newPassword, { isBuilderAdmin: true });
    if (!adminPasswordCheck.valid) {
      await Invitation.updateOne(
        { _id: resetRecord._id },
        { $set: { status: "PENDING" }, $unset: { acceptedAt: 1 } }
      );
      const err = new Error(adminPasswordCheck.message);
      err.statusCode = 400;
      err.code = "WEAK_PASSWORD";
      throw err;
    }
  }

  targetAdmin.passwordHash = await bcrypt.hash(newPassword, 12);
  await targetAdmin.save();

  inviteIpAttempts.delete(clientIp);

  await AuditLog.create({
    action: "ADMIN_PASSWORD_RESET_COMPLETED",
    actorUserId: resetRecord.invitedBy || targetAdmin._id,
    targetUserId: targetAdmin._id,
    userId: targetAdmin._id,
    userEmail: targetAdmin.email,
    userRole: targetAdmin.role,
    organizationId: targetAdmin.organizationId,
    resourceType: "Invitation",
    resourceId: String(resetRecord._id),
    ipAddress: clientIp,
    status: "SUCCESS",
    details: {
      resetCodeId: resetRecord._id,
      targetEmail: targetAdmin.email,
      targetRole: targetAdmin.role,
    },
  });

  res.json({
    success: true,
    message: "Admin password reset successfully. You can now sign in with your new password.",
  });
});

function validateContactFields(role, rawEmail, rawPhone) {
  const cleanEmail = typeof rawEmail === "string" && rawEmail.trim() ? rawEmail.trim().toLowerCase() : undefined;
  const cleanPhone = normalizePhone(rawPhone || "");
  const isFarmer = role === ROLES.FARMER;

  if (!cleanPhone || !isValidPhone(cleanPhone)) {
    const err = new Error("A valid phone number (10-15 digits) is required");
    err.statusCode = 400;
    err.code = "PHONE_REQUIRED";
    throw err;
  }

  if (!isFarmer && !cleanEmail) {
    const err = new Error(`Both email address and phone number are required for ${role} registration`);
    err.statusCode = 400;
    err.code = "EMAIL_AND_PHONE_REQUIRED";
    throw err;
  }

  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    const err = new Error("Please enter a valid email address");
    err.statusCode = 400;
    err.code = "INVALID_EMAIL";
    throw err;
  }

  return { cleanEmail, cleanPhone };
}

async function ensureUniqueContact(cleanEmail, cleanPhone) {
  const checks = [{ phone: cleanPhone }];
  if (cleanEmail) checks.push({ email: cleanEmail });
  const existing = await User.findOne({ $or: checks }).lean();
  if (existing) {
    const duplicateField = cleanEmail && existing.email === cleanEmail ? "email" : "phone number";
    const err = new Error(`An account with this ${duplicateField} already exists`);
    err.statusCode = 409;
    err.code = "ACCOUNT_EXISTS";
    throw err;
  }
}

/**
 * Accept invitation and create account
 * POST /api/v1/auth/invitations/accept
 */
export const acceptInvitation = asyncHandler(async (req, res) => {
  const { code, email, phone, password, fullName } = req.body;
  const clientIp = getClientIp(req);

  if (isIpLockedOut(clientIp)) {
    const err = new Error("Too many failed invitation attempts from this IP. Try again later.");
    err.statusCode = 429;
    err.code = "INVITATION_RATE_LIMITED";
    throw err;
  }

  if (!code || !email || !phone || !password) {
    const err = new Error("Code, email, phone number, and password are required");
    err.statusCode = 400;
    err.code = "BAD_REQUEST";
    throw err;
  }

  if (!isValidPhone(phone)) {
    const err = new Error("A valid phone number (10-15 digits) is required");
    err.statusCode = 400;
    err.code = "PHONE_REQUIRED";
    throw err;
  }

  const basePasswordCheck = validatePassword(password);
  if (!basePasswordCheck.valid) {
    const err = new Error(basePasswordCheck.message);
    err.statusCode = 400;
    err.code = "WEAK_PASSWORD";
    throw err;
  }

  const cleanEmail = email.toLowerCase().trim();
  const cleanPhone = normalizePhone(phone);
  const codeHash = hashCode(code);

  await ensureUniqueContact(cleanEmail, cleanPhone);

  // Atomic lookup and state update to prevent replay race conditions
  const invitation = await Invitation.findOneAndUpdate(
    {
      codeHash,
      invitedEmail: cleanEmail,
      purpose: { $ne: "ADMIN_PASSWORD_RESET" },
      status: "PENDING",
      expiresAt: { $gt: new Date() },
    },
    { $set: { status: "ACCEPTED", acceptedAt: new Date() } },
    { new: true }
  );

  if (!invitation) {
    await handleFailedCodeAttempt({
      clientIp,
      cleanEmail,
      codeHash,
      purpose: "INVITE",
    });

    const err = new Error("Invalid, expired, or already-redeemed invitation code");
    err.statusCode = 400;
    err.code = "INVITATION_INVALID";
    throw err;
  }

  // BUILDER_ADMIN accounts require NIST SP 800-63B 12+ complex or 15+ passphrase
  if (invitation.invitedRole === ROLES.BUILDER_ADMIN) {
    const adminPasswordCheck = validatePassword(password, { isBuilderAdmin: true });
    if (!adminPasswordCheck.valid) {
      await Invitation.updateOne(
        { _id: invitation._id },
        { $set: { status: "PENDING" }, $unset: { acceptedAt: 1 } }
      );
      const err = new Error(adminPasswordCheck.message);
      err.statusCode = 400;
      err.code = "WEAK_PASSWORD";
      throw err;
    }
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const isSpecialistRole = [ROLES.EXPERT, ROLES.PROFESSOR, ROLES.SCIENTIST].includes(invitation.invitedRole);

  // Never trust req.body.role or req.body.organizationId: always take from verified invitation
  const user = await User.create({
    fullName: (fullName || invitation.invitedEmail.split("@")[0]).trim(),
    email: invitation.invitedEmail,
    phone: cleanPhone,
    passwordHash,
    role: invitation.invitedRole,
    organizationId: invitation.organizationId,
    isActive: true,
    accountStatus: "ACTIVE",
    emailVerified: true,
    expertVerificationStatus: isSpecialistRole ? "VERIFIED" : "NOT_REQUIRED",
    isVerified: isSpecialistRole,
  });

  inviteIpAttempts.delete(clientIp);

  await AuditLog.create({
    action: "INVITATION_ACCEPTED",
    actorUserId: user._id,
    targetUserId: user._id,
    userId: user._id,
    userEmail: user.email,
    userRole: user.role,
    organizationId: user.organizationId,
    resourceType: "Invitation",
    resourceId: String(invitation._id),
    ipAddress: clientIp,
    status: "SUCCESS",
    details: {
      invitationId: invitation._id,
      invitedRole: invitation.invitedRole,
      organizationId: invitation.organizationId,
    },
  });

  const token = jwt.sign({ sub: user._id, role: user.role }, env.jwtSecret, {
    expiresIn: "7d",
  });

  const safeUser = buildSafeUserPayload(user);
  res.status(201).json({
    success: true,
    token,
    user: safeUser,
    data: {
      token,
      user: safeUser,
    },
  });
});

/**
 * Public User Registration
 * POST /api/v1/auth/register
 *
 * STRICT RULE:
 * - No invitation required for FARMER (phone required, email optional).
 * - STUDENT requires both email and phone.
 * - Any privileged role returns 403 and logs AuditLog alert.
 */
export const register = asyncHandler(async (req, res) => {
  const fullName = req.body.fullName || req.body.name;
  const {
    email,
    password,
    role = "FARMER",
    location,
    phone,
    institutionId,
    institutionCode,
    institutionName,
    institutionProof,
    department,
    enrollmentOrEmployeeId,
  } = req.body;

  if (!fullName || !password) {
    const err = new Error("fullName and password are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const requestedRole = (role || "FARMER").toUpperCase().trim();
  const allowedPublicRoles = [ROLES.FARMER, ROLES.STUDENT];

  if (!allowedPublicRoles.includes(requestedRole)) {
    await AuditLog.create({
      action: "BLOCKED_PRIVILEGED_PUBLIC_REGISTRATION",
      userEmail: typeof email === "string" ? email.toLowerCase().trim() : undefined,
      userRole: requestedRole,
      resourceType: "User",
      ipAddress: getClientIp(req),
      status: "BLOCKED",
      details: {
        requestedRole,
        endpoint: "/api/v1/auth/register",
      },
    });

    const err = new Error(
      `Public registration for role '${requestedRole}' is prohibited. Administrative roles require a cryptographic invitation code, and specialist roles must apply through credential verification.`
    );
    err.statusCode = 403;
    err.code = "UNAUTHORIZED_PUBLIC_ROLE";
    throw err;
  }

  const { cleanEmail, cleanPhone } = validateContactFields(requestedRole, email, phone);

  const pwCheck = validatePassword(password);
  if (!pwCheck.valid) {
    const err = new Error(pwCheck.message);
    err.statusCode = 400;
    err.code = "WEAK_PASSWORD";
    throw err;
  }

  await ensureUniqueContact(cleanEmail, cleanPhone);

  const instInfo = await resolveSubmittedInstitution({ institutionId, institutionCode, institutionName });
  const passwordHash = await bcrypt.hash(password, 12);

  // Never automatically mark institutionVerificationStatus as VERIFIED on registration
  const user = await User.create({
    fullName: fullName.trim(),
    email: cleanEmail,
    phone: cleanPhone,
    passwordHash,
    role: requestedRole,
    location: location ? String(location).trim() : "",
    institutionId: instInfo.institutionId,
    institutionCode: instInfo.institutionCode,
    institutionName: instInfo.institutionName,
    institutionVerificationStatus: instInfo.hasSubmission ? "PENDING" : "UNVERIFIED",
    institutionProof: institutionProof ? String(institutionProof).trim() : "",
    isActive: true,
    accountStatus: "ACTIVE",
    emailVerified: false,
    expertVerificationStatus: "NOT_REQUIRED",
  });

  if (requestedRole === ROLES.STUDENT && instInfo.hasSubmission) {
    await InstitutionVerificationRequest.create({
      userId: user._id,
      requestedRole: "STUDENT",
      institutionRef: instInfo.institutionId,
      institution_id: instInfo.institutionCode,
      submittedInstitutionName: instInfo.institutionName,
      department: department ? String(department).trim() : "",
      enrollmentOrEmployeeId: enrollmentOrEmployeeId ? String(enrollmentOrEmployeeId).trim() : "",
      credentialProof: institutionProof ? String(institutionProof).trim() : "",
      institutionalEmail: cleanEmail || "",
      status: "PENDING",
    });
  }

  await AuditLog.create({
    action: "PUBLIC_USER_REGISTERED",
    actorUserId: user._id,
    targetUserId: user._id,
    userId: user._id,
    userEmail: user.email || user.phone,
    userRole: user.role,
    resourceType: "User",
    resourceId: String(user._id),
    ipAddress: getClientIp(req),
    status: "SUCCESS",
  });

  const token = jwt.sign({ sub: user._id, role: user.role }, env.jwtSecret, {
    expiresIn: "7d",
  });

  const safeUser = buildSafeUserPayload(user);
  res.status(201).json({
    success: true,
    token,
    user: safeUser,
    data: {
      token,
      user: safeUser,
    },
  });
});

/**
 * Public Specialist / Faculty / Researcher Application (Path B)
 * POST /api/v1/auth/specialist-apply
 * Accepts EXPERT, PROFESSOR, SCIENTIST with credentials (both email and phone required).
 */
export const applySpecialist = asyncHandler(async (req, res) => {
  const fullName = req.body.fullName || req.body.name;
  const {
    email,
    password,
    role = "EXPERT",
    specialization,
    experience,
    consultationFee,
    degreeProof,
    licenseProof,
    institutionId,
    institutionCode,
    institutionName,
    institutionProof,
    department,
    enrollmentOrEmployeeId,
    organizationId,
    location,
    phone,
    bio,
  } = req.body;

  if (!fullName || !password) {
    const err = new Error("fullName and password are required");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const requestedRole = String(role || "EXPERT").toUpperCase().trim();
  const allowedSpecialistRoles = [ROLES.EXPERT, ROLES.PROFESSOR, ROLES.SCIENTIST];

  if (!allowedSpecialistRoles.includes(requestedRole)) {
    await AuditLog.create({
      action: "BLOCKED_PRIVILEGED_PUBLIC_REGISTRATION",
      userEmail: typeof email === "string" ? email.toLowerCase().trim() : undefined,
      userRole: requestedRole,
      resourceType: "User",
      ipAddress: getClientIp(req),
      status: "BLOCKED",
      details: {
        requestedRole,
        endpoint: "/api/v1/auth/specialist-apply",
      },
    });

    const err = new Error(`Role '${requestedRole}' cannot apply via public specialist onboarding.`);
    err.statusCode = 403;
    err.code = "UNAUTHORIZED_PUBLIC_ROLE";
    throw err;
  }

  const { cleanEmail, cleanPhone } = validateContactFields(requestedRole, email, phone);

  if (!specialization || experience === undefined || experience === "" || (!degreeProof && !licenseProof)) {
    const err = new Error(
      "Specialization, years of experience, and degreeProof or licenseProof are required for specialist applications"
    );
    err.statusCode = 400;
    err.code = "CREDENTIALS_REQUIRED";
    throw err;
  }

  const pwCheck = validatePassword(password);
  if (!pwCheck.valid) {
    const err = new Error(pwCheck.message);
    err.statusCode = 400;
    err.code = "WEAK_PASSWORD";
    throw err;
  }

  let validatedOrgId;
  if (organizationId) {
    const org = await Organization.findById(organizationId).lean();
    if (!org || org.status !== "ACTIVE") {
      const err = new Error("Selected organization is invalid or inactive");
      err.statusCode = 400;
      err.code = "INVALID_ORGANIZATION";
      throw err;
    }
    validatedOrgId = org._id;
  }

  await ensureUniqueContact(cleanEmail, cleanPhone);

  const instInfo = await resolveSubmittedInstitution({ institutionId, institutionCode, institutionName });
  const passwordHash = await bcrypt.hash(password, 12);

  // Never mark institutionVerificationStatus VERIFIED automatically on application
  const user = await User.create({
    fullName: fullName.trim(),
    email: cleanEmail,
    phone: cleanPhone,
    passwordHash,
    role: requestedRole,
    organizationId: validatedOrgId,
    institutionId: instInfo.institutionId,
    institutionCode: instInfo.institutionCode,
    institutionName: instInfo.institutionName,
    institutionVerificationStatus: instInfo.hasSubmission ? "PENDING" : "UNVERIFIED",
    institutionProof: institutionProof ? String(institutionProof).trim() : (degreeProof || licenseProof || "").trim(),
    specialization: String(specialization).trim(),
    experience: Number(experience),
    consultationFee: consultationFee ? Number(consultationFee) : 0,
    degreeProof: degreeProof ? String(degreeProof).trim() : "",
    licenseProof: licenseProof ? String(licenseProof).trim() : "",
    location: location ? String(location).trim() : "",
    bio: bio ? String(bio).trim() : "",
    isActive: true,
    accountStatus: "PENDING",
    emailVerified: false,
    expertVerificationStatus: "PENDING",
    isVerified: false,
  });

  if (instInfo.hasSubmission) {
    await InstitutionVerificationRequest.create({
      userId: user._id,
      requestedRole,
      institutionRef: instInfo.institutionId,
      institution_id: instInfo.institutionCode,
      submittedInstitutionName: instInfo.institutionName,
      department: department ? String(department).trim() : "",
      enrollmentOrEmployeeId: enrollmentOrEmployeeId ? String(enrollmentOrEmployeeId).trim() : "",
      credentialProof: (institutionProof || degreeProof || licenseProof || "").trim(),
      institutionalEmail: cleanEmail || "",
      status: "PENDING",
    });
  }

  await AuditLog.create({
    action: "SPECIALIST_APPLICATION_SUBMITTED",
    actorUserId: user._id,
    targetUserId: user._id,
    userId: user._id,
    userEmail: user.email,
    userRole: user.role,
    organizationId: user.organizationId,
    resourceType: "User",
    resourceId: String(user._id),
    ipAddress: getClientIp(req),
    status: "SUCCESS",
    metadata: { specialization: user.specialization, experience: user.experience },
  });

  const safeUser = buildSafeUserPayload(user);
  res.status(201).json({
    success: true,
    message: "Application submitted. Privileges remain locked until an administrator verifies your credentials.",
    user: safeUser,
    data: { user: safeUser },
  });
});

/**
 * Update authenticated user profile
 * PUT /api/v1/auth/update-profile
 */
export const updateProfile = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const { name, fullName, phone, location, bio, specialization, experience, consultationFee, address, avatar, profileImage, languages } = req.body;

  const updateFields = {};
  const unsetFields = {};

  if (fullName || name) updateFields.fullName = String(fullName || name).trim();
  if (phone !== undefined) {
    const cleanPhone = String(phone).trim();
    if (cleanPhone) {
      updateFields.phone = cleanPhone;
    } else {
      unsetFields.phone = "";
    }
  }
  if (location !== undefined) updateFields.location = String(location).trim();
  if (bio !== undefined) updateFields.bio = String(bio).trim();
  if (specialization !== undefined) updateFields.specialization = String(specialization).trim();
  if (experience !== undefined && experience !== "") updateFields.experience = Number(experience);
  if (consultationFee !== undefined && consultationFee !== "") updateFields.consultationFee = Number(consultationFee);
  if (address !== undefined) updateFields.address = address;
  const nextImage = profileImage !== undefined ? profileImage : avatar;
  if (nextImage !== undefined) {
    if (typeof nextImage === "string" && nextImage.length > 3 * 1024 * 1024) {
      const err = new Error("Profile image is too large (max 2 MB).");
      err.statusCode = 400;
      err.code = "VALIDATION_ERROR";
      throw err;
    }
    updateFields.profileImage = nextImage;
  }
  if (Array.isArray(languages)) updateFields.languages = languages;

  const updateOps = {};
  if (Object.keys(updateFields).length > 0) updateOps.$set = updateFields;
  if (Object.keys(unsetFields).length > 0) updateOps.$unset = unsetFields;

  let user;
  try {
    user = await User.findByIdAndUpdate(userId, updateOps, { new: true, runValidators: true }).lean();
  } catch (dbErr) {
    if (dbErr?.code === 11000) {
      const err = new Error("That phone number is already linked to another account.");
      err.statusCode = 409;
      err.code = "DUPLICATE_FIELD";
      throw err;
    }
    throw dbErr;
  }

  if (!user) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }

  res.json({
    success: true,
    user: {
      _id: user._id,
      id: user._id,
      name: user.fullName,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      phone: user.phone || "",
      location: user.location || "",
      bio: user.bio || "",
      profileImage: user.profileImage || "",
      specialization: user.specialization || "",
      experience: user.experience || 0,
      consultationFee: user.consultationFee || 0,
      isVerified: Boolean(user.isVerified || user.expertVerificationStatus === "VERIFIED"),
      expertVerificationStatus: user.expertVerificationStatus,
      institutionName: user.institutionName || "",
      institutionId: user.institutionId || null,
      institutionCode: user.institutionCode || "",
      institutionVerificationStatus: user.institutionVerificationStatus || "UNVERIFIED",
      createdAt: user.createdAt,
    },
    message: "Profile updated successfully",
  });
});
