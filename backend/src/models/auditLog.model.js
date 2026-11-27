import mongoose from "mongoose";

const auditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    targetUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization" },
    resourceType: { type: String },
    resourceId: { type: String },
    userEmail: { type: String },
    userRole: { type: String },
    ipAddress: { type: String },
    details: { type: mongoose.Schema.Types.Mixed },
    metadata: { type: mongoose.Schema.Types.Mixed },
    status: { type: String, enum: ["SUCCESS", "FAILURE", "BLOCKED"], default: "SUCCESS" },
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });

export const AuditLog = mongoose.model("AuditLog", auditLogSchema);
export default AuditLog;
