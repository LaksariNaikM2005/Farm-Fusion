import mongoose from "mongoose";

const animalSchema = new mongoose.Schema(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", required: true },
    tagNumber: { type: String, required: true, trim: true },
    name: { type: String, trim: true },
    species: {
      type: String,
      enum: ["CATTLE", "BUFFALO", "SHEEP", "GOAT", "POULTRY", "SWINE", "OTHER"],
      required: true,
    },
    breed: { type: String, trim: true },
    gender: {
      type: String,
      enum: ["MALE", "FEMALE"],
      required: true,
    },
    dateOfBirth: { type: Date },
    weightKg: { type: Number, min: 0 },
    lactationStage: {
      type: String,
      enum: ["NON_LACTATING", "EARLY", "MID", "LATE", "DRY", "NOT_APPLICABLE"],
      default: "NOT_APPLICABLE",
    },
    healthStatus: {
      type: String,
      enum: ["HEALTHY", "SICK", "UNDER_TREATMENT", "QUARANTINED", "DECEASED"],
      default: "HEALTHY",
    },
    dailyMilkYieldLiters: { type: Number, default: 0, min: 0 },
    notes: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

animalSchema.index({ farmerId: 1, tagNumber: 1 }, { unique: true });
animalSchema.index({ farmId: 1, species: 1 });
animalSchema.index({ healthStatus: 1 });

export default mongoose.model("Animal", animalSchema);
