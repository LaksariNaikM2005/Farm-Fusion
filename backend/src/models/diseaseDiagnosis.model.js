import mongoose from "mongoose";

const diseaseDiagnosisSchema = new mongoose.Schema(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    plotId: { type: mongoose.Schema.Types.ObjectId, ref: "Plot" },

    cropName: { type: String, required: true, trim: true },
    imageUrl: { type: String, required: true },

    diagnosedDisease: { type: String, required: true, trim: true },
    confidence: { type: Number, min: 0, max: 1.0, default: 0 },

    boundingBox: {
      xMin: { type: Number },
      yMin: { type: Number },
      xMax: { type: Number },
      yMax: { type: Number },
    },

    allPredictions: [
      {
        disease: { type: String, required: true },
        confidence: { type: Number, required: true },
        boundingBox: {
          xMin: { type: Number },
          yMin: { type: Number },
          xMax: { type: Number },
          yMax: { type: Number },
        },
      },
    ],

    aiEngineNotice: { type: String },
    aiModelAvailable: { type: Boolean, default: true },
    escalatedToExpert: { type: Boolean, default: false },

    treatmentRecommendations: [
      {
        title: { type: String, required: true },
        description: { type: String, required: true },
        organicAlternative: { type: String },
      },
    ],

    expertReview: {
      expertId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      confirmedDisease: { type: String },
      prescriptions: [{ type: String }],
      notes: { type: String },
      reviewedAt: { type: Date },
    },

    status: {
      type: String,
      enum: ["AI_DIAGNOSED", "PENDING_EXPERT_REVIEW", "EXPERT_VERIFIED", "RESOLVED"],
      default: "AI_DIAGNOSED",
    },
  },
  { timestamps: true }
);

diseaseDiagnosisSchema.index({ farmerId: 1, createdAt: -1 });
diseaseDiagnosisSchema.index({ status: 1 });
diseaseDiagnosisSchema.index({ cropName: 1 });

export default mongoose.model("DiseaseDiagnosis", diseaseDiagnosisSchema);
