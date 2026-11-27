import mongoose from "mongoose";

const farmHarvestSchema = new mongoose.Schema(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", required: true },
    plotId: { type: mongoose.Schema.Types.ObjectId, ref: "Plot" },
    cropCycleId: { type: mongoose.Schema.Types.ObjectId, ref: "CropCycle", required: true },

    cropName: { type: String, required: true },
    harvestDate: { type: Date, default: Date.now, required: true },

    totalYieldTonnes: { type: Number, required: true, min: 0 },
    soldYieldTonnes: { type: Number, min: 0, default: 0 },
    storedYieldTonnes: { type: Number, min: 0, default: 0 },

    // Revenue tracking in cents to prevent floating point inaccuracies
    pricePerTonneCents: { type: Number, min: 0 },
    totalRevenueCents: { type: Number, required: true, min: 0 },

    buyerName: { type: String, trim: true },
    saleChannel: {
      type: String,
      enum: ["APMC_MANDI", "DIRECT_TO_CONSUMER", "CONTRACT_FARMING", "COOPERATIVE_FPO", "LOCAL_MARKET"],
      default: "APMC_MANDI",
    },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

farmHarvestSchema.index({ farmerId: 1, harvestDate: -1 });
farmHarvestSchema.index({ cropCycleId: 1 });

export default mongoose.model("FarmHarvest", farmHarvestSchema);
