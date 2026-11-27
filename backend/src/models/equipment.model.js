import mongoose from "mongoose";

const equipmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: [
        "TRACTOR",
        "HARVESTER",
        "TILLER",
        "SEEDER",
        "SPRAYER",
        "IRRIGATION_PUMP",
        "DRONE",
        "THRESHER",
        "OTHER",
      ],
      default: "OTHER",
      required: true,
    },
    description: { type: String, trim: true },
    specs: {
      horsepower: { type: Number },
      fuelType: { type: String, enum: ["DIESEL", "PETROL", "ELECTRIC", "SOLAR", "MANUAL"], default: "DIESEL" },
      modelYear: { type: Number },
      capacity: { type: String },
    },
    dailyRateCents: { type: Number, required: true, min: [0, "Rate cannot be negative"] },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    location: {
      address: { type: String },
      village: { type: String },
      district: { type: String },
      state: { type: String },
      coordinates: {
        type: [Number], // [longitude, latitude]
        default: [0, 0],
      },
    },
    images: [{ type: String }],
    isAvailable: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

equipmentSchema.index({ "location.coordinates": "2dsphere" });
equipmentSchema.index({ category: 1, isAvailable: 1, isActive: 1 });
equipmentSchema.index({ ownerId: 1 });

export default mongoose.model("Equipment", equipmentSchema);
