import mongoose from "mongoose";

const moduleSchema = new mongoose.Schema({
  moduleNumber: { type: Number, required: true },
  title: { type: String, required: true, trim: true },
  content: { type: String, required: true },
  estimatedMinutes: { type: Number, default: 30 },
  resources: [
    {
      title: { type: String, required: true },
      url: { type: String, required: true },
    },
  ],
});

const courseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, required: true },
    professorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization" },
    category: {
      type: String,
      enum: [
        "AGRONOMY",
        "SOIL_SCIENCE",
        "PLANT_PATHOLOGY",
        "HORTICULTURE",
        "ANIMAL_HUSBANDRY",
        "AGRI_BUSINESS",
        "SMART_TECH",
      ],
      required: true,
    },
    difficulty: {
      type: String,
      enum: ["BEGINNER", "INTERMEDIATE", "ADVANCED"],
      default: "BEGINNER",
    },
    modules: [moduleSchema],
    enrolledStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    isPublished: { type: Boolean, default: true },
  },
  { timestamps: true }
);

courseSchema.index({ category: 1, isPublished: 1 });
courseSchema.index({ professorId: 1 });

export default mongoose.model("Course", courseSchema);
