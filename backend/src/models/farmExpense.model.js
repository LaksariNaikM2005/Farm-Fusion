import mongoose from "mongoose";

const farmExpenseSchema = new mongoose.Schema(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", required: true },
    plotId: { type: mongoose.Schema.Types.ObjectId, ref: "Plot" },
    cropCycleId: { type: mongoose.Schema.Types.ObjectId, ref: "CropCycle" },

    category: {
      type: String,
      enum: [
        "SEEDS",
        "FERTILIZER",
        "PESTICIDES",
        "LABOUR",
        "MACHINERY",
        "IRRIGATION",
        "TRANSPORT",
        "STORAGE",
        "VETERINARY",
        "FEED",
        "OTHER",
      ],
      required: true,
    },

    title: { type: String, required: true, trim: true },
    amountCents: { type: Number, required: true, min: [0, "Amount must be positive"] },
    expenseDate: { type: Date, default: Date.now, required: true },
    vendorName: { type: String, trim: true },
    receiptUrl: { type: String },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

farmExpenseSchema.index({ farmerId: 1, expenseDate: -1 });
farmExpenseSchema.index({ cropCycleId: 1 });
farmExpenseSchema.index({ farmId: 1, category: 1 });

export default mongoose.model("FarmExpense", farmExpenseSchema);
