import User, { ROLES } from "../models/user.model.js";
import Organization, { ORGANIZATION_TYPES } from "../models/organization.model.js";
import Invitation from "../models/invitation.model.js";
import AuditLog from "../models/auditLog.model.js";
import Product from "../models/product.model.js";
import Order from "../models/order.model.js";
import Appointment from "../models/appointment.model.js";
import ForumPost from "../models/forumPost.model.js";
import Scheme from "../models/scheme.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// GET /api/v1/admin/analytics
export const getAnalytics = asyncHandler(async (req, res) => {
  const [totalUsers, totalProducts, totalOrders, totalAppointments, schemesCount, flaggedPostsCount, pendingAppointmentsCount] = await Promise.all([
    User.countDocuments({ isActive: true }),
    Product.countDocuments({ isActive: true }),
    Order.countDocuments(),
    Appointment.countDocuments(),
    Scheme.countDocuments({ isActive: true }),
    ForumPost.countDocuments({ moderationStatus: { $in: ["FLAGGED", "ACTIVE"] } }),
    Appointment.countDocuments({ status: { $in: ["REQUESTED", "pending"] } }),
  ]);

  const farmers = await User.countDocuments({ role: { $in: ["FARMER", "farmer"] } });
  const experts = await User.countDocuments({ role: { $in: ["EXPERT", "expert", "PROFESSOR", "SCIENTIST"] } });

  const revenueAgg = await Order.aggregate([
    { $match: { paymentStatus: { $in: ["paid", "PAID"] } } },
    { $group: { _id: null, total: { $sum: "$totalAmount" } } },
  ]);

  const monthlySales = await Order.aggregate([
    { $match: { paymentStatus: { $in: ["paid", "PAID"] } } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
        revenue: { $sum: "$totalAmount" },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    { $limit: 12 },
  ]);

  const recentOrders = await Order.find()
    .sort({ createdAt: -1 })
    .limit(5)
    .populate("buyer", "fullName email")
    .populate("buyerId", "fullName email");

  const recentUsersDocs = await User.find()
    .sort({ createdAt: -1 })
    .limit(5)
    .select("fullName email role createdAt")
    .lean();

  const recentUsers = recentUsersDocs.map((u) => ({
    ...u,
    name: u.fullName || u.name || "User",
  }));

  res.json({
    success: true,
    stats: {
      totalUsers,
      farmers,
      experts,
      totalProducts,
      totalOrders,
      totalAppointments,
      schemesCount,
      flaggedPostsCount,
      pendingAppointmentsCount,
      revenue: revenueAgg[0]?.total || 0,
    },
    monthlySales,
    recentOrders,
    recentUsers,
  });
});

// GET /api/v1/admin/users
export const getUsers = asyncHandler(async (req, res) => {
  const { role, page = 1, limit = 15, search } = req.query;
  const query = {};
  const requesterRole = (req.user?.role || "").toUpperCase();

  // Organization isolation: CLIENT_ADMIN sees only users in their own organization
  if (requesterRole === ROLES.CLIENT_ADMIN) {
    query.organizationId = req.user.organizationId || null;
  }

  if (role) {
    query.role = { $in: [role.toUpperCase(), role.toLowerCase()] };
  }
  if (search) {
    query.$or = [
      { fullName: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
    ];
  }
  const [userDocs, total] = await Promise.all([
    User.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .populate("organizationId", "name type status"),
    User.countDocuments(query),
  ]);
  const users = userDocs.map((u) => {
    const obj = u.toJSON ? u.toJSON() : { ...u };
    return { ...obj, name: obj.name || obj.fullName || "User" };
  });
  res.json({ success: true, users, total });
});

// PUT /api/v1/admin/users/:id
export const updateUser = asyncHandler(async (req, res) => {
  const { isActive, isVerified, role, organizationId } = req.body;
  const targetUser = await User.findById(req.params.id);
  if (!targetUser) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }

  const requesterRole = (req.user?.role || "").toUpperCase();

  // Security guard: CLIENT_ADMIN restrictions
  if (requesterRole === ROLES.CLIENT_ADMIN) {
    if (String(targetUser.organizationId) !== String(req.user.organizationId)) {
      const err = new Error("User belongs to another organization");
      err.statusCode = 403;
      err.code = "ORG_BOUNDARY_VIOLATION";
      throw err;
    }
    // Cannot elevate anyone to BUILDER_ADMIN or CLIENT_ADMIN
    if (role && (role.toUpperCase() === "BUILDER_ADMIN" || role.toUpperCase() === "CLIENT_ADMIN")) {
      const err = new Error("CLIENT_ADMIN cannot grant administrative roles");
      err.statusCode = 403;
      err.code = "FORBIDDEN_ROLE_ELEVATION";
      throw err;
    }
    // Cannot modify a BUILDER_ADMIN account
    if (targetUser.role === "BUILDER_ADMIN") {
      const err = new Error("CLIENT_ADMIN cannot modify platform superadmin accounts");
      err.statusCode = 403;
      err.code = "FORBIDDEN";
      throw err;
    }
    // Cannot change own role
    if (req.user._id.toString() === req.params.id && role && role !== req.user.role) {
      const err = new Error("Cannot modify your own administrative role");
      err.statusCode = 403;
      err.code = "FORBIDDEN";
      throw err;
    }
  }

  if (isActive !== undefined) {
    targetUser.isActive = isActive;
    targetUser.accountStatus = isActive ? "ACTIVE" : "SUSPENDED";
  }
  if (isVerified !== undefined) {
    targetUser.isVerified = isVerified;
    targetUser.expertVerificationStatus = isVerified ? "VERIFIED" : "PENDING";
  }
  if (role !== undefined && requesterRole === ROLES.BUILDER_ADMIN) {
    targetUser.role = role;
  }
  if (organizationId !== undefined && requesterRole === ROLES.BUILDER_ADMIN) {
    targetUser.organizationId = organizationId || undefined;
  }

  await targetUser.save();
  res.json({ success: true, user: targetUser });
});

// PATCH /api/v1/admin/users/:userId/verify
export const reviewSpecialistVerification = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { decision, notes } = req.body;

  if (!["VERIFIED", "REJECTED"].includes(decision)) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_DECISION", message: "Decision must be VERIFIED or REJECTED" },
    });
  }

  const targetUser = await User.findById(userId);
  if (!targetUser) {
    return res.status(404).json({
      success: false,
      error: { code: "USER_NOT_FOUND", message: "Target user not found" },
    });
  }

  // Enforce Client Admin organization boundary
  if (
    (req.user.role || "").toUpperCase() === ROLES.CLIENT_ADMIN &&
    String(targetUser.organizationId) !== String(req.user.organizationId)
  ) {
    return res.status(403).json({
      success: false,
      error: { code: "ORG_BOUNDARY_VIOLATION", message: "User belongs to another organization" },
    });
  }

  targetUser.expertVerificationStatus = decision;
  targetUser.isVerified = decision === "VERIFIED";
  if (decision === "VERIFIED") {
    targetUser.accountStatus = "ACTIVE";
    targetUser.isActive = true;
  }
  await targetUser.save();

  await AuditLog.create({
    actorUserId: req.user._id,
    userId: req.user._id,
    action: decision === "VERIFIED" ? "EXPERT_VERIFIED" : "SPECIALIST_REJECTED",
    targetUserId: targetUser._id,
    organizationId: targetUser.organizationId,
    resourceType: "User",
    resourceId: String(targetUser._id),
    ipAddress: req.ip,
    status: "SUCCESS",
    metadata: { decision, role: targetUser.role, notes: notes || "" },
  });

  return res.json({
    success: true,
    user: targetUser,
    data: {
      id: targetUser._id,
      status: targetUser.expertVerificationStatus,
      accountStatus: targetUser.accountStatus,
      isVerified: targetUser.isVerified,
    },
    message: `Specialist status updated to ${decision}`,
  });
});

