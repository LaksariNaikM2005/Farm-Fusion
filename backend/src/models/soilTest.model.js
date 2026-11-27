import mongoose from "mongoose";

const soilTestSchema = new mongoose.Schema(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", required: true },
    plotId: { type: mongoose.Schema.Types.ObjectId, ref: "Plot", required: true },
    testDate: { type: Date, default: Date.now, required: true },
    labSource: { type: String, trim: true, default: "Government Soil Testing Laboratory" },
    certificateNumber: { type: String, trim: true },
    reportAttachmentUrl: { type: String },

    // Primary Nutrients & Parameters
    nitrogen: { type: Number, required: true, min: 0, description: "Available N in kg/ha" },
    phosphorus: { type: Number, required: true, min: 0, description: "Available P in kg/ha" },
    potassium: { type: Number, required: true, min: 0, description: "Available K in kg/ha" },
    ph: { type: Number, required: true, min: 3.0, max: 10.0, description: "Soil pH" },
    electricalConductivity: { type: Number, min: 0, description: "EC in dS/m" },
    organicCarbonPercent: { type: Number, min: 0, max: 10.0, description: "OC %" },

    // Soil Physical Attributes
    soilTexture: {
      type: String,
      enum: ["SANDY", "LOAMY", "CLAYEY", "SILTY", "SANDY_LOAM", "CLAY_LOAM", "BLACK_COTTON", "RED_SOIL"],
      default: "LOAMY",
    },

    // Calibrated ICAR Diagnostic Ratings
    ratings: {
      nitrogenRating: { type: String, enum: ["LOW", "MEDIUM", "HIGH"] },
      phosphorusRating: { type: String, enum: ["LOW", "MEDIUM", "HIGH"] },
      potassiumRating: { type: String, enum: ["LOW", "MEDIUM", "HIGH"] },
      phCategory: { type: String, enum: ["ACIDIC", "NEUTRAL", "ALKALINE", "STRONGLY_ALKALINE"] },
      healthIndexScore: { type: Number, min: 0, max: 100 },
    },

    recommendations: [{ type: String }],
  },
  { timestamps: true }
);

soilTestSchema.index({ plotId: 1, testDate: -1 });
soilTestSchema.index({ farmId: 1, testDate: -1 });
soilTestSchema.index({ farmerId: 1 });

export default mongoose.model("SoilTest", soilTestSchema);
