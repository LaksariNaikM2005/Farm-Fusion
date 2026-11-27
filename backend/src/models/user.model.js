import mongoose from "mongoose";
import bcrypt from "bcryptjs";

export const ROLES = Object.freeze({
  BUILDER_ADMIN: "BUILDER_ADMIN",
  CLIENT_ADMIN: "CLIENT_ADMIN",
  FARMER: "FARMER",
  EXPERT: "EXPERT",
  STUDENT: "STUDENT",
  PROFESSOR: "PROFESSOR",
  SCIENTIST: "SCIENTIST",
});

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: [
        "BUILDER_ADMIN",
        "CLIENT_ADMIN",
        "FARMER",
        "EXPERT",
        "STUDENT",
        "PROFESSOR",
        "SCIENTIST",
        // Normalized legacy roles
        "farmer",
        "expert",
        "admin",
        "student",
      ],
      required: true,
    },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization" },
    isActive: { type: Boolean, default: true },
    accountStatus: {
      type: String,
      enum: ["ACTIVE", "PENDING", "SUSPENDED", "REJECTED"],
      default: "ACTIVE",
    },
    emailVerified: { type: Boolean, default: false },
    expertVerificationStatus: {
      type: String,
      enum: ["NOT_REQUIRED", "PENDING", "VERIFIED", "REJECTED"],
      default: "NOT_REQUIRED",
    },

    // Enhanced Profile & Expert Fields
    phone: { type: String, unique: true, sparse: true, trim: true },
    location: { type: String, default: "" },
    bio: { type: String, default: "" },
    profileImage: { type: String, default: "" },
    specialization: { type: String, default: "" },
    experience: { type: Number, default: 0 },
    degreeProof: { type: String, default: "" },
    licenseProof: { type: String, default: "" },
    institutionName: { type: String, default: "" },
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", index: true },
    institutionCode: { type: String, default: "", trim: true, index: true },
    institutionVerificationStatus: {
      type: String,
      enum: ["UNVERIFIED", "PENDING", "VERIFIED", "REJECTED"],
      default: "UNVERIFIED",
    },
    institutionVerifiedAt: { type: Date },
    institutionVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    institutionProof: { type: String, default: "", trim: true },
    consultationFee: { type: Number, default: 0 },
    rating: { type: Number, default: 0 },
    totalReviews: { type: Number, default: 0 },
    isAvailable: { type: Boolean, default: true },
    isVerified: { type: Boolean, default: false },
    languages: [{ type: String }],
    notifications: { type: Number, default: 0 },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Keep boolean flags synchronized with enum statuses and avoid indexing empty unique fields
userSchema.pre("save", function () {
  if (!this.email || !String(this.email).trim()) {
    this.email = undefined;
  }
  if (!this.phone || !String(this.phone).trim()) {
    this.phone = undefined;
  }

  if (this.accountStatus === "SUSPENDED" || this.accountStatus === "REJECTED") {
    this.isActive = false;
  } else if (this.isModified("accountStatus") && this.accountStatus === "ACTIVE") {
    this.isActive = true;
  } else if (this.isModified("isActive") && !this.isActive && this.accountStatus === "ACTIVE") {
    this.accountStatus = "SUSPENDED";
  }

  if (this.isModified("expertVerificationStatus")) {
    this.isVerified = this.expertVerificationStatus === "VERIFIED";
  } else if (this.isModified("isVerified") && this.isVerified) {
    this.expertVerificationStatus = "VERIFIED";
  }
});

// Virtual for 'name' compatibility with legacy controllers
userSchema.virtual("name").get(function () {
  return this.fullName;
}).set(function (val) {
  this.fullName = val;
});

// Password verification method
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

// Safe JSON serialization
userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.passwordHash;
  return obj;
};

export const User = mongoose.model("User", userSchema);
export default User;
