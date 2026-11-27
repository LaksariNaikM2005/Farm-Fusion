import mongoose from "mongoose";

export const CROP_STAGES = [
  "PLAN",
  "PREPARE",
  "PLANT",
  "GROW",
  "MONITOR",
  "HARVEST",
  "SELL",
  "ANALYZE",
];

const cropCycleSchema = new mongoose.Schema(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", required: true },
    plotId: { type: mongoose.Schema.Types.ObjectId, ref: "Plot", required: true },

    cropName: { type: String, required: true, trim: true },
    variety: { type: String, trim: true },
    season: {
      type: String,
      enum: ["KHARIF", "RABI", "ZAID", "WHOLE_YEAR"],
      default: "KHARIF",
      required: true,
    },
    year: { type: Number, default: () => new Date().getFullYear() },

    currentStage: {
      type: String,
      enum: CROP_STAGES,
      default: "PLAN",
      required: true,
    },

    stageHistory: [
      {
        stage: { type: String, enum: CROP_STAGES, required: true },
        enteredAt: { type: Date, default: Date.now },
        notes: { type: String },
      },
    ],

    startDate: { type: Date, default: Date.now },
    sowingDate: { type: Date },
    expectedHarvestDate: { type: Date },
    actualHarvestDate: { type: Date },

    targetYieldTonnes: { type: Number, min: 0 },
    actualYieldTonnes: { type: Number, min: 0 },

    status: {
      type: String,
      enum: ["ACTIVE", "COMPLETED", "ABANDONED"],
      default: "ACTIVE",
    },
  },
  { timestamps: true }
);

cropCycleSchema.index({ plotId: 1, status: 1 });
cropCycleSchema.index({ farmerId: 1, createdAt: -1 });

export default mongoose.model("CropCycle", cropCycleSchema);
