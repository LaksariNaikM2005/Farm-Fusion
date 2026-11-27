import mongoose from "mongoose";
import { CROP_STAGES } from "./cropCycle.model.js";

const farmActivitySchema = new mongoose.Schema(
  {
    cropCycleId: { type: mongoose.Schema.Types.ObjectId, ref: "CropCycle", required: true },
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    plotId: { type: mongoose.Schema.Types.ObjectId, ref: "Plot", required: true },

    stage: {
      type: String,
      enum: CROP_STAGES,
      required: true,
    },

    activityType: {
      type: String,
      enum: [
        "LAND_PREPARATION",
        "SOWING",
        "IRRIGATION",
        "FERTILIZER_APPLICATION",
        "PEST_DISEASE_SPRAY",
        "WEEDING",
        "PRUNING",
        "FIELD_INSPECTION",
        "HARVESTING",
        "THRESHING",
        "POST_HARVEST_STORAGE",
        "MARKET_TRANSPORT",
        "OTHER",
      ],
      required: true,
    },

    activityDate: { type: Date, default: Date.now },
    description: { type: String, trim: true },

    inputsUsed: [
      {
        name: { type: String, required: true },
        quantity: { type: Number, required: true },
        unit: { type: String, default: "kg" },
      },
    ],

    laborHoursSpent: { type: Number, min: 0 },
    costIncurredCents: { type: Number, min: 0, default: 0 },
    photos: [{ type: String }],
  },
  { timestamps: true }
);

farmActivitySchema.index({ cropCycleId: 1, activityDate: -1 });

export default mongoose.model("FarmActivity", farmActivitySchema);
