import mongoose from "mongoose";

const plotSchema = new mongoose.Schema(
  {
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", required: true },
    name: { type: String, required: true },
    gps: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },
    acreage: { type: Number, required: true },
    irrigationSource: { type: String },
  },
  { timestamps: true }
);

plotSchema.index({ gps: "2dsphere" });

export default mongoose.model("Plot", plotSchema);