// GET /api/v1/admin/invitations
export const listInvitations = asyncHandler(async (req, res) => {
  const filter = {};
  if ((req.user.role || "").toUpperCase() === ROLES.CLIENT_ADMIN) {
    filter.organizationId = req.user.organizationId || null;
    filter.purpose = { $ne: "ADMIN_PASSWORD_RESET" };
  } else if (req.query.purpose) {
    filter.purpose = String(req.query.purpose).toUpperCase();
  }
  if (req.query.status) {
    filter.status = String(req.query.status).toUpperCase();
  }

  const invitations = await Invitation.find(filter)
    .sort({ createdAt: -1 })
    .limit(50)
    .populate("organizationId", "name type")
    .populate("invitedBy", "fullName email")
    .lean();

  res.json({ success: true, invitations, data: invitations });
});

// PATCH /api/v1/admin/invitations/:invitationId/revoke
export const revokeInvitation = asyncHandler(async (req, res) => {
  const { invitationId } = req.params;
  const filter = { _id: invitationId, status: "PENDING" };

  // Client Admins can only revoke invitations within their own organization
  if ((req.user.role || "").toUpperCase() === ROLES.CLIENT_ADMIN) {
    filter.organizationId = req.user.organizationId;
  }

  const invitation = await Invitation.findOneAndUpdate(
    filter,
    { $set: { status: "REVOKED", revokedAt: new Date() } },
    { new: true }
  );

  if (!invitation) {
    return res.status(404).json({
      success: false,
      error: { code: "INVITE_NOT_FOUND", message: "Pending invitation not found or unauthorized" },
    });
  }

  await AuditLog.create({
    actorUserId: req.user._id,
    userId: req.user._id,
    action: "INVITATION_REVOKED",
    organizationId: invitation.organizationId,
    resourceType: "Invitation",
    resourceId: String(invitation._id),
    ipAddress: req.ip,
    status: "SUCCESS",
  });

  return res.json({ success: true, message: "Invitation revoked successfully", data: invitation });
});

