import mongoose from "mongoose";

export const ORGANIZATION_TYPES = [
  "FPO",
  "UNIVERSITY",
  "AGRICULTURAL_INSTITUTION",
  "RESEARCH_INSTITUTE",
  "AGRI_BUSINESS",
  "OTHER",
];

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ORGANIZATION_TYPES,
      required: true,
    },
    status: {
      type: String,
      enum: ["ACTIVE", "SUSPENDED", "PENDING"],
      default: "ACTIVE",
    },
    allowClientAdminInvites: { type: Boolean, default: false },
    contactEmail: { type: String, trim: true, lowercase: true, default: "" },
    location: { type: String, trim: true, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

organizationSchema.index({ name: 1, type: 1 });

export const Organization = mongoose.model("Organization", organizationSchema);
export default Organization;
