import Appointment from "../models/appointment.model.js";
import Conversation from "../models/conversation.model.js";
import Message from "../models/message.model.js";
import User from "../models/user.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  buildMeetingBundle,
  isValidGoogleMeetUrl,
  sendWhatsAppMessage,
} from "../services/meetingLinks.service.js";

const VALID_TOPICS = [
  "CROP_DISEASE",
  "SOIL_NUTRIENTS",
  "PEST_MANAGEMENT",
  "IRRIGATION",
  "ORGANIC_FARMING",
  "GOVERNMENT_SCHEMES",
  "YIELD_OPTIMIZATION",
  "GENERAL",
];

function combineDateAndTimeSlot(rawDate, timeSlot) {
  const base = new Date(rawDate);
  if (isNaN(base.getTime())) return base;
  if (!timeSlot) return base;
  const match = timeSlot.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return base;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const meridiem = match[3].toUpperCase();
  if (meridiem === "PM" && hours !== 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;
  base.setHours(hours, mins, 0, 0);
  return base;
}

/**
 * Book an expert consultation
 * POST /api/v1/consultations/appointments
 */
export const bookAppointment = asyncHandler(async (req, res) => {
  const expertId = req.body.expertId || req.body.expert;
  const rawSchedule = req.body.scheduledAt || req.body.date;
  const {
    durationMinutes = 30,
    topic,
    title,
    description,
    cropName,
    diagnosisId,
    timeSlot,
    type,
    meetingPlatform = "GOOGLE_MEET",
    googleMeetUrl = "",
    whatsappPhone = "",
  } = req.body;
  const resolvedTitle = (title || topic || "").trim();

  if (!expertId || !rawSchedule || !resolvedTitle) {
    const err = new Error("expertId, scheduledAt, and title are required");
    err.statusCode = 400;
    err.code = "BAD_REQUEST";
    throw err;
  }

  let scheduleDate = combineDateAndTimeSlot(rawSchedule, timeSlot);
  if (isNaN(scheduleDate.getTime())) {
    const err = new Error("scheduledAt must be a valid future date and time");
    err.statusCode = 400;
    err.code = "INVALID_SCHEDULE_TIME";
    throw err;
  }
  // If user selected today without a future timestamp, bump to next valid hour when UI sends today's date
  if (scheduleDate <= new Date()) {
    const now = new Date();
    if (scheduleDate.toDateString() === now.toDateString() && req.body.date && !req.body.scheduledAt) {
      scheduleDate = new Date(now.getTime() + 60 * 60 * 1000);
    } else {
      const err = new Error("scheduledAt must be a valid future date and time");
      err.statusCode = 400;
      err.code = "INVALID_SCHEDULE_TIME";
      throw err;
    }
  }

  // Verify target expert exists and possesses an expert role
  const expert = await User.findById(expertId).lean();
  if (!expert) {
    const err = new Error("Expert user not found");
    err.statusCode = 404;
    err.code = "EXPERT_NOT_FOUND";
    throw err;
  }

  const validExpertRoles = ["EXPERT", "PROFESSOR", "SCIENTIST", "CLIENT_ADMIN", "BUILDER_ADMIN"];
  if (!validExpertRoles.includes((expert.role || "").toUpperCase())) {
    const err = new Error(`User with role ${expert.role} cannot be booked for consultations`);
    err.statusCode = 400;
    err.code = "INVALID_CONSULTANT_ROLE";
    throw err;
  }

  if (["PENDING", "REJECTED"].includes(expert.expertVerificationStatus) || expert.accountStatus === "PENDING") {
    const err = new Error("Selected specialist is pending credential verification and cannot accept consultations yet");
    err.statusCode = 403;
    err.code = "EXPERT_NOT_VERIFIED";
    throw err;
  }

  // Conflict prevention: check if expert has an active appointment overlapping the slot
  const duration = Math.min(Math.max(15, Number(durationMinutes)), 120);
  const slotEndTime = new Date(scheduleDate.getTime() + duration * 60 * 1000);

  const existingConflict = await Appointment.findOne({
    expertId,
    status: { $in: ["REQUESTED", "CONFIRMED", "IN_PROGRESS"] },
    scheduledAt: {
      $lt: slotEndTime,
      $gt: new Date(scheduleDate.getTime() - 15 * 60 * 1000), // overlapping buffer
    },
  }).lean();

  if (existingConflict) {
    const err = new Error("The selected expert is not available at this time slot");
    err.statusCode = 409;
    err.code = "SLOT_UNAVAILABLE";
    throw err;
  }

  const normalizedTopic = topic && VALID_TOPICS.includes(topic.toUpperCase()) ? topic.toUpperCase() : "GENERAL";

  const validPlatforms = ["INTERNAL_WEBRTC", "GOOGLE_MEET", "WHATSAPP_CALL"];
  const safePlatform = validPlatforms.includes(String(meetingPlatform).toUpperCase())
    ? String(meetingPlatform).toUpperCase()
    : "GOOGLE_MEET";
  const safeMeetUrl = googleMeetUrl && isValidGoogleMeetUrl(googleMeetUrl) ? String(googleMeetUrl).trim() : "";

  const appointment = await Appointment.create({
    farmerId: req.user._id,
    expertId,
    scheduledAt: scheduleDate,
    durationMinutes: duration,
    topic: normalizedTopic,
    title: resolvedTitle,
    description,
    cropName,
    diagnosisId,
    type: type === "chat" ? "chat" : "video",
    meetingPlatform: safePlatform,
    googleMeetUrl: safeMeetUrl,
    whatsappPhone: String(whatsappPhone || req.user.phone || "").trim(),
    timeSlot: timeSlot || `${duration} mins`,
    fee: expert.consultationFee || 350,
    status: "REQUESTED",
  });

  const meetingBundle = buildMeetingBundle({
    appointment,
    farmer: req.user,
    expert,
    overridePhone: whatsappPhone || req.user.phone || expert.phone || "",
  });
  appointment.googleCalendarUrl = meetingBundle.googleCalendarUrl;
  appointment.whatsappUrl = meetingBundle.whatsappUrl;
  if (safeMeetUrl) appointment.meetLink = safeMeetUrl;
  await appointment.save();

  // Automatically initialize or link conversation room
  let conversation = await Conversation.findOne({
    appointmentId: appointment._id,
  });

  if (!conversation) {
    conversation = await Conversation.create({
      participants: [req.user._id, expertId],
      appointmentId: appointment._id,
    });
  }

  res.status(201).json({
    success: true,
    appointment,
    meetingLinks: meetingBundle,
    data: {
      appointment,
      meetingLinks: meetingBundle,
      conversationId: conversation._id,
      meetingRoomId: appointment.meetingRoomId,
    },
  });
});

/**
 * List consultations for the authenticated user
 * GET /api/v1/consultations/appointments
 */
export const getMyAppointments = asyncHandler(async (req, res) => {
  const { status, role } = req.query;
  const userId = req.user._id;

  const statusAliasMap = {
    PENDING: "REQUESTED",
    ACCEPTED: "CONFIRMED",
    REJECTED: "CANCELLED",
    DECLINED: "CANCELLED",
  };

  const filter = {};
  if (status) {
    const upper = status.toUpperCase();
    filter.status = statusAliasMap[upper] || upper;
  }

  // Filter based on whether user is querying as farmer, expert, or admin
  const isSpecialist = ["EXPERT", "PROFESSOR", "SCIENTIST"].includes((req.user.role || "").toUpperCase());
  if (role === "expert" || (isSpecialist && !role)) {
    filter.expertId = userId;
  } else if (role === "farmer" || !isSpecialist) {
    filter.farmerId = userId;
  }

  const appointments = await Appointment.find(filter)
    .populate("farmerId", "fullName email phone location profileImage")
    .populate("expertId", "fullName email phone role specialization consultationFee profileImage")
    .sort({ scheduledAt: -1 })
    .lean();

  const formattedAppointments = appointments.map((apt) => {
    const bundle = buildMeetingBundle({
      appointment: apt,
      farmer: apt.farmerId,
      expert: apt.expertId,
    });
    return {
      ...apt,
      date: apt.scheduledAt || apt.date || new Date(),
      timeSlot: apt.timeSlot || (apt.durationMinutes ? `${apt.durationMinutes} mins` : "30 mins"),
      type: apt.type || "video",
      meetingPlatform: apt.meetingPlatform || "GOOGLE_MEET",
      fee: apt.fee ?? apt.expertId?.consultationFee ?? 350,
      meetLink: apt.googleMeetUrl || apt.meetLink || `/expert/video/${apt._id}?room=${apt.meetingRoomId}`,
      googleMeetUrl: apt.googleMeetUrl || bundle.googleMeetUrl,
      googleMeetCreateUrl: bundle.googleMeetCreateUrl,
      googleCalendarUrl: apt.googleCalendarUrl || bundle.googleCalendarUrl,
      whatsappUrl: bundle.whatsappUrl,
      farmer: apt.farmerId ? {
        _id: apt.farmerId._id || apt.farmerId,
        name: apt.farmerId.fullName || apt.farmerId.name || "Farmer",
        email: apt.farmerId.email || "",
        phone: apt.farmerId.phone || "",
        location: apt.farmerId.location || "",
        profileImage: apt.farmerId.profileImage || "",
      } : { name: "Farmer" },
      expert: apt.expertId ? {
        _id: apt.expertId._id || apt.expertId,
        name: apt.expertId.fullName || apt.expertId.name || "Specialist",
        email: apt.expertId.email || "",
        phone: apt.expertId.phone || "",
        role: apt.expertId.role || "EXPERT",
        specialization: apt.expertId.specialization || "Agronomist",
        profileImage: apt.expertId.profileImage || "",
      } : { name: "Specialist" },
      feedback: apt.review || apt.feedback || "",
    };
  });

  res.json({
    success: true,
    appointments: formattedAppointments,
    data: formattedAppointments,
  });
});

/**
 * Get appointment by ID
 * GET /api/v1/consultations/appointments/:id
 */
export const getAppointmentById = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id)
    .populate("farmerId", "fullName email")
    .populate("expertId", "fullName email role")
    .lean();

  if (!appointment) {
    const err = new Error("Appointment not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const userId = req.user._id.toString();
  const isFarmer = appointment.farmerId._id.toString() === userId;
  const isExpert = appointment.expertId._id.toString() === userId;
  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN"].includes(req.user.role);

  if (!isFarmer && !isExpert && !isAdmin) {
    const err = new Error("Forbidden: Not a participant of this appointment");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  res.json({
    success: true,
    data: appointment,
  });
});

/**
 * Transition appointment status
 * PATCH /api/v1/consultations/appointments/:id/status
 */
export const updateAppointmentStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status: rawStatus, prescription, cancellationReason, meetLink, googleMeetUrl, meetingPlatform } = req.body;

  const statusAliases = {
    ACCEPTED: "CONFIRMED",
    CONFIRMED: "CONFIRMED",
    IN_PROGRESS: "IN_PROGRESS",
    COMPLETED: "COMPLETED",
    CANCELLED: "CANCELLED",
    REJECTED: "CANCELLED",
    DECLINED: "CANCELLED",
  };
  const status = rawStatus ? (statusAliases[rawStatus.toUpperCase()] || rawStatus.toUpperCase()) : "";

  const allowedStatuses = ["CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
  if (status && !allowedStatuses.includes(status)) {
    const err = new Error(`Invalid status transition. Allowed: ${allowedStatuses.join(", ")}`);
    err.statusCode = 400;
    err.code = "INVALID_STATUS";
    throw err;
  }
  if (!status && googleMeetUrl === undefined && meetingPlatform === undefined && !meetLink) {
    const err = new Error("Provide a status update or meeting link details.");
    err.statusCode = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const appointment = await Appointment.findById(id);
  if (!appointment) {
    const err = new Error("Appointment not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const userId = req.user._id.toString();
  const isFarmer = appointment.farmerId.toString() === userId;
  const isExpert = appointment.expertId.toString() === userId;
  const isAdmin = ["BUILDER_ADMIN", "CLIENT_ADMIN"].includes(req.user.role);

  if (!isFarmer && !isExpert && !isAdmin) {
    const err = new Error("Unauthorized to modify this appointment");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  if (isExpert && ["PENDING", "REJECTED"].includes(req.user.expertVerificationStatus) && status !== "CANCELLED") {
    const err = new Error("Verified specialist credentials are required before accepting or completing consultations");
    err.statusCode = 403;
    err.code = "SPECIALIST_NOT_VERIFIED";
    throw err;
  }

  // Enforce workflow rules
  if (status === "CONFIRMED" && !isExpert && !isAdmin) {
    const err = new Error("Only the expert or administrator can confirm the appointment");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  if (status === "COMPLETED") {
    if (!isExpert && !isAdmin) {
      const err = new Error("Only the expert can mark an appointment as completed");
      err.statusCode = 403;
      err.code = "FORBIDDEN";
      throw err;
    }
    if (prescription && prescription.recommendation) {
      appointment.prescriptions.push({
        recommendation: prescription.recommendation,
        recommendedInputs: prescription.recommendedInputs || [],
        dosage: prescription.dosage,
        createdAt: new Date(),
      });
    }
  }

  if (status === "CANCELLED") {
    appointment.cancellationReason = cancellationReason || "Cancelled by participant";
  }

  if (meetLink) {
    appointment.meetLink = meetLink;
  }

  if (meetingPlatform && ["INTERNAL_WEBRTC", "GOOGLE_MEET", "WHATSAPP_CALL"].includes(String(meetingPlatform).toUpperCase())) {
    appointment.meetingPlatform = String(meetingPlatform).toUpperCase();
  }

  if (googleMeetUrl !== undefined) {
    const trimmed = String(googleMeetUrl).trim();
    if (trimmed && !isValidGoogleMeetUrl(trimmed)) {
      const err = new Error("Please enter a valid Google Meet URL (e.g. https://meet.google.com/abc-defg-hij).");
      err.statusCode = 400;
      err.code = "INVALID_MEET_URL";
      throw err;
    }
    appointment.googleMeetUrl = trimmed;
    if (trimmed) appointment.meetLink = trimmed;
  }

  // Refresh Google Calendar & WhatsApp links
  const [farmerUser, expertUser] = await Promise.all([
    User.findById(appointment.farmerId).select("fullName email phone").lean(),
    User.findById(appointment.expertId).select("fullName email phone").lean(),
  ]);
  const bundle = buildMeetingBundle({
    appointment,
    farmer: farmerUser,
    expert: expertUser,
  });
  appointment.googleCalendarUrl = bundle.googleCalendarUrl;
  appointment.whatsappUrl = bundle.whatsappUrl;

  if (status) appointment.status = status;
  await appointment.save();

  res.json({
    success: true,
    appointment,
    meetingLinks: bundle,
    data: appointment,
  });
});

/**
 * Send / generate WhatsApp meeting invite
 * POST /api/v1/consultations/appointments/:id/share-whatsapp
 */
export const shareAppointmentWhatsApp = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) {
    const err = new Error("Appointment not found");
    err.statusCode = 404;
    throw err;
  }

  const userId = req.user._id.toString();
  const isParticipant =
    appointment.farmerId.toString() === userId ||
    appointment.expertId.toString() === userId ||
    ["BUILDER_ADMIN", "CLIENT_ADMIN"].includes(req.user.role);
  if (!isParticipant) {
    const err = new Error("Forbidden");
    err.statusCode = 403;
    throw err;
  }

  const [farmerUser, expertUser] = await Promise.all([
    User.findById(appointment.farmerId).select("fullName email phone").lean(),
    User.findById(appointment.expertId).select("fullName email phone").lean(),
  ]);

  const targetPhone = req.body.phone || appointment.whatsappPhone || farmerUser?.phone || expertUser?.phone || "";
  const bundle = buildMeetingBundle({
    appointment,
    farmer: farmerUser,
    expert: expertUser,
    overridePhone: targetPhone,
  });

  const messageText = `Farm Fusion Consultation Scheduled: ${appointment.title} on ${new Date(appointment.scheduledAt).toLocaleString("en-IN")}. ${bundle.googleMeetUrl ? `Google Meet: ${bundle.googleMeetUrl}` : `Video Room: ${bundle.roomUrl}`}. Calendar: ${bundle.googleCalendarUrl}`;
  const delivery = await sendWhatsAppMessage({
    to: targetPhone,
    text: messageText,
    fallbackUrl: bundle.whatsappUrl,
  });

  appointment.whatsappUrl = bundle.whatsappUrl;
  if (delivery.sent) appointment.whatsappInviteSent = true;
  await appointment.save();

  res.json({
    success: true,
    ...delivery,
    meetingLinks: bundle,
  });
});

/**
 * Submit farmer review after completed consultation
 * POST /api/v1/consultations/appointments/:id/review
 */
export const submitReview = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { rating, review } = req.body;

  const numRating = Number(rating);
  if (!numRating || numRating < 1 || numRating > 5) {
    const err = new Error("Rating must be an integer between 1 and 5");
    err.statusCode = 400;
    err.code = "INVALID_RATING";
    throw err;
  }

  const appointment = await Appointment.findById(id);
  if (!appointment) {
    const err = new Error("Appointment not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  if (appointment.farmerId.toString() !== req.user._id.toString()) {
    const err = new Error("Only the farmer who booked can review this consultation");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  if (appointment.status !== "COMPLETED") {
    const err = new Error("Reviews can only be submitted after consultation is COMPLETED");
    err.statusCode = 400;
    err.code = "APPOINTMENT_NOT_COMPLETED";
    throw err;
  }

  appointment.rating = numRating;
  appointment.review = review || "";
  await appointment.save();

  res.json({
    success: true,
    message: "Thank you for reviewing the expert consultation",
    data: {
      rating: appointment.rating,
      review: appointment.review,
    },
  });
});

/**
 * Get messages in a conversation
 * GET /api/v1/consultations/conversations/:id/messages
 */
export const getMessages = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page = 1, limit = 50 } = req.query;

  const conversation = await Conversation.findById(id).lean();
  if (!conversation) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const isParticipant = conversation.participants.some(
    (p) => p.toString() === req.user._id.toString()
  );
  if (!isParticipant && !["BUILDER_ADMIN", "CLIENT_ADMIN"].includes(req.user.role)) {
    const err = new Error("Not authorized to view messages in this conversation");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const skip = (Math.max(1, Number(page)) - 1) * Number(limit);
  const messages = await Message.find({ conversationId: id })
    .populate("senderId", "fullName email role")
    .sort({ createdAt: 1 })
    .skip(skip)
    .limit(Number(limit))
    .lean();

  res.json({
    success: true,
    data: messages,
  });
});

