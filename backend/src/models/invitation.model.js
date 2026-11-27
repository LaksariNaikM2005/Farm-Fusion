import mongoose from "mongoose";

const invitationSchema = new mongoose.Schema(
  {
    codeHash: { type: String, required: true, unique: true },
    purpose: {
      type: String,
      enum: ["INVITE", "ADMIN_PASSWORD_RESET"],
      default: "INVITE",
    },
    targetUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    invitedEmail: { type: String, required: true, lowercase: true, trim: true },
    invitedRole: {
      type: String,
      enum: [
        "BUILDER_ADMIN",
        "CLIENT_ADMIN",
        "ADMIN",
        "FARMER",
        "EXPERT",
        "STUDENT",
        "PROFESSOR",
        "SCIENTIST",
      ],
      required: true,
    },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization" },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    expiresAt: { type: Date, required: true },
    expiresInMinutes: { type: Number },
    status: {
      type: String,
      enum: ["PENDING", "ACCEPTED", "EXPIRED", "REVOKED"],
      default: "PENDING",
    },
    failedAttempts: { type: Number, default: 0 },
    acceptedAt: { type: Date },
    revokedAt: { type: Date },
  },
  { timestamps: true }
);

invitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
invitationSchema.index({ invitedEmail: 1, purpose: 1, status: 1 });

export const Invitation = mongoose.model("Invitation", invitationSchema);
export default Invitation;
