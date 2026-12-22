import mongoose from "mongoose";

const studentAnalysisSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  hypothesis: { type: String },
  symptomSummary: { type: String },
  identifiedCondition: { type: String },
  recommendedAction: { type: String },
  recommendedIntervention: { type: String },
  referencedLiterature: { type: String },
  citations: [{ type: String }],
  submittedAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
});

studentAnalysisSchema.pre("save", function () {
  if (this.student && !this.studentId) this.studentId = this.student;
  if (this.studentId && !this.student) this.student = this.studentId;
  if (this.hypothesis && !this.symptomSummary) this.symptomSummary = this.hypothesis;
  if (this.recommendedIntervention && !this.recommendedAction) this.recommendedAction = this.recommendedIntervention;
});

const professorReviewSchema = new mongoose.Schema({
  professorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  expert: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  feedback: { type: String },
  officialDiagnosis: { type: String },
  validatedActionPlan: { type: String },
  comments: { type: String },
  verdict: { type: String, default: "Approved" },
  gradeScore: { type: Number, min: 0, max: 100 },
  verifiedAt: { type: Date, default: Date.now },
  validatedAt: { type: Date, default: Date.now },
});

professorReviewSchema.pre("save", function () {
  if (this.expert && !this.professorId) this.professorId = this.expert;
  if (this.professorId && !this.expert) this.expert = this.professorId;
  if (this.comments && !this.feedback) this.feedback = this.comments;
  if (this.feedback && !this.comments) this.comments = this.feedback;
});

const caseStudySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    category: { type: String, default: "Plant Pathology" },
    cropOrAnimal: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    symptoms: [{ type: String }],
    imageUrls: [{ type: String }],
    images: [{ type: String }],
    location: {
      state: { type: String, default: "Karnataka" },
      district: { type: String, default: "Mysuru" },
    },
    targetInstitution: {
      institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution" },
      institutionCode: { type: String, trim: true },
      institutionName: { type: String, trim: true },
      institutionType: { type: String, trim: true },
      state: { type: String, trim: true },
      district: { type: String, trim: true },
      officialWebsite: { type: String, trim: true },
      officialEmail: { type: String, trim: true },
      officialPhone: { type: String, trim: true },
    },
    status: {
      type: String,
      default: "Open For Student Study",
    },
    studentAnalysis: studentAnalysisSchema,
    studentAnalyses: [studentAnalysisSchema],
    professorReview: professorReviewSchema,
    expertValidation: professorReviewSchema,
    isKnowledgeBasePublished: { type: Boolean, default: false },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

caseStudySchema.pre("save", function () {
  if (this.farmer && !this.farmerId) this.farmerId = this.farmer;
  if (this.farmerId && !this.farmer) this.farmer = this.farmerId;
  if (this.images && this.images.length > 0 && (!this.imageUrls || this.imageUrls.length === 0)) {
    this.imageUrls = this.images;
  }
  if (this.imageUrls && this.imageUrls.length > 0 && (!this.images || this.images.length === 0)) {
    this.images = this.imageUrls;
  }
  if (this.studentAnalyses && this.studentAnalyses.length > 0 && !this.studentAnalysis) {
    this.studentAnalysis = this.studentAnalyses[0];
  }
  if (this.expertValidation && !this.professorReview) {
    this.professorReview = this.expertValidation;
  }
});

caseStudySchema.index({ status: 1, isKnowledgeBasePublished: 1 });
caseStudySchema.index({ farmerId: 1 });

export default mongoose.model("CaseStudy", caseStudySchema);