/**
 * Send a message via REST (companion to Socket.io)
 * POST /api/v1/consultations/conversations/:id/messages
 */
export const sendMessage = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { content, attachments } = req.body;

  if (!content || !content.trim()) {
    const err = new Error("Message content cannot be empty");
    err.statusCode = 400;
    err.code = "EMPTY_MESSAGE";
    throw err;
  }

  const conversation = await Conversation.findById(id);
  if (!conversation) {
    const err = new Error("Conversation not found");
    err.statusCode = 404;
    err.code = "NOT_FOUND";
    throw err;
  }

  const isParticipant = conversation.participants.some(
    (p) => p.toString() === req.user._id.toString()
  );
  if (!isParticipant) {
    const err = new Error("Cannot send messages to conversations you are not part of");
    err.statusCode = 403;
    err.code = "FORBIDDEN";
    throw err;
  }

  const message = await Message.create({
    conversationId: id,
    senderId: req.user._id,
    content: content.trim(),
    attachments: Array.isArray(attachments) ? attachments : [],
    readBy: [req.user._id],
  });

  conversation.lastMessage = message._id;
  conversation.lastMessageAt = new Date();
  await conversation.save();

  const populatedMessage = await Message.findById(message._id).populate("senderId", "fullName email role");

  res.status(201).json({
    success: true,
    data: populatedMessage,
  });
});
