import mongoose from "mongoose";

const animalHealthRecordSchema = new mongoose.Schema(
  {
    animalId: { type: mongoose.Schema.Types.ObjectId, ref: "Animal", required: true },
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    recordType: {
      type: String,
      enum: [
        "VACCINATION",
        "DEWORMING",
        "TREATMENT",
        "CHECKUP",
        "ARTIFICIAL_INSEMINATION",
        "CALVING",
      ],
      required: true,
    },
    title: { type: String, required: true, trim: true },
    treatmentDate: { type: Date, default: Date.now, required: true },
    administeredBy: { type: String, trim: true, default: "Registered Veterinary Officer" },
    medicineName: { type: String, trim: true },
    dosage: { type: String, trim: true },
    nextDueDate: { type: Date },
    costCents: { type: Number, default: 0, min: 0 },
    notes: { type: String, trim: true },
    status: {
      type: String,
      enum: ["COMPLETED", "SCHEDULED", "OVERDUE"],
      default: "COMPLETED",
    },
  },
  { timestamps: true }
);

animalHealthRecordSchema.index({ animalId: 1, treatmentDate: -1 });
animalHealthRecordSchema.index({ farmerId: 1, nextDueDate: 1 });
animalHealthRecordSchema.index({ recordType: 1 });

export default mongoose.model("AnimalHealthRecord", animalHealthRecordSchema);
