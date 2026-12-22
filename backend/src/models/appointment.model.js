import mongoose from "mongoose";
import crypto from "crypto";

const appointmentSchema = new mongoose.Schema(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    expertId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    scheduledAt: { type: Date, required: true },
    durationMinutes: { type: Number, default: 30, min: 15, max: 120 },
    status: {
      type: String,
      enum: ["REQUESTED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
      default: "REQUESTED",
    },
    topic: {
      type: String,
      enum: [
        "CROP_DISEASE",
        "SOIL_NUTRIENTS",
        "PEST_MANAGEMENT",
        "IRRIGATION",
        "ORGANIC_FARMING",
        "GOVERNMENT_SCHEMES",
        "YIELD_OPTIMIZATION",
        "GENERAL",
      ],
      default: "GENERAL",
      required: true,
    },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    cropName: { type: String, trim: true },
    diagnosisId: { type: mongoose.Schema.Types.ObjectId, ref: "DiseaseDiagnosis" },
    meetingRoomId: {
      type: String,
      unique: true,
      default: () => `FF-ROOM-${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
    },
    type: { type: String, enum: ["video", "chat"], default: "video" },
    meetingPlatform: {
      type: String,
      enum: ["INTERNAL_WEBRTC", "GOOGLE_MEET", "WHATSAPP_CALL"],
      default: "GOOGLE_MEET",
    },
    timeSlot: { type: String, trim: true },
    meetLink: { type: String, trim: true, default: "" },
    googleMeetUrl: { type: String, trim: true, default: "" },
    googleCalendarUrl: { type: String, trim: true, default: "" },
    whatsappPhone: { type: String, trim: true, default: "" },
    whatsappUrl: { type: String, trim: true, default: "" },
    whatsappInviteSent: { type: Boolean, default: false },
    fee: { type: Number, default: 350 },
    prescriptions: [
      {
        recommendation: { type: String, required: true },
        recommendedInputs: [{ type: String }],
        dosage: { type: String },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    rating: { type: Number, min: 1, max: 5 },
    review: { type: String, trim: true },
    cancellationReason: { type: String },
  },
  { timestamps: true }
);

appointmentSchema.index({ expertId: 1, scheduledAt: 1 });
appointmentSchema.index({ farmerId: 1, scheduledAt: 1 });
appointmentSchema.index({ status: 1 });

export default mongoose.model("Appointment", appointmentSchema);