// GET /api/v1/admin/organizations
export const listOrganizations = asyncHandler(async (req, res) => {
  const filter = {};
  if ((req.user.role || "").toUpperCase() === ROLES.CLIENT_ADMIN) {
    filter._id = req.user.organizationId || null;
  }
  const organizations = await Organization.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ success: true, organizations, data: organizations });
});

// POST /api/v1/admin/organizations (BUILDER_ADMIN only)
export const createOrganization = asyncHandler(async (req, res) => {
  const { name, type, location, contactEmail, allowClientAdminInvites } = req.body;
  const normalizedType = String(type || "").toUpperCase().trim();

  if (!name || !ORGANIZATION_TYPES.includes(normalizedType)) {
    const err = new Error(`name and valid type (${ORGANIZATION_TYPES.join(", ")}) are required`);
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const org = await Organization.create({
    name: name.trim(),
    type: normalizedType,
    status: "ACTIVE",
    allowClientAdminInvites: Boolean(allowClientAdminInvites),
    location: location ? String(location).trim() : "",
    contactEmail: contactEmail ? String(contactEmail).trim().toLowerCase() : "",
    createdBy: req.user._id,
  });

  res.status(201).json({ success: true, organization: org, data: org });
});

// PATCH /api/v1/admin/organizations/:orgId (BUILDER_ADMIN only)
export const updateOrganization = asyncHandler(async (req, res) => {
  const { status, allowClientAdminInvites, name, location } = req.body;
  const updates = {};
  if (status && ["ACTIVE", "SUSPENDED", "PENDING"].includes(String(status).toUpperCase())) {
    updates.status = String(status).toUpperCase();
  }
  if (allowClientAdminInvites !== undefined) {
    updates.allowClientAdminInvites = Boolean(allowClientAdminInvites);
  }
  if (name) updates.name = String(name).trim();
  if (location !== undefined) updates.location = String(location).trim();

  const org = await Organization.findByIdAndUpdate(req.params.orgId, { $set: updates }, { new: true });
  if (!org) {
    const err = new Error("Organization not found");
    err.statusCode = 404;
    err.code = "ORG_NOT_FOUND";
    throw err;
  }

  res.json({ success: true, organization: org, data: org });
});

// GET /api/v1/admin/orders
export const getAllOrders = asyncHandler(async (req, res) => {
  const { page = 1, limit = 15, status } = req.query;
  const query = {};
  if (status) query.status = status;
  const [orders, total] = await Promise.all([
    Order.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .populate("buyer", "fullName email")
      .populate("buyerId", "fullName email"),
    Order.countDocuments(query),
  ]);
  res.json({ success: true, orders, total });
});

// GET /api/v1/admin/appointments
export const getAllAppointments = asyncHandler(async (req, res) => {
  const { page = 1, limit = 15, status } = req.query;
  const statusMap = {
    pending: "REQUESTED",
    accepted: "CONFIRMED",
    confirmed: "CONFIRMED",
    in_progress: "IN_PROGRESS",
    completed: "COMPLETED",
    cancelled: "CANCELLED",
    rejected: "CANCELLED",
  };
  const normalizedStatus = status ? (statusMap[status.toLowerCase()] || status.toUpperCase()) : "";
  const query = normalizedStatus ? { status: normalizedStatus } : {};
  const [appointments, total] = await Promise.all([
    Appointment.find(query)
      .sort({ scheduledAt: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .populate("farmerId", "fullName email location")
      .populate("expertId", "fullName email specialization"),
    Appointment.countDocuments(query),
  ]);

  const formattedAppointments = appointments.map(apt => {
    const obj = apt.toObject ? apt.toObject() : { ...apt };
    const farmerName = obj.farmerId?.fullName || obj.farmer?.name || obj.farmer?.fullName || 'Farmer';
    const expertName = obj.expertId?.fullName || obj.expert?.name || obj.expert?.fullName || 'Expert';
    return {
      ...obj,
      date: obj.date || obj.scheduledAt || obj.createdAt,
      timeSlot: obj.timeSlot || (obj.durationMinutes ? `${obj.durationMinutes} mins` : "30 mins"),
      type: obj.type || "video",
      farmer: {
        _id: obj.farmerId?._id || obj.farmer?._id,
        name: farmerName,
        fullName: farmerName,
        email: obj.farmerId?.email || obj.farmer?.email,
        location: obj.farmerId?.location || "",
      },
      expert: {
        _id: obj.expertId?._id || obj.expert?._id,
        name: expertName,
        fullName: expertName,
        email: obj.expertId?.email || obj.expert?.email,
        specialization: obj.expertId?.specialization,
      },
    };
  });

  res.json({ success: true, appointments: formattedAppointments, data: formattedAppointments, total });
});

// GET /api/v1/admin/forum
export const getForumPosts = asyncHandler(async (req, res) => {
  const { page = 1, limit = 15 } = req.query;
  const [rawPosts, total] = await Promise.all([
    ForumPost.find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .populate("authorId", "fullName email role"),
    ForumPost.countDocuments(),
  ]);
  const posts = rawPosts.map((p) => {
    const obj = p.toObject ? p.toObject() : { ...p };
    return {
      ...obj,
      author: obj.authorId
        ? { _id: obj.authorId._id, name: obj.authorId.fullName || "Community Member", email: obj.authorId.email }
        : { name: "Community Member" },
      likes: obj.upvotes || [],
      comments: obj.answers || [],
      isActive: obj.moderationStatus !== "REMOVED",
    };
  });
  res.json({ success: true, posts, total });
});
