import mongoose from "mongoose";

const institutionVerificationRequestSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    requestedRole: {
      type: String,
      enum: ["STUDENT", "PROFESSOR", "SCIENTIST", "EXPERT"],
      required: true,
    },
    institutionRef: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", index: true },
    institution_id: { type: String, default: "", trim: true, index: true },
    submittedInstitutionName: { type: String, required: true, trim: true },
    campusName: { type: String, default: "", trim: true },
    department: { type: String, default: "", trim: true },
    enrollmentOrEmployeeId: { type: String, default: "", trim: true },
    credentialProof: { type: String, default: "", trim: true },
    institutionalEmail: { type: String, default: "", trim: true, lowercase: true },
    status: {
      type: String,
      enum: ["PENDING", "VERIFIED", "REJECTED"],
      default: "PENDING",
      index: true,
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    reviewNotes: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

institutionVerificationRequestSchema.index({ userId: 1, status: 1 });

export const InstitutionVerificationRequest = mongoose.model(
  "InstitutionVerificationRequest",
  institutionVerificationRequestSchema
);
export default InstitutionVerificationRequest;
